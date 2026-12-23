import { describe, expect, it } from 'vitest';
import { calculateHealthScore } from '../health-score';

describe('calculateHealthScore', () => {
  it('scores lab-normal rows as normal instead of optimal', () => {
    const result = calculateHealthScore(
      {
        all: [
          { name: 'Glucose', value: 90, unit: 'mg/dL', status: 'normal' },
          { name: 'LDL', value: 160, unit: 'mg/dL', status: 'high' },
        ],
      },
      null,
      []
    );

    expect(result.breakdown.optimalCount).toBe(0);
    expect(result.breakdown.normalCount).toBe(1);
    expect(result.breakdown.outOfRangeCount).toBe(1);
    expect(result.breakdown.biomarkerScore).toBe(30);
    expect(result.score).toBe(40);
  });

  it('scores HbA1c at the prediabetes cutoff as out of range', () => {
    const result = calculateHealthScore({ hba1c: 5.7 }, null, []);

    expect(result.breakdown.outOfRangeCount).toBe(1);
    expect(result.breakdown.normalCount).toBe(0);
    expect(result.breakdown.biomarkerScore).toBe(0);
  });

  it('scores fasting glucose at the prediabetes cutoff as out of range', () => {
    const result = calculateHealthScore({ glucose: 100 }, null, []);

    expect(result.breakdown.outOfRangeCount).toBe(1);
    expect(result.breakdown.normalCount).toBe(0);
    expect(result.breakdown.biomarkerScore).toBe(0);
  });

  it('scores an unflagged lab-normal glucose of 100 as out of range', () => {
    const result = calculateHealthScore(
      {
        glucose: 100,
        all: [{ name: 'Glucose', value: 100, unit: 'mg/dL', status: 'normal' }],
      },
      null,
      []
    );

    expect(result.breakdown.outOfRangeCount).toBe(1);
    expect(result.breakdown.normalCount).toBe(0);
    expect(result.breakdown.biomarkerScore).toBe(0);
  });

  it('does not score a below-range WBC as optimal', () => {
    const result = calculateHealthScore({ wbc: 4.2 }, null, []);

    expect(result.breakdown.optimalCount).toBe(0);
    expect(result.breakdown.normalCount).toBe(1);
    expect(result.breakdown.biomarkerScore).toBe(60);
  });

  it('ignores a non-finite WBC instead of awarding optimal points', () => {
    const result = calculateHealthScore({ wbc: Number.NaN, glucose: 80 }, null, []);

    expect(result.breakdown.totalBiomarkers).toBe(1);
    expect(result.breakdown.optimalCount).toBe(1);
    expect(result.breakdown.biomarkerScore).toBe(100);
  });

  it('does not treat missing wearable zeros as measured HRV or resting heart rate', () => {
    const result = calculateHealthScore(
      {},
      null,
      [
        { date: '2026-01-01', hrv: 0, rhr: 0, sleepHours: 8 },
        { date: '2026-01-02', hrv: 65, rhr: 0, sleepHours: 0 },
      ]
    );

    expect(result.breakdown.activityScore).toBe(100);
  });
});
