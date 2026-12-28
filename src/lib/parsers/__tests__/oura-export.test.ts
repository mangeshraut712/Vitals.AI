import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { convertOuraToActivity, parseOuraExport } from '../oura';

function exportFolder() {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'oura-export-'));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

describe('parseOuraExport', () => {
  it.each([false, true])('skips malformed rows without losing other months (wrapped: %s)', (wrapped) => {
    const folder = exportFolder();
    const rows = [
      null, {}, 'missing', { day: 12 }, { day: {} }, { day: 'unknown' },
      { day: '2026-01-31', steps: 0 },
    ];
    writeFileSync(path.join(folder, 'daily_activity_01.json'),
      JSON.stringify(wrapped ? { data: rows } : rows));
    writeFileSync(path.join(folder, 'daily_activity_02.json'),
      JSON.stringify([{ day: '2026-02-01', steps: 90 }]));

    const data = parseOuraExport(folder);
    expect(data.activities).toHaveLength(2);
    expect(data.dateRange).toEqual({ start: '2026-01-31', end: '2026-02-01' });
    expect(convertOuraToActivity(data).map(({ date, steps }) => [date, steps])).toEqual([
      ['2026-01-31', 0], ['2026-02-01', 90],
    ]);
  });

  it('keeps valid daily series and timestamped heart rates beside incomplete records', () => {
    const folder = exportFolder();
    const day = '2026-02-01';
    const reading = { timestamp: day + 'T12:00:00Z', bpm: 71, source: 'awake' };
    for (const [name, record] of Object.entries({
      daily_readiness: { day, score: 0 },
      daily_sleep: { day, score: 77 },
      sleep: { day, total_sleep_duration: 25200 },
      heart_rate: reading,
    })) {
      writeFileSync(path.join(folder, name + '.json'), JSON.stringify({ data: [null, record, {}] }));
    }

    const data = parseOuraExport(folder);
    expect(data.heartRates).toEqual([reading]);
    expect(convertOuraToActivity(data)).toMatchObject([
      { date: day, recovery: 0, sleepScore: 77, sleepHours: 7 },
    ]);
  });

  it('rejects invalid calendar days and suffixes without overwriting a valid day', () => {
    const folder = exportFolder();
    writeFileSync(path.join(folder, 'daily_activity_01.json'), JSON.stringify([
      { day: '2024-02-29', steps: 88 },
    ]));
    writeFileSync(path.join(folder, 'daily_activity_02.json'), JSON.stringify({ data: [
      { day: '2024-02-29oops', steps: 99 },
      { day: '2024-02-29T25:00:00Z', steps: 101 },
      { day: '2026-02-29', steps: 20 },
      { day: '2026-02-01T23:59:59.123456-05:00', steps: 0 },
    ] }));
    writeFileSync(path.join(folder, 'daily_activity_03.csv'),
      'day,steps\n2026-01-31 23:30:00-0500,123\n2026-04-31,55\n');

    const data = parseOuraExport(folder);
    expect(convertOuraToActivity(data).map(({ date, steps }) => [date, steps])).toEqual([
      ['2024-02-29', 88],
      ['2026-01-31', 123],
      ['2026-02-01', 0],
    ]);
    expect(data.dateRange).toEqual({ start: '2024-02-29', end: '2026-02-01' });
  });

  it('keeps monthly activity files even when another CSV contains only headers', () => {
    const folder = exportFolder();
    writeFileSync(path.join(folder, 'daily_activity_01.csv'), 'day,steps\n2026-01-31,0\n');
    writeFileSync(path.join(folder, 'daily_activity_02.csv'), 'day,steps\n2026-02-01,120\n');
    writeFileSync(path.join(folder, 'daily_activity_03.csv'), 'day,steps\n');

    const data = parseOuraExport(folder);
    expect(convertOuraToActivity(data).map(({ date, steps }) => [date, steps])).toEqual([
      ['2026-01-31', 0],
      ['2026-02-01', 120],
    ]);
    expect(data.dateRange).toEqual({ start: '2026-01-31', end: '2026-02-01' });
  });

  it('combines array and wrapped daily sleep exports and reports their full date range', () => {
    const folder = exportFolder();
    writeFileSync(path.join(folder, 'daily_sleep_01.json'), JSON.stringify([{ day: '2026-01-31', score: 81 }]));
    writeFileSync(path.join(folder, 'daily_sleep_02.json'), JSON.stringify({ data: [{ day: '2026-02-01', score: 74 }] }));

    const data = parseOuraExport(folder);
    expect(convertOuraToActivity(data).map(({ date, sleepScore }) => [date, sleepScore])).toEqual([
      ['2026-01-31', 81],
      ['2026-02-01', 74],
    ]);
    expect(data.dateRange).toEqual({ start: '2026-01-31', end: '2026-02-01' });
  });

  it.each(['00', '99'])('separates CSV sleep sessions from daily scores and timing (%s)', (prefix) => {
    const folder = exportFolder();
    writeFileSync(path.join(folder, '50_sleep.csv'),
      'day,total_sleep_duration,average_hrv,lowest_heart_rate\n2026-02-01,25200,56,51\n');
    writeFileSync(path.join(folder, prefix + '_dailysleep.csv'),
      'day,score,total_sleep\n2026-02-01,84,90\n');
    writeFileSync(path.join(folder, prefix + '_daily_sleep.csv'), 'day,score\n2026-02-02,0\n');
    writeFileSync(path.join(folder, prefix + '_sleeptime.csv'),
      'day,recommendation\n2026-02-01,earlier\n2026-02-03,later\n');

    const data = parseOuraExport(folder);
    const days = convertOuraToActivity(data);
    expect(days[0]).toMatchObject({ hrv: 56, rhr: 51, sleepHours: 7, sleepScore: 84 });
    expect(days[1]).toMatchObject({ date: '2026-02-02', sleepScore: 0 });
    expect(data.sleeps).toHaveLength(1);
    expect(data.sleepScores).toHaveLength(2);
    expect(data.dateRange).toEqual({ start: '2026-02-01', end: '2026-02-02' });
  });

  it('keeps JSON timing recommendations out of session readings', () => {
    const folder = exportFolder();
    writeFileSync(path.join(folder, 'sleep_01.csv'), 'date,total,rmssd,hr_lowest\n2026-01-15,28800,45,55\n');
    writeFileSync(path.join(folder, 'sleep_time.json'), JSON.stringify([{ day: '2026-01-15' }]));
    const data = parseOuraExport(folder);
    expect(data.sleeps).toHaveLength(1);
    expect(convertOuraToActivity(data)[0]).toMatchObject({ sleepHours: 8, hrv: 45, rhr: 55 });
  });
});

