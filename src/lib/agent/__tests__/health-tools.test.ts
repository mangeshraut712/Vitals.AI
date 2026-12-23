import { describe, expect, it } from 'vitest';
import { getHealthScorecard, getRecoverySnapshot, lookupBiomarker } from '../health-tools';
import type { HealthSnapshot } from '../health-snapshot';

describe('lookupBiomarker', () => {
  it('flags HbA1c at the prediabetes cutoff in the summary', () => {
    const snapshot: HealthSnapshot = {
      biomarkers: { hba1c: 5.7, glucose: 90 },
      bodyComp: {},
      activity: [],
      phenoAge: null,
      chronologicalAge: null,
      activitySource: 'unknown',
    };

    const result = lookupBiomarker(snapshot, { query: 'summary' });

    expect(result.empty).toBe(false);
    expect(result.data).toMatchObject({
      matches: [expect.objectContaining({ key: 'hba1c', value: 5.7, status: 'out_of_range' })],
    });
  });

  it('flags fasting glucose at the prediabetes cutoff in the summary', () => {
    const snapshot: HealthSnapshot = {
      biomarkers: { glucose: 100, hba1c: 5.2 },
      bodyComp: {},
      activity: [],
      phenoAge: null,
      chronologicalAge: null,
      activitySource: 'unknown',
    };

    const result = lookupBiomarker(snapshot, { query: 'summary' });

    expect(result.empty).toBe(false);
    expect(result.data).toMatchObject({
      matches: [expect.objectContaining({ key: 'glucose', value: 100, status: 'out_of_range' })],
    });
  });

  it('flags a below-range WBC instead of calling it optimal', () => {
    const snapshot: HealthSnapshot = {
      biomarkers: { wbc: 4.2, glucose: 80 },
      bodyComp: {},
      activity: [],
      phenoAge: null,
      chronologicalAge: null,
      activitySource: 'unknown',
    };

    const result = lookupBiomarker(snapshot, { query: 'summary' });

    expect(result.empty).toBe(false);
    expect(result.data).toMatchObject({
      matches: [expect.objectContaining({ key: 'wbc', value: 4.2, status: 'borderline' })],
    });
  });
});

describe('getHealthScorecard', () => {
  it('counts lab-normal HbA1c at the prediabetes cutoff as out of range', () => {
    const snapshot: HealthSnapshot = {
      biomarkers: {
        hba1c: 5.7,
        all: [{ name: 'Hemoglobin A1c', value: 5.7, unit: '%', status: 'normal' }],
      },
      bodyComp: {},
      activity: [],
      phenoAge: null,
      chronologicalAge: null,
      activitySource: 'unknown',
    };

    const result = getHealthScorecard(snapshot);

    expect(result.empty).toBe(false);
    expect(result.data).toMatchObject({
      breakdown: expect.objectContaining({
        outOfRangeCount: 1,
        normalCount: 0,
        biomarkerScore: 0,
      }),
    });
    expect(result.summary).toContain('1 out-of-range markers');
  });

  it('does not invent a composite score from body-composition-only data', () => {
    const snapshot: HealthSnapshot = {
      biomarkers: {},
      bodyComp: { bodyFatPercent: 20 },
      activity: [],
      phenoAge: null,
      chronologicalAge: null,
      activitySource: 'unknown',
    };

    const result = getHealthScorecard(snapshot);

    expect(result.empty).toBe(true);
    expect(result.metrics).toEqual([]);
    expect(result.summary).toContain('needs lab or wearable data');
  });
});

describe('getRecoverySnapshot', () => {
  it('ignores zero placeholders and keeps measured sleep and HRV', () => {
    const snapshot: HealthSnapshot = {
      biomarkers: {},
      bodyComp: {},
      activity: [
        { date: '2026-01-01', hrv: 0, rhr: 0, sleepHours: 8 },
        { date: '2026-01-02', hrv: 60, rhr: 0, sleepHours: 0 },
      ],
      phenoAge: null,
      chronologicalAge: null,
      activitySource: 'whoop',
    };

    const result = getRecoverySnapshot(snapshot);

    expect(result.empty).toBe(false);
    expect(result.metrics.map((metric) => metric.label)).toEqual(['HRV', 'Sleep']);
    expect(result.data).toMatchObject({ averages: { hrv: 60, sleep: 8, rhr: null } });
  });

  it('keeps an explicit zero step count and a recorded 0% recovery in the average', () => {
    const snapshot: HealthSnapshot = {
      biomarkers: {},
      bodyComp: {},
      activity: [
        { date: '2026-01-01', hrv: 0, rhr: 0, sleepHours: 0, steps: 0, recovery: 0 },
        { date: '2026-01-02', hrv: 0, rhr: 0, sleepHours: 0, steps: 8000, recovery: 80 },
      ],
      phenoAge: null,
      chronologicalAge: null,
      activitySource: 'google_fit',
    };

    const result = getRecoverySnapshot(snapshot);

    expect(result.empty).toBe(false);
    expect(result.data).toMatchObject({ averages: { steps: 4000, recovery: 40, hrv: null } });
  });

  it('averages the requested calendar window instead of the last N rows', () => {
    const snapshot: HealthSnapshot = {
      biomarkers: {},
      bodyComp: {},
      activity: [
        { date: '2026-01-21', hrv: 62, rhr: 54, sleepHours: 8, recovery: 82, steps: 9100 },
        { date: '2026-01-01', hrv: 20, rhr: 80, sleepHours: 4, recovery: 20, steps: 1000 },
        { date: '2026-01-20', hrv: 60, rhr: 55, sleepHours: 8, recovery: 80, steps: 9000 },
      ],
      phenoAge: null,
      chronologicalAge: null,
      activitySource: 'whoop',
    };

    const result = getRecoverySnapshot(snapshot, { days: 7 });

    expect(result.empty).toBe(false);
    expect(result.summary).toBe('7-day recovery from whoop.');
    expect(result.data).toMatchObject({
      days: 7,
      samples: 2,
      averages: { hrv: 61, rhr: 54.5, sleep: 8, recovery: 81, steps: 9050 },
    });
  });
});
