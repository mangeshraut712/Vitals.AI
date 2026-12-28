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

  it('keeps weight, sleep and activity records from every file in date order', () => {
    for (const [part, date, steps] of [['a', '2024-02-01', 0], ['b', '2024-01-31', 450]] as const) {
      write(`weight-${part}.csv`, ['Date,Weight (kg)', `${date} 07:00:00,70`]);
      write(`sleep-${part}.csv`, ['from,hr_min', `${date}T23:00:00Z,55`]);
      write(`activity-${part}.csv`, ['Date,Steps', `${date},${steps}`]);
    }
    write('activity-empty.csv', ['Date,Steps']);
    write('aggregates_steps.csv', ['date,value', '2024-02-01,999']);

    const data = parseWithingsExport(dir);
    for (const records of [data.bodyMeasurements, data.sleepRecords, data.activityRecords]) {
      expect(records.map(row => row.date)).toEqual(['2024-01-31', '2024-02-01']);
    }
    expect(data.dateRange).toEqual({ start: '2024-01-31', end: '2024-02-01' });
    expect(convertWithingsToActivity(data).map(row => row.steps)).toEqual([450, 0]);
  });

  it('removes overlapping copies without losing repeats or distinct readings on one day', () => {
    const first = '2024-02-01 07:00:00,70';
    write('weight-a.csv', ['Date,Weight (kg)', first, first]);
    write('weight-b.csv', ['Date,Weight (kg)', first, '2024-02-01 19:00:00,70']);
    write('activity-a.csv', ['Date,Steps', '2024-02-01,250', '2024-02-02,300']);
    write('activity-b.csv', ['Steps,Date', '300,2024-02-02', '400,2024-02-03']);

    const data = parseWithingsExport(dir);
    expect(data.bodyMeasurements).toHaveLength(3);
    expect(data.activityRecords.map(row => row.steps)).toEqual([250, 300, 400]);
  });

  it('selects the latest body composition when overlapping exports repeat a morning reading', async () => {
    const morning = '2024-02-01 07:00:00,70';
    write('weight-a.csv', ['Date,Weight (kg)', morning]);
    write('weight-b.csv', ['Date,Weight (kg)', '2024-02-01 19:00:00,71', morning]);
    const files = await import('@/lib/files');
    vi.spyOn(files, 'getDataFiles').mockReturnValue([{
      name: 'withings', type: 'activity_folder', path: dir, extension: '',
      isFolder: true, trackerType: 'withings',
    }]);
    const { HealthDataStore } = await import('@/lib/store/health-data');
    await HealthDataStore.loadAllData();
    expect(await HealthDataStore.getBodyComp()).toMatchObject({
      scanDate: '2024-02-01', totalMass: 156.5,
    });
  });

  it('orders readings within a day by offset and fractional second', () => {
    write('weight-a.csv', ['Date,Weight (kg)', '2024-02-01T09:00:00.050Z,70']);
    write('weight-b.csv', ['Date,Weight (kg)', '2024-02-01T08:00:00.12-01:00,71']);
    expect(parseWithingsExport(dir).bodyMeasurements.map(row => row.weight)).toEqual([71, 70]);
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

  it('rejects impossible days and malformed suffixes while retaining local timestamp dates', () => {
    write('weight.csv', ['Date,Weight (kg)', '2023-02-29,75', '2024-02-29 08:00:00,74.5']);
    write('sleep.csv', ['from,hr_min', '2024-04-31,57', '2024-02-29T23:59:59.123-08:00,54']);
    write('activities.csv', ['Date,Steps', '2024-02-29T25:00,500', '2024-02-29oops,600', '2024-02-29T03:00+25:78,444']);
    write('aggregates_steps.csv', ['date,value', '2024-02-29,350', '2024-02-290,999']);
    write('aggregates_calories_earned.csv', ['date,value', '2024-02-30,800']);

    const data = parseWithingsExport(dir);
    expect(data.dateRange).toEqual({ start: '2024-02-29', end: '2024-02-29' });
    expect(data.bodyMeasurements.map(row => row.weight)).toEqual([74.5]);
    expect(data.sleepRecords.map(row => row.hrMin)).toEqual([54]);
    expect(data.activityRecords.map(row => row.steps)).toEqual([350]);
  });

  it.each(['   ', '\t', 'true', 'FALSE', 'Infinity', '1e999', '0x40'])(
    'does not overwrite a reading with %j',
    value => {
      write('aggregates_steps.csv', ['date,value', '2024-02-29,350', `2024-02-29,${value}`]);
      expect(convertWithingsToActivity(parseWithingsExport(dir))[0].steps).toBe(350);
    },
  );

  it('keeps decimal values, explicit zeros and the other fields of partial rows', () => {
    write('activities.csv', ['Date,Steps,Distance (m)', '2024-01-01,  ,+1.25e2', '2024-01-02,0,1e999']);
    write('aggregates_steps.csv', ['date,value', '2024-01-01,250', '2024-01-02,300']);
    const rows = parseWithingsExport(dir).activityRecords;
    expect(rows.map(row => [row.steps, row.distance])).toEqual([[250, 125], [0, undefined]]);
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

it.each([
  ['activities.csv', 'Date,Steps', { steps: 4321 }],
  ['Daily_Activity.CSV', 'Date,Steps', { steps: 4321 }],
  ['aggregates_calories_passive.csv', 'date,value', { totalCalories: 4321 }],
  ['aggregates_calories_earned.csv', 'date,value', { totalCalories: 4321 }],
] as const)('discovers %s even without weight, sleep or step aggregates', (file, header, expected) => {
  write(file, [header, '2024-01-16,4321']);
  expect(parseWithingsExport(dir).activityRecords).toMatchObject([{ date: '2024-01-16', ...expected }]);
  expect(isWithingsFolder(dir)).toBe(true);
});

it('ignores raw activity, unrelated files and directories named like exports', () => {
  write('raw_activity.csv', ['date,value']);
  write('activity.txt', ['date,value']);
  fs.mkdirSync(path.join(dir, 'activities.csv'));
  expect(isWithingsFolder(dir)).toBe(false);
});

describe('Withings activity discovery', () => {
  async function discover() {
    vi.resetModules();
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    const { getDataFiles } = await import('../../files');
    return getDataFiles().filter(file => file.trackerType).map(file => file.path);
  }

  const base = 'data/Activity/Withings';
  it.each([base, base + '/export', 'withings data'])('finds activities in %s', async folder => {
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
    write(folder + '/activities.csv', ['Date,Steps', '2024-01-16,4321']);
    expect(await discover()).toEqual([path.join(dir, folder)]);
  });

  it.each([
    ['data/Activity/Google Fit', 'Daily activity metrics.csv', 'aggregates_calories_passive.csv'],
    [base + '/export', 'aggregates_steps.csv', 'activities.csv'],
    [base, 'activities.csv', 'aggregates_calories_earned.csv'],
  ])('keeps %s instead of adding a standalone root export', async (folder, file, extra) => {
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
    fs.mkdirSync(path.join(dir, 'withings data'));
    write(folder + '/' + file, ['Date,Steps', '2024-01-16,4321']);
    write('withings data/' + extra, ['date,value', '2024-01-16,500']);
    expect(await discover()).toEqual([path.join(dir, folder)]);
  });

  it('prefers root step data over an organized calorie-only export', async () => {
    fs.mkdirSync(path.join(dir, base), { recursive: true });
    fs.mkdirSync(path.join(dir, 'withings data'));
    write(base + '/aggregates_calories_earned.csv', ['date,value', '2024-01-16,500']);
    write('withings data/activities.csv', ['Date,Steps', '2024-01-16,4321']);
    expect(await discover()).toEqual([path.join(dir, 'withings data')]);
  });

  it('keeps a legacy activity CSV ahead of a standalone root file', async () => {
    fs.mkdirSync(path.join(dir, 'data'));
    fs.mkdirSync(path.join(dir, 'withings data'));
    write('data/activity.csv', ['date,steps', '2024-01-16,1234']);
    write('withings data/activities.csv', ['Date,Steps', '2024-01-16,4321']);
    expect(await discover()).toEqual([]);
  });

  it.each(['fitness', 'activity backup', 'whoop-old'])('ignores an unparsed %s folder when a root export exists', async name => {
    fs.mkdirSync(path.join(dir, 'data', name), { recursive: true });
    fs.mkdirSync(path.join(dir, 'withings data'));
    write('data/' + name + '/notes.csv', ['Date,Notes']);
    write('withings data/activities.csv', ['Date,Steps', '2024-01-16,4321']);
    expect(await discover()).toEqual([path.join(dir, 'withings data')]);
  });

  it.each(['physiological_cycles.csv', 'sleeps.csv', 'Workouts.CSV', 'journal.csv'])(
    'keeps a legacy Whoop export containing %s ahead of a standalone root file', async file => {
      fs.mkdirSync(path.join(dir, 'data/fitness'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'withings data'));
      write('data/fitness/' + file, ['Cycle start time', '2024-01-16 10:00:00']);
      write('withings data/activities.csv', ['Date,Steps', '2024-01-16,4321']);
      expect(await discover()).toEqual([path.join(dir, 'data/fitness')]);
    },
  );

  const direct = 'data/Activity/Whoop';
  const whoop = direct + '/export';
  it.each(['physiological_cycles.csv', 'sleeps.csv', 'workouts.csv', 'Journal.CSV'])(
    'keeps %s in the device setup folder ahead of standalone Withings data', async file => {
      fs.mkdirSync(path.join(dir, direct), { recursive: true });
      write(direct + '/' + file, ['Cycle start time,Workout start time,Sleep onset',
        '2024-01-16 12:00:00,2024-01-16 12:00:00,2024-01-16 12:00:00']);
      fs.mkdirSync(path.join(dir, base), { recursive: true });
      write(base + '/activities.csv', ['Date,Steps', '2024-01-16,4321']);
      expect(await discover()).toEqual([path.join(dir, direct)]);
    },
  );

  it.each([
    ['workouts.csv', 'sleeps.csv', whoop],
    ['sleeps.csv', 'workouts.csv', direct],
    ['sleeps.csv', 'physiological_cycles.csv', whoop],
  ])('chooses a single WHOOP source for direct %s and nested %s', async (loose, nested, expected) => {
    fs.mkdirSync(path.join(dir, whoop), { recursive: true });
    write(direct + '/' + loose, ['Sleep onset,Workout start time']);
    write(whoop + '/' + nested, ['Cycle start time,Workout start time,Sleep onset']);
    expect(await discover()).toEqual([path.join(dir, expected)]);
  });

  it.each(['physiological_notes.csv', 'sleeps.csv/'])(
    'ignores an unsupported Whoop entry %s when choosing an organized tracker', async file => {
      fs.mkdirSync(path.join(dir, whoop), { recursive: true });
      if (file.endsWith('/')) fs.mkdirSync(path.join(dir, whoop, file));
      else write(whoop + '/' + file, ['date,notes']);
      fs.mkdirSync(path.join(dir, base), { recursive: true });
      write(base + '/activities.csv', ['Date,Steps', '2024-01-16,4321']);
      expect(await discover()).toEqual([path.join(dir, base)]);
    },
  );

  it.each(['workouts.csv', 'Journal.CSV'])('keeps organized %s ahead of a standalone root file', async file => {
    fs.mkdirSync(path.join(dir, whoop), { recursive: true });
    write(whoop + '/' + file, ['Cycle start time,Workout start time', '2024-01-16 12:00:00,2024-01-16 12:00:00']);
    fs.mkdirSync(path.join(dir, 'withings data'));
    write('withings data/activities.csv', ['Date,Steps', '2024-01-16,4321']);
    expect(await discover()).toEqual([path.join(dir, whoop)]);
  });

  it('prefers a cycle export over a workout-only folder and standalone Withings data', async () => {
    const cycles = 'data/Activity/Whoop/full';
    fs.mkdirSync(path.join(dir, whoop), { recursive: true });
    fs.mkdirSync(path.join(dir, cycles));
    write(whoop + '/workouts.csv', ['Workout start time', '2024-01-16 12:00:00']);
    write(cycles + '/physiological_cycles.csv', ['Cycle start time', '2024-01-16 12:00:00']);
    fs.mkdirSync(path.join(dir, base), { recursive: true });
    write(base + '/activities.csv', ['Date,Steps', '2024-01-16,4321']);
    expect(await discover()).toEqual([path.join(dir, cycles)]);
  });

  it('does not let a workout-only folder replace a full tracker', async () => {
    fs.mkdirSync(path.join(dir, whoop), { recursive: true });
    write(whoop + '/workouts.csv', ['Workout start time', '2024-01-16 12:00:00']);
    fs.mkdirSync(path.join(dir, base), { recursive: true });
    write(base + '/aggregates_steps.csv', ['date,value', '2024-01-16,4321']);
    expect(await discover()).toEqual([path.join(dir, base)]);
  });

  it('keeps standard root exports ahead of standalone files', async () => {
    fs.mkdirSync(path.join(dir, base), { recursive: true });
    fs.mkdirSync(path.join(dir, 'withings data'));
    write(base + '/activities.csv', ['Date,Steps', '2024-01-16,4321']);
    write('withings data/weight.csv', ['Date,Weight (kg)', '2024-01-16,70']);
    expect(await discover()).toEqual([path.join(dir, 'withings data')]);
  });

  it('keeps a standard root export alongside a full tracker', async () => {
    fs.mkdirSync(path.join(dir, base), { recursive: true });
    fs.mkdirSync(path.join(dir, 'withings data'));
    write(base + '/aggregates_steps.csv', ['date,value', '2024-01-16,4321']);
    write('withings data/weight.csv', ['Date,Weight (kg)', '2024-01-16,70']);
    expect(await discover()).toEqual([path.join(dir, base), path.join(dir, 'withings data')]);
  });

  it('keeps an existing nested export ahead of a loose calorie file', async () => {
    fs.mkdirSync(path.join(dir, base, 'export'), { recursive: true });
    write(base + '/aggregates_calories_earned.csv', ['date,value', '2024-01-16,500']);
    write(base + '/export/aggregates_steps.csv', ['date,value', '2024-01-16,4321']);
    expect(await discover()).toEqual([path.join(dir, base, 'export')]);
  });

  it('does not let a calorie-only folder mask another active tracker', async () => {
    const google = 'data/Activity/Google Fit';
    fs.mkdirSync(path.join(dir, base), { recursive: true });
    fs.mkdirSync(path.join(dir, google), { recursive: true });
    write(base + '/aggregates_calories_passive.csv', ['date,value', '2024-01-16,500']);
    write(google + '/Daily activity metrics.csv', ['Date,Step count', '2024-01-16,4321']);
    expect(await discover()).toEqual([path.join(dir, google)]);
  });
});
