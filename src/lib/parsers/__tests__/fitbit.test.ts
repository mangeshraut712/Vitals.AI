import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { convertFitbitToActivity, isFitbitFolder, parseFitbitExport } from '../fitbit';

let dir: string;

function writeJson(rel: string, value: unknown): void {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fitbit-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

function sleep(dateOfSleep: string, minutesAsleep: number, mainSleep = true) {
  return {
    dateOfSleep,
    startTime: dateOfSleep + 'T23:00:00.000',
    endTime: dateOfSleep + 'T07:00:00.000',
    duration: 0,
    minutesAsleep,
    minutesAwake: 30,
    minutesToFallAsleep: 0,
    timeInBed: minutesAsleep + 30,
    efficiency: 91,
    mainSleep,
  };
}

describe('parseFitbitExport', () => {
  it('returns empty data for a missing folder', () => {
    expect(parseFitbitExport(path.join(dir, 'missing')).sleeps).toEqual([]);
  });

  it('reads Takeout files from nested folders and skips exercise files', () => {
    writeJson('Global Export Data/sleep-2024-01-14.json', [sleep('2024-01-14', 420)]);
    writeJson('Global Export Data/resting_heart_rate-2024-01-01.json', [
      { dateTime: '01/14/24 00:00:00', value: { date: '01/14/24', value: 58.4, error: 6.8 } },
    ]);
    writeJson('Global Export Data/steps-2024-01-15.json', [
      { dateTime: '01/15/24 08:00:00', value: '1200' },
      { dateTime: '01/15/24 08:01:00', value: '30' },
    ]);
    writeJson('Global Export Data/exercise-0.json', [{ dateTime: '01/15/24 08:00:00' }]);
    writeJson('Global Export Data/broken-steps.json', 'not json');

    const data = parseFitbitExport(dir);

    expect(data.sleeps).toHaveLength(1);
    expect(data.restingHeartRates).toHaveLength(1);
    expect(data.steps).toHaveLength(2);
    expect(data.activities).toEqual([]);
    expect(data.dateRange).toEqual({ start: '2024-01-14', end: '2024-01-15' });
  });

  it('keeps valid samples when a Takeout file contains malformed date fields', () => {
    writeJson('steps-2024.json', [
      null,
      { dateTime: 20240301, value: 99 },
      { dateTime: '03/01/24 08:00:00', value: 7 },
    ]);

    const data = parseFitbitExport(dir);
    expect(data.dateRange).toEqual({ start: '2024-03-01', end: '2024-03-01' });
    expect(convertFitbitToActivity(data)).toMatchObject([{ date: '2024-03-01', steps: 7 }]);
  });

  it('warns once per affected file without logging names or rejected values', () => {
    const sample = { dateTime: '2024-03-01', value: 2 };
    writeJson('steps-a.json', [null, 'invalid', sample, []]);
    writeJson('steps-b.json', [false]);
    writeJson('steps-c.json', [sample]);
    expect(parseFitbitExport(dir).steps).toEqual([sample, sample]);
    expect(vi.mocked(console.warn).mock.calls.map(([message]) => message).sort()).toEqual([
      '[Fitbit] Skipped 1 non-object row in a JSON file.',
      '[Fitbit] Skipped 3 non-object rows in a JSON file.',
    ]);
  });

  it('warns only once per import when a file matches two categories', () => {
    const sample = { dateTime: '2024-03-01', value: 2 };
    writeJson('activity_steps-2024.json', [null, sample]);
    for (let attempt = 1; attempt <= 2; attempt++) {
      const data = parseFitbitExport(dir);
      expect(data.steps).toEqual([sample]);
      expect(data.activities).toEqual([sample]);
      expect(console.warn).toHaveBeenCalledTimes(attempt);
    }
  });

  it('falls back to deep HRV if the daily reading rounds to zero', () => {
    writeJson('hrv.json', [
      { dateTime: '2024-03-01', value: { dailyRmssd: 0.1, deepRmssd: 42 } },
      { dateTime: '2024-03-02', value: { dailyRmssd: 0.5, deepRmssd: 42 } },
      { dateTime: '2024-03-03', value: { dailyRmssd: 0.1, deepRmssd: 0.1 } },
    ]);
    expect(convertFitbitToActivity(parseFitbitExport(dir))).toMatchObject([
      { date: '2024-03-01', hrv: 42 },
      { date: '2024-03-02', hrv: 1 },
    ]);
  });

  it('excludes impossible dates from the range and totals without shifting local days', () => {
    writeJson('steps-2024.json', [
      { dateTime: '02/29/23 12:00:00', value: 200 },
      { dateTime: '02/29/2024 13:00:00', value: 4 },
      { dateTime: '2024-02-29T23:59:00-08:00', value: 6 },
      { dateTime: '02/29/24 8:15:00 PM', value: 2 },
      { dateTime: '2024-02-290', value: 100 },
      { dateTime: '2024-02-29Tinvalid', value: 100 },
      { dateTime: '02/29/24 26:20:00', value: 100 },
      { dateTime: '2024-04-31', value: 50 },
    ]);

    const data = parseFitbitExport(dir);
    expect(data.dateRange).toEqual({ start: '2024-02-29', end: '2024-02-29' });
    expect(convertFitbitToActivity(data)).toMatchObject([{ date: '2024-02-29', steps: 12 }]);
  });

  it('keeps good readings when adjacent records have no measurement', () => {
    const dateTime = '2024-01-20';
    writeJson('sleep-2024.json', [sleep(dateTime, 360), { dateOfSleep: dateTime, mainSleep: true }]);
    writeJson('resting_heart_rate.json', [
      { dateTime, value: { value: 58 } },
      { dateTime, value: null },
    ]);
    writeJson('hrv.json', [
      { dateTime, value: { dailyRmssd: 34 } },
      { dateTime },
      { dateTime, value: {} },
    ]);
    writeJson('steps.json', [{ dateTime, value: 0 }]);
    expect(convertFitbitToActivity(parseFitbitExport(dir))).toMatchObject([
      { date: dateTime, rhr: 58, hrv: 34, steps: 0, sleepHours: 6 },
    ]);
  });

  it('includes HRV dates in the export date range', () => {
    writeJson('Global Export Data/hrv-2024-01-20.json', [
      { dateTime: '2024-01-20T00:00:00', value: { dailyRmssd: 30, deepRmssd: 0 } },
    ]);
    writeJson('Global Export Data/steps-2024-01-15.json', [
      { dateTime: '01/15/24 08:00:00', value: '1200' },
    ]);

    const data = parseFitbitExport(dir);

    expect(data.hrvRecords).toHaveLength(1);
    expect(data.dateRange).toEqual({ start: '2024-01-15', end: '2024-01-20' });
  });
});

describe('convertFitbitToActivity', () => {
  it('merges main sleep, resting HR, HRV and summed steps per day', () => {
    const rows = convertFitbitToActivity({
      sleeps: [sleep('2024-01-14', 425), sleep('2024-01-14', 60, false)],
      restingHeartRates: [{ dateTime: '01/14/24 00:00:00', value: { value: 58, date: '01/14/24' } }],
      hrvRecords: [
        { dateTime: '2024-01-14T00:00:00', value: { dailyRmssd: 41.6, deepRmssd: 50 } },
        { dateTime: '2024-01-20T00:00:00', value: { dailyRmssd: 30, deepRmssd: 0 } },
      ],
      steps: [
        { dateTime: '01/15/24 08:00:00', value: '1200' },
        { dateTime: '01/15/24 08:01:00', value: 30 },
        { dateTime: '01/14/2024', value: 'n/a' },
      ],
      activities: [],
      dateRange: { start: null, end: null },
    });

    expect(rows).toEqual([
      expect.objectContaining({ date: '2024-01-14', sleepHours: 7.1, sleepScore: 91, rhr: 58, hrv: 42 }),
      expect.objectContaining({ date: '2024-01-15', hrv: 0, rhr: 0, sleepHours: 0, steps: 1230 }),
      expect.objectContaining({ date: '2024-01-20', hrv: 30, rhr: 0, sleepHours: 0 }),
    ]);
    expect(rows[0]?.steps).toBeUndefined();
  });

  it('keeps an explicit zero step sample and ignores unparseable samples on other days', () => {
    const rows = convertFitbitToActivity({
      sleeps: [],
      restingHeartRates: [],
      hrvRecords: [],
      steps: [
        { dateTime: '2024-01-16', value: 0 },
        { dateTime: '2024-01-17', value: 'n/a' },
        { dateTime: '2024-01-17', value: 400 },
      ],
      activities: [],
      dateRange: { start: null, end: null },
    });

    expect(rows).toEqual([
      expect.objectContaining({ date: '2024-01-16', steps: 0 }),
      expect.objectContaining({ date: '2024-01-17', steps: 400 }),
    ]);
  });

  it('ignores blank Fitbit step samples instead of storing them as zero', () => {
    const rows = convertFitbitToActivity({
      sleeps: [],
      restingHeartRates: [],
      hrvRecords: [],
      steps: [
        { dateTime: '2024-01-18', value: '' },
        { dateTime: '2024-01-18', value: '   ' },
        { dateTime: '2024-01-19', value: '' },
        { dateTime: '2024-01-19', value: 250 },
      ],
      activities: [],
      dateRange: { start: null, end: null },
    });

    expect(rows.find((row) => row.date === '2024-01-18')).toBeUndefined();
    expect(rows).toEqual([expect.objectContaining({ date: '2024-01-19', steps: 250 })]);
  });

  it('falls back to deep RMSSD when the daily value is missing', () => {
    const [row] = convertFitbitToActivity({
      sleeps: [sleep('2024-02-01', 360)],
      restingHeartRates: [],
      hrvRecords: [{ dateTime: '2024-02-01', value: { dailyRmssd: 0, deepRmssd: 47.4 } }],
      steps: [],
      activities: [],
      dateRange: { start: null, end: null },
    });
    expect(row.hrv).toBe(47);
  });

  it('keeps an HRV-only day as its own activity row', () => {
    const rows = convertFitbitToActivity({
      sleeps: [],
      restingHeartRates: [],
      hrvRecords: [{ dateTime: '2024-01-20T00:00:00', value: { dailyRmssd: 30, deepRmssd: 0 } }],
      steps: [],
      activities: [],
      dateRange: { start: null, end: null },
    });

    expect(rows).toEqual([
      expect.objectContaining({
        date: '2024-01-20',
        hrv: 30,
        rhr: 0,
        sleepHours: 0,
        sleepScore: undefined,
        sleepConsistency: undefined,
        strain: undefined,
        recovery: undefined,
        steps: undefined,
      }),
    ]);
  });

  it('keeps both steps and HRV on a steps-only day', () => {
    const rows = convertFitbitToActivity({
      sleeps: [],
      restingHeartRates: [],
      hrvRecords: [{ dateTime: '2024-01-15T00:00:00', value: { dailyRmssd: 36.4, deepRmssd: 40 } }],
      steps: [
        { dateTime: '01/15/24 08:00:00', value: '1200' },
        { dateTime: '01/15/24 08:01:00', value: 30 },
      ],
      activities: [],
      dateRange: { start: null, end: null },
    });

    expect(rows).toEqual([
      expect.objectContaining({ date: '2024-01-15', steps: 1230, hrv: 36, rhr: 0, sleepHours: 0 }),
    ]);
  });

  it('skips unusable HRV on an empty day and keeps valid HRV-only and steps-only readings', () => {
    const rows = convertFitbitToActivity({
      sleeps: [],
      restingHeartRates: [],
      hrvRecords: [
        { dateTime: '2024-01-21', value: { dailyRmssd: 0, deepRmssd: 0 } },
        { dateTime: '2024-01-22', value: { dailyRmssd: Number.NaN, deepRmssd: Number.NaN } },
        { dateTime: '2024-01-23', value: {} },
        { dateTime: '2024-01-24' },
        { dateTime: '2024-01-25', value: null },
        { dateTime: '2024-01-26', value: { dailyRmssd: null, deepRmssd: 42 } },
        { dateTime: '2024-01-20T00:00:00', value: { dailyRmssd: 30, deepRmssd: 0 } },
        { dateTime: '2024-01-15T00:00:00', value: { dailyRmssd: 36.4, deepRmssd: 40 } },
      ],
      steps: [
        { dateTime: '01/15/24 08:00:00', value: '1200' },
        { dateTime: '01/15/24 08:01:00', value: 30 },
      ],
      activities: [],
      dateRange: { start: null, end: null },
    });

    expect(rows.find((row) => row.date === '2024-01-21')).toBeUndefined();
    expect(rows.find((row) => row.date === '2024-01-22')).toBeUndefined();
    expect(rows.find((row) => row.date === '2024-01-23')).toBeUndefined();
    expect(rows).toEqual([
      expect.objectContaining({ date: '2024-01-15', steps: 1230, hrv: 36, rhr: 0, sleepHours: 0 }),
      expect.objectContaining({ date: '2024-01-20', hrv: 30, rhr: 0, sleepHours: 0 }),
      expect.objectContaining({ date: '2024-01-26', hrv: 42, rhr: 0, sleepHours: 0 }),
    ]);
  });
});

describe('isFitbitFolder', () => {
  it('detects Fitbit files at the top level or one folder down', () => {
    fs.writeFileSync(path.join(dir, 'steps-2024-01-01.json'), '[]');
    expect(isFitbitFolder(dir)).toBe(true);

    const nested = fs.mkdtempSync(path.join(os.tmpdir(), 'fitbit-nested-'));
    try {
      fs.mkdirSync(path.join(nested, 'Physical Activity'));
      fs.writeFileSync(path.join(nested, 'Physical Activity', 'heart_rate-2024-01-01.json'), '[]');
      expect(isFitbitFolder(nested)).toBe(true);
    } finally {
      fs.rmSync(nested, { recursive: true, force: true });
    }
  });

  it('rejects unrelated folders and missing paths', () => {
    fs.writeFileSync(path.join(dir, 'notes.json'), '[]');
    expect(isFitbitFolder(dir)).toBe(false);
    expect(isFitbitFolder(path.join(dir, 'missing'))).toBe(false);
  });
});

it('retains a single file larger than the runtime argument limit', () => {
  writeJson('steps-2024.json', Array(150_000).fill({ dateTime: '2024-01-14', value: 1 }));
  const data = parseFitbitExport(dir);
  expect(data.steps).toHaveLength(150_000);
  expect(convertFitbitToActivity(data)[0].steps).toBe(150_000);
});
