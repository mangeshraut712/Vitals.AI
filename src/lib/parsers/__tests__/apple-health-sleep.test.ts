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
});
