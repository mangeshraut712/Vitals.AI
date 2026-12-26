import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { convertAppleHealthToActivity, parseAppleHealthExport } from '../apple-health';

function sleepRecord(value: string, startDate: string, endDate: string): string {
  return `<Record type="HKCategoryTypeIdentifierSleepAnalysis" value="${value}" startDate="${startDate}" endDate="${endDate}" />`;
}

function exportXml(records: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><HealthData version="1.0">${records.join('')}</HealthData>`;
}

async function parseSleepHours(records: string[]): Promise<number[]> {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'vitals-apple-health-'));

  try {
    await writeFile(path.join(directory, 'export.xml'), exportXml(records), 'utf-8');
    return convertAppleHealthToActivity(parseAppleHealthExport(directory)).map((day) => day.sleepHours);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe('parseAppleHealthExport sleep analysis', () => {
  it('counts asleep time and ignores awake time', async () => {
    // HealthKit HKCategoryValueSleepAnalysis: 0 = InBed, 1 = Asleep, 2 = Awake.
    const sleepHours = await parseSleepHours([
      sleepRecord('1', '2024-01-15T01:00:00-08:00', '2024-01-15T02:00:00-08:00'),
      sleepRecord('2', '2024-01-15T03:00:00-08:00', '2024-01-15T03:30:00-08:00'),
    ]);

    expect(sleepHours).toEqual([1]);
  });

  it('counts staged sleep records written by iOS 16+', async () => {
    const sleepHours = await parseSleepHours([
      sleepRecord(
        'HKCategoryValueSleepAnalysisAsleepCore',
        '2024-02-01T01:00:00-08:00',
        '2024-02-01T02:30:00-08:00'
      ),
      sleepRecord(
        'HKCategoryValueSleepAnalysisAsleepDeep',
        '2024-02-01T02:30:00-08:00',
        '2024-02-01T03:30:00-08:00'
      ),
      sleepRecord(
        'HKCategoryValueSleepAnalysisAsleepREM',
        '2024-02-01T03:30:00-08:00',
        '2024-02-01T04:30:00-08:00'
      ),
    ]);

    expect(sleepHours).toEqual([3.5]);
  });

  it('counts duplicate and nested stages once while retaining gaps and partial overlaps', async () => {
    const records = [
      sleepRecord('3', '2024-02-01 02:00:00 -0800', '2024-02-01 03:00:00 -0800'),
      sleepRecord('1', '2024-02-01 01:00:00 -0800', '2024-02-01 04:00:00 -0800'),
      sleepRecord('4', '2024-02-01 03:30:00 -0800', '2024-02-01 04:30:00 -0800'),
      sleepRecord('5', '2024-02-01 05:00:00 -0800', '2024-02-01 06:00:00 -0800'),
    ];
    expect(await parseSleepHours([...records, records[1]])).toEqual([4.5]);
    expect(await parseSleepHours(records.reverse())).toEqual([4.5]);
  });

  it('keeps only uncovered minutes when a second record starts after midnight', async () => {
    expect(await parseSleepHours([
      sleepRecord('1', '2024-02-02T00:30:00-08:00', '2024-02-02T02:00:00-08:00'),
      sleepRecord('3', '2024-02-01T23:00:00-08:00', '2024-02-02T01:00:00-08:00'),
    ])).toEqual([2, 1]);
  });

  it('uses absolute time across offset changes and ignores invalid intervals', async () => {
    expect(await parseSleepHours([
      sleepRecord('1', '2024-11-03T01:00:00-07:00', '2024-11-03T01:30:00-08:00'),
      sleepRecord('3', '2024-11-03T01:00:00-08:00', '2024-11-03T02:00:00-08:00'),
      sleepRecord('4', '2024-11-03T02:00:00-08:00', 'invalid'),
      sleepRecord('5', '2024-11-03T02:00:00-08:00', '2024-11-04T02:00:00-08:00'),
    ])).toEqual([2]);
  });

  it('retains valid sleep on both sides of an undated record', async () => {
    expect(await parseSleepHours([
      sleepRecord('1', '2024-01-01T00:00:00Z', '2024-01-01T02:00:00Z'),
      '<Record type="HKCategoryTypeIdentifierSleepAnalysis" value="1" />',
      sleepRecord('3', '2024-01-01T01:00:00Z', '2024-01-01T03:00:00Z'),
    ])).toEqual([3]);
  });
});
