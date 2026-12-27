import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { convertGoogleFitToActivity, isGoogleFitFolder, parseGoogleFitExport } from '../google-fit';

let dir: string;

function write(rel: string, lines: string[]): void {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join('\n'));
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gfit-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('parseGoogleFitExport', () => {
  it('returns empty data for a missing folder', () => {
    expect(parseGoogleFitExport(path.join(dir, 'missing')).dailySummaries).toEqual([]);
  });

  it('reads the Takeout "Daily activity metrics.csv" as daily summaries', () => {
    write('Takeout/Fit/Daily activity metrics/Daily activity metrics.csv', [
      'Date,Move Minutes count,Calories (kcal),Distance (m),Heart Points,Average heart rate (bpm),Max heart rate (bpm),Min heart rate (bpm),Step count',
      '2024-01-14,62,2210.5,6120.2,18,74.2,151,55,8123',
      '2024-01-15,,,,,,,,',
    ]);

    const data = parseGoogleFitExport(dir);

    expect(data.activities).toEqual([]);
    expect(data.dailySummaries).toEqual([
      expect.objectContaining({ date: '2024-01-14', steps: 8123, moveMinutes: 62, heartPoints: 18, heartRateMin: 55 }),
      expect.objectContaining({ date: '2024-01-15', steps: undefined }),
    ]);
    expect(data.dateRange).toEqual({ start: '2024-01-14', end: '2024-01-15' });
  });

  it('merges partial daily metrics across files without losing steps or the minimum heart rate', () => {
    const header = 'Date,Step count,Min heart rate (bpm),Average heart rate (bpm)';
    write('Fit/a/Daily activity metrics.csv', [
      header,
      '2024-01-14,8123,54.6,75',
      '2024-01-15,,,71.4',
    ]);
    write('Fit/b/Daily activity metrics.csv', [
      header,
      '2024-01-14,,,74.2',
      '2024-01-15,0,57.6,',
    ]);

    expect(convertGoogleFitToActivity(parseGoogleFitExport(dir))).toMatchObject([
      { date: '2024-01-14', steps: 8123, rhr: 55 },
      { date: '2024-01-15', steps: 0, rhr: 58 },
    ]);
  });

  it('ignores malformed later fields but accepts a corrected total including zero', () => {
    write('daily_summary.csv', [
      'Date,Step count,Min heart rate (bpm),Average heart rate (bpm)',
      '2024-01-14,100,55,',
      '2024-01-14,120,,',
      '2024-01-14,   ,false,',
      '2024-01-15,30,,72',
      '2024-01-15,0,,',
      '2024-01-15,Infinity,,Infinity',
      '2024-01-16,24,60,',
      '2024-01-16,false,   ,',
      '2024-01-17,+300,+65,',
      '2024-01-17,-2,0.1,',
      '2024-01-18,+3e2,5.5E1,',
      '2024-01-18,0b11,0x40,',
      '2024-01-19,150,,+7.2e1',
      '2024-01-19,0o77,,0x30',
    ]);
    expect(convertGoogleFitToActivity(parseGoogleFitExport(dir))).toMatchObject([
      { date: '2024-01-14', steps: 120, rhr: 55 },
      { date: '2024-01-15', steps: 0, rhr: 72 },
      { date: '2024-01-16', steps: 24, rhr: 60 },
      { date: '2024-01-17', steps: 300, rhr: 65 },
      { date: '2024-01-18', steps: 300, rhr: 55 },
      { date: '2024-01-19', steps: 150, rhr: 72 },
    ]);
  });

  it('routes sleep, heart rate, SpO2 and activity session files', () => {
    write('Fit/sleep_segments.csv', [
      'Start time,End time,Sleep stage,Duration (ms)',
      '2024-01-14T23:10:00Z,2024-01-15T01:10:00Z,light,7200000',
      'bad,row,deep,60000',
    ]);
    write('Fit/heart_rate_bpm.csv', ['Start time,BPM', '2024-01-14T10:00:00Z,64']);
    write('Fit/spo2.csv', ['Start time,SpO2 (%)', '2024-01-14T03:00:00Z,97']);
    write('Fit/activity_sessions.csv', [
      'Start time,End time,Activity type,Step count,Distance (m)',
      '2024-01-16T07:00:00Z,2024-01-16T07:30:00Z,Running,4100,5000',
    ]);
    write('Fit/readme.txt', ['ignored']);

    const data = parseGoogleFitExport(dir);

    expect(data.sleepRecords).toEqual([
      { date: '2024-01-14', startTime: '2024-01-14T23:10:00Z', endTime: '2024-01-15T01:10:00Z', sleepType: 'light', durationMinutes: 120 },
    ]);
    expect(data.heartRates).toEqual([{ date: '2024-01-14', time: '2024-01-14T10:00:00Z', bpm: 64 }]);
    expect(data.oxygenSaturation).toEqual([{ date: '2024-01-14', time: '2024-01-14T03:00:00Z', spO2: 97 }]);
    expect(data.activities).toEqual([
      expect.objectContaining({ date: '2024-01-16', activityType: 'Running', steps: 4100, distance: 5000 }),
    ]);
    expect(data.dateRange).toEqual({ start: '2024-01-16', end: '2024-01-16' });
  });
});

