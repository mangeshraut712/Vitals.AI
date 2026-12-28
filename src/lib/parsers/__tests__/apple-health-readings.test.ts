import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { convertAppleHealthToActivity, parseAppleHealthExport } from '../apple-health';

function parse(records: string[]) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'apple-readings-'));
  onTestFinished(() => rmSync(dir, { force: true, recursive: true }));
  writeFileSync(path.join(dir, 'export.xml'), '<HealthData>' + records.join('') + '</HealthData>');
  return parseAppleHealthExport(dir);
}

function steps(value: string, start = '2024-02-29 23:30:00 -0800') {
  return `<Record type="HKQuantityTypeIdentifierStepCount" startDate="${start}" value="${value}" />`;
}

it.each(['2024-02-30', '2024-02-29oops', '2024-02-29 25:00:00 +0530', '2024-02-29T12:00+25:00'])(
  'rejects an invalid timestamp %s and preserves the device day',
  timestamp => {
    const data = parse([steps('100'), steps('250', timestamp)]);
    expect(data.dateRange).toEqual({ start: '2024-02-29', end: '2024-02-29' });
    expect(convertAppleHealthToActivity(data)).toMatchObject([{ date: '2024-02-29', steps: 100 }]);
  },
);

it.each(['250steps', 'Infinity', '1e999', '1.2.3'])('ignores a malformed quantity %s', value => {
  const data = parse([steps('100.5'), steps(value), steps('2.5e1', '2024-02-29T10:00:00Z')]);
  expect(convertAppleHealthToActivity(data)[0].steps).toBe(126);
});

it('keeps later readings and workouts after a valueless XML attribute', () => {
  const date = '2024-02-29T12:00:00Z';
  const data = parse([
    steps('100'),
    `<Record type="HKQuantityTypeIdentifierStepCount" startDate="${date}" value />`,
    `<Record type startDate="${date}" value="30" />`,
    steps('50'),
    `<Workout workoutActivityType startDate="${date}" duration="20" />`,
    `<Workout workoutActivityType="HKWorkoutActivityTypeRunning" startDate="${date}" duration="15" totalEnergyBurned />`,
  ]);
  expect(convertAppleHealthToActivity(data)[0].steps).toBe(150);
  expect(data.workouts).toMatchObject([{ activityType: 'Running', duration: 15, energyBurned: null }]);
  expect(data.dateRange.end).toBe('2024-02-29');
});