describe('partial Oura sleep readings', () => {
  it.each(['json', 'csv'])('keeps measurements when a later %s row only supplies efficiency', format => {
    const folder = exportFolder();
    const day = '2024-02-29';
    const content = format === 'json'
      ? JSON.stringify([
          { day, total_sleep_duration: 25200, average_hrv: 55, lowest_heart_rate: 51 },
          { day, efficiency: 96, average_hrv: null, lowest_heart_rate: false },
        ])
      : ['day,total,rmssd,hr_lowest,efficiency', day + ',25200,55,51,', day + ',,  ,false,96'].join('\n');
    writeFileSync(path.join(folder, 'sleep.' + format), content);
    expect(convertOuraToActivity(parseOuraExport(folder))).toMatchObject([
      { date: day, sleepHours: 7, hrv: 55, rhr: 51, sleepScore: 96 },
    ]);
  });

  it('uses the average only when the lowest heart rate is missing', () => {
    const folder = exportFolder();
    writeFileSync(path.join(folder, 'sleep.csv'), [
      'day,lowest_heart_rate,average_heart_rate',
      '2024-02-27,51,60',
      '2024-02-27,0,',
      '2024-02-28,0,61',
      '2024-02-29,,62',
    ].join('\n'));
    const rows = convertOuraToActivity(parseOuraExport(folder));
    expect(rows.map(row => row.rhr)).toEqual([0, 0, 62]);
  });

  it('updates only supplied fields and respects measured zeros and the daily score', () => {
    const folder = exportFolder();
    writeFileSync(path.join(folder, 'sleep.csv'), [
      'date,total,rmssd,hr_average,efficiency',
      '2024-02-29,25200,55,63,96',
      '2024-02-29,0,0,,90',
    ].join('\n'));
    writeFileSync(path.join(folder, 'daily_sleep.csv'), 'day,score\n2024-02-29,0');
    expect(convertOuraToActivity(parseOuraExport(folder))[0]).toMatchObject({
      sleepHours: 0, hrv: 0, rhr: 63, sleepScore: 0,
    });
  });
});
