import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isWhoopFolder, parseWhoopFolder } from '../whoop';

let dir: string;

function write(name: string, content: string): void {
  fs.writeFileSync(path.join(dir, name), content);
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whoop-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('parseWhoopFolder', () => {
  it('returns empty data for a missing folder', () => {
    const data = parseWhoopFolder(path.join(dir, 'missing'));
    expect(data.cycles).toEqual([]);
    expect(data.dateRange).toEqual({ start: null, end: null });
  });

  it('maps physiological cycles, keeping blank cells as null', () => {
    write(
      'physiological_cycles.csv',
      [
        'Cycle start time,Cycle end time,Cycle timezone,Recovery score %,Resting heart rate (bpm),Heart rate variability (ms),Day Strain,Asleep duration (min),Deep (SWS) duration (min)',
        '2026-03-02 22:10:00,2026-03-03 21:55:00,UTC+05:30,67,52,61,12.4,412,95',
        '2026-03-03 21:55:00,,UTC+05:30,,,,8.1,,',
      ].join('\n')
    );

    const { cycles } = parseWhoopFolder(dir);

    expect(cycles).toHaveLength(2);
    expect(cycles[0]).toMatchObject({
      date: '2026-03-02',
      cycleEnd: '2026-03-03 21:55:00',
      timezone: 'UTC+05:30',
      recoveryScore: 67,
      restingHeartRate: 52,
      hrv: 61,
      dayStrain: 12.4,
      asleepDuration: 412,
      deepSleepDuration: 95,
      sleepOnset: null,
    });
    expect(cycles[1]).toMatchObject({
      date: '2026-03-03',
      cycleEnd: null,
      recoveryScore: null,
      hrv: null,
      dayStrain: 8.1,
    });
  });

  it('sorts cycles oldest-first when the export lists newest first', () => {
    write(
      'physiological_cycles.csv',
      [
        'Cycle start time,Recovery score %,Heart rate variability (ms)',
        '2026-03-04 22:00:00,80,70',
        '2026-03-02 22:10:00,67,61',
        '2026-03-03 21:55:00,72,64',
      ].join('\n')
    );

    const { cycles } = parseWhoopFolder(dir);
    expect(cycles.map((cycle) => cycle.date)).toEqual([
      '2026-03-02',
      '2026-03-03',
      '2026-03-04',
    ]);
  });

  it('dates sleeps by onset and reads the nap flag', () => {
    write(
      'sleeps.csv',
      [
        'Cycle start time,Sleep onset,Wake onset,Sleep performance %,Asleep duration (min),Nap',
        '2026-03-02 22:10:00,2026-03-03 00:20:00,2026-03-03 07:40:00,88,410,false',
        '2026-03-03 21:55:00,2026-03-04 14:00:00,2026-03-04 14:35:00,,30,true',
      ].join('\n')
    );

    const { sleeps } = parseWhoopFolder(dir);

    expect(sleeps.map((s) => [s.date, s.isNap, s.sleepPerformance])).toEqual([
      ['2026-03-03', false, 88],
      ['2026-03-04', true, null],
    ]);
  });

  it('parses workouts with defaults for missing duration and activity', () => {
    write(
      'workouts.csv',
      [
        'Cycle start time,Workout start time,Workout end time,Duration (min),Activity name,Activity Strain,HR Zone 5 %,GPS enabled',
        '2026-03-02 22:10:00,2026-03-03 18:00:00,2026-03-03 18:45:00,45,Running,11.2,7,true',
        '2026-03-02 22:10:00,2026-03-05 07:00:00,2026-03-05 07:20:00,,,,,false',
      ].join('\n')
    );

    const { workouts } = parseWhoopFolder(dir);

    expect(workouts[0]).toMatchObject({
      date: '2026-03-03',
      duration: 45,
      activityName: 'Running',
      activityStrain: 11.2,
      hrZone5: 7,
      gpsEnabled: true,
    });
    expect(workouts[1]).toMatchObject({ duration: 0, activityName: 'Unknown', gpsEnabled: false });
  });

  it('orders same-day workouts by start time when the export is newest first', () => {
    write(
      'workouts.csv',
      [
        'Cycle start time,Workout start time,Workout end time,Duration (min),Activity name',
        '2026-03-02 22:10:00,2026-03-03 18:00:00,2026-03-03 18:45:00,45,Evening Run',
        '2026-03-02 22:10:00,2026-03-03 07:00:00,2026-03-03 07:30:00,30,Morning Lift',
      ].join('\n')
    );

    const { workouts } = parseWhoopFolder(dir);
    expect(workouts.map((entry) => entry.activityName)).toEqual(['Morning Lift', 'Evening Run']);
  });

  it('combines split exports before sorting and computing the range', () => {
    for (const [suffix, date, hour] of [
      ['a.CSV', '2026-03-03', '18'],
      ['b.csv', '2026-03-01', '07'],
    ]) {
      write('physiological_cycles_' + suffix, `Cycle start time,Recovery score %\n${date} 07:00:00,0`);
      write('sleeps_' + suffix, `Sleep onset,Nap\n${date} 06:00:00,false`);
      write('workouts_' + suffix, `Workout start time,Duration (min)\n2026-03-02 ${hour}:00:00,20`);
      write('journal_' + suffix, `Cycle start time,Question text\n${date} 07:00:00,Travel?`);
    }
    write('physiological_cycles_z.csv', 'Cycle start time,Recovery score %\n');

    const data = parseWhoopFolder(dir);
    expect(data.cycles.map(c => c.recoveryScore)).toEqual([0, 0]);
    expect(data.cycles.map(c => c.date)).toEqual(['2026-03-01', '2026-03-03']);
    expect(data.sleeps.map(s => s.date)).toEqual(['2026-03-01', '2026-03-03']);
    expect(data.workouts.map(w => w.workoutStart)).toEqual(['2026-03-02 07:00:00', '2026-03-02 18:00:00']);
    expect(data.journalEntries.map(j => j.date)).toEqual(['2026-03-01', '2026-03-03']);
    expect(data.dateRange).toEqual({ start: '2026-03-01', end: '2026-03-03' });
  });

  it('keeps distinct sessions and repeated rows within a file without counting overlapping exports twice', () => {
    const header = 'Workout start time,Activity name';
    const morning = '2026-03-02 07:00:00,Walk';
    write('workouts_1.csv', [header, morning, morning, '2026-03-02 07:00:00,Run'].join('\n'));
    write('workouts_2.csv', [header, morning, '2026-03-02 16:00:00,Swim'].join('\n'));
    write('workouts_3.csv', [header, morning, morning].join('\n'));

    const { workouts } = parseWhoopFolder(dir);
    expect(workouts.map(w => w.activityName)).toEqual(['Walk', 'Walk', 'Run', 'Swim']);
  });

  it('parses journal entries and spans the date range across files', () => {
    write(
      'journal_entries.csv',
      ['Cycle start time,Question text,Answered yes,Notes', '2026-02-20 22:00:00,Caffeine?,true,', '2026-02-21 22:00:00,Alcohol?,false,One drink'].join('\n')
    );
    write('sleeps.csv', ['Cycle start time,Sleep onset,Nap', '2026-03-02 22:10:00,2026-03-03 00:20:00,false'].join('\n'));
    write('workouts.csv', ['Workout start time,Duration (min)', '2026-03-09 18:00:00,30'].join('\n'));
    write('notes.txt', 'not a csv');

    const data = parseWhoopFolder(dir);

    expect(data.journalEntries).toEqual([
      { date: '2026-02-20', cycleStart: '2026-02-20 22:00:00', question: 'Caffeine?', answeredYes: true, notes: null },
      { date: '2026-02-21', cycleStart: '2026-02-21 22:00:00', question: 'Alcohol?', answeredYes: false, notes: 'One drink' },
    ]);
    // Journal entries are not part of the range; sleeps and workouts are.
    expect(data.dateRange).toEqual({ start: '2026-03-03', end: '2026-03-09' });
  });
});

describe('isWhoopFolder', () => {
  it('detects a folder with Whoop CSV exports', () => {
    write('physiological_cycles.csv', 'Cycle start time\n');
    expect(isWhoopFolder(dir)).toBe(true);
  });

  it('detects exports whose extension is upper case, like the parser does', () => {
    write('Sleeps.CSV', 'Cycle start time\n');
    expect(isWhoopFolder(dir)).toBe(true);
    expect(parseWhoopFolder(dir).sleeps).toEqual([]);
  });

  it('rejects files, missing paths and unrelated folders', () => {
    write('readme.csv', 'a\n');
    expect(isWhoopFolder(dir)).toBe(false);
    expect(isWhoopFolder(path.join(dir, 'readme.csv'))).toBe(false);
    expect(isWhoopFolder(path.join(dir, 'missing'))).toBe(false);
  });
});
