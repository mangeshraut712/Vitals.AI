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

  it('scores an unflagged lab-normal HbA1c of 5.7 as out of range', () => {
    const result = calculateHealthScore(
      {
        hba1c: 5.7,
        all: [{ name: 'Hemoglobin A1c', value: 5.7, unit: '%', status: 'normal' }],
      },
      null,
      []
    );

    expect(result.breakdown.outOfRangeCount).toBe(1);
    expect(result.breakdown.normalCount).toBe(0);
    expect(result.breakdown.biomarkerScore).toBe(0);
  });

  it('scores an unflagged HbA1c of 5.7 as out of range and keeps 5.6 normal', () => {
    const cutoff = calculateHealthScore(
      {
        all: [{ name: 'HbA1c', value: 5.7, unit: '%' }],
      },
      null,
      []
    );
    const below = calculateHealthScore(
      {
        all: [{ name: 'A1C', value: 5.6, unit: '%', status: 'normal' }],
      },
      null,
      []
    );

    expect(cutoff.breakdown.outOfRangeCount).toBe(1);
    expect(cutoff.breakdown.normalCount).toBe(0);
    expect(below.breakdown.normalCount).toBe(1);
    expect(below.breakdown.outOfRangeCount).toBe(0);
  });

  it('does not apply the mg/dL glucose cutoff to other units, urine rows, or unrelated markers', () => {
    const mmol = calculateHealthScore(
      {
        all: [{ name: 'Glucose', value: 5.6, unit: 'mmol/L', status: 'normal' }],
      },
      null,
      []
    );
    const urine = calculateHealthScore(
      {
        all: [{ name: 'Glucose', value: 100, unit: 'mg/dL', status: 'normal', category: 'Urinalysis' }],
      },
      null,
      []
    );
    const crp = calculateHealthScore(
      {
        all: [{ name: 'C-Reactive Protein', value: 3.4, unit: 'mg/L', status: 'normal' }],
      },
      null,
      []
    );
    const fastingAlias = calculateHealthScore(
      {
        all: [{ name: 'Fasting Blood Sugar', value: 100, unit: 'mg/dL', status: 'normal' }],
      },
      null,
      []
    );
    const fastingBloodGlucose = calculateHealthScore(
      {
        all: [{ name: 'Fasting Blood Glucose', value: 100, unit: 'mg/dL', status: 'normal' }],
      },
      null,
      []
    );

    expect(mmol.breakdown.normalCount).toBe(1);
    expect(mmol.breakdown.outOfRangeCount).toBe(0);
    expect(urine.breakdown.normalCount).toBe(1);
    expect(urine.breakdown.outOfRangeCount).toBe(0);
    expect(crp.breakdown.normalCount).toBe(1);
    expect(crp.breakdown.outOfRangeCount).toBe(0);
    expect(fastingAlias.breakdown.outOfRangeCount).toBe(1);
    expect(fastingAlias.breakdown.normalCount).toBe(0);
    expect(fastingBloodGlucose.breakdown.outOfRangeCount).toBe(1);
    expect(fastingBloodGlucose.breakdown.normalCount).toBe(0);
  });

  it('does not apply the percent HbA1c cutoff to mmol/mol rows or unrelated markers', () => {
    const mmolMol = calculateHealthScore(
      {
        all: [{ name: 'Hemoglobin A1c', value: 39, unit: 'mmol/mol', status: 'normal' }],
      },
      null,
      []
    );
    const glycohemoglobin = calculateHealthScore(
      {
        all: [{ name: 'Glycohemoglobin', value: 5.7, unit: '%', status: 'normal' }],
      },
      null,
      []
    );

    expect(mmolMol.breakdown.normalCount).toBe(1);
    expect(mmolMol.breakdown.outOfRangeCount).toBe(0);
    expect(glycohemoglobin.breakdown.outOfRangeCount).toBe(1);
    expect(glycohemoglobin.breakdown.normalCount).toBe(0);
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
