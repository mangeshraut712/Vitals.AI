import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { convertSamsungToActivity, isSamsungFolder, parseSamsungCsv, parseSamsungExport } from '../samsung-health';

let dir: string;

function write(rel: string, lines: string[]): string {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join('\n'));
  return file;
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shealth-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('parseSamsungCsv', () => {
  it('drops the metadata line and the column namespace of a real export', () => {
    const file = write('com.samsung.shealth.tracker.heart_rate.20240115.csv', [
      'com.samsung.shealth.tracker.heart_rate,6313001,4',
      'source,com.samsung.health.heart_rate.start_time,com.samsung.health.heart_rate.heart_rate,com.samsung.health.heart_rate.min,',
      '0,2024-01-14 08:00:00.000,61,55,',
    ]);
    expect(parseSamsungCsv(file)).toEqual([{ source: 0, start_time: '2024-01-14 08:00:00.000', heart_rate: 61, min: 55, '': null }]);
  });

  it('keeps a real header whose first column is namespaced', () => {
    const file = write('sleep-no-preamble.csv', ['com.samsung.health.sleep.comment,start_time,duration', 'ok,2024-01-14 23:00:00,420']);
    expect(parseSamsungCsv(file)).toEqual([{ comment: 'ok', start_time: '2024-01-14 23:00:00', duration: 420 }]);
  });

  it('reads plain CSVs without a metadata line unchanged', () => {
    const file = write('sleep.csv', ['start_time,duration', '2024-01-14 23:00:00,420']);
    expect(parseSamsungCsv(file)).toEqual([{ start_time: '2024-01-14 23:00:00', duration: 420 }]);
  });
});

describe('parseSamsungExport', () => {
  it('returns empty data for a missing folder', () => {
    expect(parseSamsungExport(path.join(dir, 'missing')).sleepRecords).toEqual([]);
  });

  it('parses a Samsung Health download, including its nested folders', () => {
    write('samsunghealth_user_20240115/com.samsung.shealth.sleep.20240115.csv', [
      'com.samsung.shealth.sleep,6302001,4',
      'sleep_score,efficiency,com.samsung.health.sleep.start_time,com.samsung.health.sleep.end_time',
      '84,92.5,2024-01-14 23:10:00.000,2024-01-15 06:40:00.000',
    ]);
    write('samsunghealth_user_20240115/com.samsung.shealth.tracker.heart_rate.20240115.csv', [
      'com.samsung.shealth.tracker.heart_rate,6313001,4',
      'com.samsung.health.heart_rate.start_time,com.samsung.health.heart_rate.heart_rate',
      '2024-01-16 08:00:00.000,63',
    ]);
    write('samsunghealth_user_20240115/com.samsung.shealth.stress.20240115.csv', [
      'com.samsung.shealth.stress,6304001,4',
      'start_time,score',
      '2024-01-16 12:00:00.000,35',
    ]);
    write('samsunghealth_user_20240115/com.samsung.shealth.exercise.20240115.csv', [
      'com.samsung.shealth.exercise,6306001,4',
      'com.samsung.health.exercise.start_time,com.samsung.health.exercise.exercise_type,com.samsung.health.exercise.duration,com.samsung.health.exercise.mean_heart_rate',
      '2024-01-17 07:00:00.000,1002,1800000,141',
    ]);

    const data = parseSamsungExport(dir);

    expect(data.sleepRecords).toEqual([
      expect.objectContaining({ date: '2024-01-14', startTime: '2024-01-14 23:10:00.000', sleepScore: 84, sleepEfficiency: 92.5 }),
    ]);
    expect(data.heartRateRecords).toEqual([expect.objectContaining({ date: '2024-01-16', heartRate: 63 })]);
    expect(data.stressRecords).toEqual([expect.objectContaining({ date: '2024-01-16', stressScore: 35 })]);
    expect(data.workouts).toEqual([
      expect.objectContaining({ date: '2024-01-17', activityType: '1002', duration: 1800000, hrAverage: 141 }),
    ]);
    expect(data.dateRange).toEqual({ start: '2024-01-14', end: '2024-01-17' });
  });
});

