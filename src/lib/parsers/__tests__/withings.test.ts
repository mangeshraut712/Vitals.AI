import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { convertWithingsToActivity, isWithingsFolder, parseWithingsExport } from '../withings';

let dir: string;

function write(name: string, lines: string[]): void {
  fs.writeFileSync(path.join(dir, name), lines.join('\n'));
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'withings-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('parseWithingsExport', () => {
  it('returns empty data for a missing folder', () => {
    expect(parseWithingsExport(path.join(dir, 'missing')).bodyMeasurements).toEqual([]);
  });

  it('reads weight, sleep and activity files', () => {
    write('weight.csv', ['Date,Weight (kg),Fat mass (kg),Bone mass (kg),Muscle mass (kg)', '2024-01-14 07:32:10,78.4,15.2,3.1,57.6']);
    write('sleep.csv', [
      'from,to,deepsleepduration,lightsleepduration,remsleepduration,hr_min,hr_average,rmssd,Sleep score',
      '2024-01-14T23:05:00+01:00,2024-01-15T07:00:00+01:00,5400,14400,5400,51,58,44.6,82',
    ]);
    write('raw_sleep_hr.csv', ['from,value', '2024-01-01T00:00:00Z,99']);
    write('activities.csv', ['Date,Steps,Distance (m),HR average (bpm)', '2024-01-16,9100,6800,72']);

    const data = parseWithingsExport(dir);

    expect(data.bodyMeasurements).toEqual([
      expect.objectContaining({ date: '2024-01-14', weight: 78.4, fatMassWeight: 15.2, boneMassWeight: 3.1, muscleMassWeight: 57.6 }),
    ]);
    expect(data.sleepRecords).toEqual([
      expect.objectContaining({ date: '2024-01-14', startTime: '2024-01-14T23:05:00+01:00', rmssd: 44.6, sleepScore: 82 }),
    ]);
    expect(data.activityRecords).toEqual([expect.objectContaining({ date: '2024-01-16', steps: 9100, distance: 6800 })]);
    expect(data.dateRange).toEqual({ start: '2024-01-14', end: '2024-01-16' });
  });

  it('merges daily step and calorie aggregates into activity records', () => {
    write('activities.csv', ['Date,Steps,Total calories (kcal)', '2024-01-15,,']);
    write('aggregates_steps.csv', ['date,value', '2024-01-15,4200', '2024-01-16,8000']);
    write('aggregates_calories_passive.csv', ['date,value', '2024-01-16,1600']);
    write('aggregates_calories_earned.csv', ['date,value', '2024-01-16,350', '2024-01-17,200']);

    const { activityRecords } = parseWithingsExport(dir);

    expect(activityRecords).toEqual([
      expect.objectContaining({ date: '2024-01-15', steps: 4200 }),
      { date: '2024-01-16', steps: 8000, totalCalories: 1950 },
      { date: '2024-01-17', steps: undefined, totalCalories: 200 },
    ]);
  });

  it('keeps calorie aggregates when the export has no step aggregates', () => {
    write('aggregates_calories_earned.csv', ['date,value', '2024-01-16,350']);

    expect(parseWithingsExport(dir).activityRecords).toEqual([
      { date: '2024-01-16', steps: undefined, totalCalories: 350 },
    ]);
  });
});

describe('convertWithingsToActivity', () => {
  it('takes HRV and RHR from sleep and falls back to activity heart rate', () => {
    const rows = convertWithingsToActivity({
      bodyMeasurements: [],
      sleepRecords: [
        { date: '2024-01-14', startTime: '', endTime: '', deepSleepDuration: 5400, lightSleepDuration: 14400, remSleepDuration: 5400, hrMin: 50.6, rmssd: 44.6, sleepScore: 82 },
      ],
      activityRecords: [
        { date: '2024-01-14', steps: 9100, hrAverage: 70 },
        { date: '2024-01-16', steps: 3000, hrAverage: 71.6 },
      ],
      intraDayActivities: [],
      dateRange: { start: null, end: null },
    });

    expect(rows).toEqual([
      { date: '2024-01-14', hrv: 45, rhr: 51, sleepHours: 7, sleepScore: 82, steps: 9100 },
      { date: '2024-01-16', hrv: 0, rhr: 72, sleepHours: 0, steps: 3000 },
    ]);
  });
});

describe('isWithingsFolder', () => {
  it('recognises Withings export files only', () => {
    expect(isWithingsFolder(dir)).toBe(false);
    write('notes.csv', ['a']);
    expect(isWithingsFolder(dir)).toBe(false);
    write('aggregates_steps.csv', ['date,value']);
    expect(isWithingsFolder(dir)).toBe(true);
    expect(isWithingsFolder(path.join(dir, 'notes.csv'))).toBe(false);
  });
});

it('keeps recorded zeros and omits calorie-only dates from daily summaries', () => {
  write('activities.csv', ['Date,Steps,Total calories (kcal)', '2024-01-16,0,0']);
  write('aggregates_calories_earned.csv', ['date,value', '2024-01-16,350', '2024-01-17,200']);
  const data = parseWithingsExport(dir);
  expect(data.activityRecords[0]).toMatchObject({ steps: 0, totalCalories: 0 });
  expect(data.activityRecords[1]).toMatchObject({ totalCalories: 200 });
  expect(convertWithingsToActivity(data)).toEqual([
    expect.objectContaining({ date: '2024-01-16', steps: 0 }),
  ]);
});