describe('convertGoogleFitToActivity', () => {
  it('uses min heart rate as RHR and sums non-awake sleep minutes', () => {
    const rows = convertGoogleFitToActivity({
      activities: [],
      dailySummaries: [
        { date: '2024-01-14', steps: 8123, heartRateMin: 54.6, heartRateAvg: 70 },
        { date: '2024-01-15', steps: 300, heartRateAvg: 71.4 },
      ],
      sleepRecords: [
        { date: '2024-01-14', startTime: '', endTime: '', sleepType: 'light', durationMinutes: 200 },
        { date: '2024-01-14', startTime: '', endTime: '', sleepType: 'deep', durationMinutes: 100 },
        { date: '2024-01-14', startTime: '', endTime: '', sleepType: 'awake', durationMinutes: 40 },
        { date: '2024-01-13', startTime: '', endTime: '', sleepType: 'rem' },
      ],
      heartRates: [],
      oxygenSaturation: [],
      dateRange: { start: null, end: null },
    });

    expect(rows).toEqual([
      { date: '2024-01-13', hrv: 0, rhr: 0, sleepHours: 0 },
      { date: '2024-01-14', hrv: 0, rhr: 55, sleepHours: 5, steps: 8123 },
      { date: '2024-01-15', hrv: 0, rhr: 71, sleepHours: 0, steps: 300 },
    ]);
  });
});

describe('isGoogleFitFolder', () => {
  it('detects a Takeout folder and nested Google Fit files', () => {
    fs.mkdirSync(path.join(dir, 'Takeout'));
    expect(isGoogleFitFolder(dir)).toBe(true);

    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'gfit-other-'));
    try {
      expect(isGoogleFitFolder(other)).toBe(false);
      fs.mkdirSync(path.join(other, 'a', 'b'), { recursive: true });
      fs.writeFileSync(path.join(other, 'a', 'b', 'heart_rate_bpm.csv'), '');
      expect(isGoogleFitFolder(other)).toBe(true);
    } finally {
      fs.rmSync(other, { recursive: true, force: true });
    }
    expect(isGoogleFitFolder(path.join(dir, 'missing'))).toBe(false);
  });

  it('detects a folder holding only the Daily activity metrics export', () => {
    fs.mkdirSync(path.join(dir, 'Daily activity metrics'));
    expect(isGoogleFitFolder(dir)).toBe(true);
  });
});

it('retains a single file larger than the runtime argument limit', () => {
  write('heart_rate.csv', [
    'Start time,BPM',
    ...Array(150_000).fill('2024-01-14 08:00:00,70'),
    '2024-01-14 09:00:00,56',
  ]);
  write('spo2.csv', ['Start time,SpO2 (%)', ...Array(150_000).fill('2024-01-14 08:00:00,97')]);
  const data = parseGoogleFitExport(dir);
  expect(data.oxygenSaturation).toHaveLength(150_000);
  expect(data.heartRates).toHaveLength(150_001);
  expect(data.heartRates.at(-1)?.bpm).toBe(56);
});

describe('Google Fit sleep duration', () => {
  it('counts the same time whether exported as a block or 30-second intervals', () => {
    const start = Date.UTC(2024, 0, 14);
    const stamp = (i: number) => new Date(start + i * 30_000).toISOString();
    write('sleep_segments.csv', [
      'Start time,End time,Sleep stage,Duration (ms)',
      ...Array.from({ length: 720 }, (_, i) => `${stamp(i)},${stamp(i + 1)},light,30000`),
      '2024-01-15T00:00:00Z,2024-01-15T06:00:00Z,light,21600000',
    ]);

    const data = parseGoogleFitExport(dir);
    expect(data.sleepRecords[0].durationMinutes).toBe(0.5);
    const days = convertGoogleFitToActivity(data);
    expect(days.map(day => day.sleepHours)).toEqual([6, 6]);
  });

  it('excludes awake intervals regardless of capitalization and ignores negative durations', () => {
    write('sleep_segments.csv', [
      'start_time,sleep_type,duration_minutes',
      '2024-01-14T01:00:00Z,deep,60',
      '2024-01-14T02:00:00Z,Awake,30',
      '2024-01-14T02:30:00Z,rem,-10',
      '2024-01-14T02:40:00Z,rem,1e308',
      '2024-01-15T00:00:00Z, AWAKE ,30',
    ]);

    const days = convertGoogleFitToActivity(parseGoogleFitExport(dir));
    expect(days.map(day => day.sleepHours)).toEqual([1, 0]);
  });
});