describe('convertSamsungToActivity', () => {
  it('builds daily rows from sleep, heart rate and steps', () => {
    const rows = convertSamsungToActivity({
      sleepRecords: [{ date: '2024-01-14', startTime: '', endTime: '', totalSleepDuration: 450, sleepScore: 84, hrMin: 52.4 }],
      heartRateRecords: [
        { date: '2024-01-14', time: '', heartRate: 48 },
        { date: '2024-01-16', time: '', heartRate: 70 },
        { date: '2024-01-16', time: '', heartRate: 61.6 },
        { date: '2024-01-16', time: '', heartRate: 0 },
      ],
      stressRecords: [],
      activityRecords: [{ date: '2024-01-16', steps: 9000 }],
      bodyComposition: [],
      workouts: [],
      dateRange: { start: null, end: null },
    });

    expect(rows).toEqual([
      { date: '2024-01-14', hrv: 0, rhr: 52, sleepHours: 7.5, sleepScore: 84 },
      { date: '2024-01-16', hrv: 0, rhr: 62, sleepHours: 0, steps: 9000 },
    ]);
  });
});

describe('isSamsungFolder', () => {
  it('recognises Samsung export names and ignores other folders', () => {
    expect(isSamsungFolder(dir)).toBe(false);
    write('notes/readme.txt', ['x']);
    expect(isSamsungFolder(dir)).toBe(false);
    write('export/com.samsung.health.weight.20240115.csv', ['x']);
    expect(isSamsungFolder(dir)).toBe(true);
    expect(isSamsungFolder(path.join(dir, 'missing'))).toBe(false);
  });
});

it('keeps sleep sessions and daily step totals separate from detail exports', () => {
  const sleep = ['start_time,duration,sleep_score', '2024-02-03 01:00:00,360,80'];
  write('com.samsung.shealth.sleep.20240204.csv', sleep);
  for (const detail of ['sleep_stage', 'sleep_goal', 'sleep_snoring', 'sleep_combined']) {
    write(`com.samsung.shealth.${detail}.20240204.csv`, ['start_time,duration', '2024-02-03 02:00:00,8']);
  }
  write('com.samsung.shealth.tracker.pedometer_day_summary.20240204.csv', ['date,count', '2024-02-03,8000']);
  write('com.samsung.shealth.tracker.pedometer_step_count.20240204.csv', ['start_time,count', '2024-02-03 13:15:00,7']);
  const data = parseSamsungExport(dir);
  expect(data.sleepRecords).toHaveLength(1);
  expect(data.activityRecords).toHaveLength(1);
  expect(convertSamsungToActivity(data)[0]).toMatchObject({ steps: 8000, sleepScore: 80 });
});

it('retains a single file larger than the runtime argument limit', () => {
  write('com.samsung.shealth.tracker.heart_rate.csv', [
    'com.samsung.shealth.tracker.heart_rate,6313001,4',
    'com.samsung.health.heart_rate.start_time,com.samsung.health.heart_rate.heart_rate',
    ...Array(150_000).fill('2024-01-14 08:00:00.000,70'),
    '2024-01-14 09:00:00.000,56',
    '2024-01-15 10:00:00.000,64',
  ]);
  const data = parseSamsungExport(dir);
  expect(data.heartRateRecords).toHaveLength(150_002);
  expect(convertSamsungToActivity(data)).toMatchObject([
    { date: '2024-01-14', rhr: 56 },
    { date: '2024-01-15', rhr: 64 },
  ]);
});

describe('Samsung daily step updates', () => {
  it.each(['', '  ', 'true', 'FALSE', 'Infinity', '1e999', '0x10', '-1', '3.5'])(
    'keeps steps when a later distance row has an invalid count %j',
    count => {
      write('pedometer.csv', ['date,count,distance', '2024-02-29,1234,700', '2024-02-29,' + count + ',800']);
      const data = parseSamsungExport(dir);
      expect(data.activityRecords[1]).toMatchObject({ distance: 800, steps: undefined });
      expect(convertSamsungToActivity(data)[0].steps).toBe(1234);
    },
  );

  it('keeps a recorded zero and lets a later valid total replace the previous one', () => {
    write('activity.csv', ['date,steps', '2024-02-28,20', '2024-02-28,0', '2024-02-29,5', '2024-02-29,100']);
    expect(convertSamsungToActivity(parseSamsungExport(dir)).map(row => row.steps)).toEqual([0, 100]);
  });
});
