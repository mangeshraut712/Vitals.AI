import { describe, expect, it } from 'vitest';
import { calculatePhenoAge } from '@/lib/calculations/phenoage';
import { mapAiBiomarkers } from '../ai-extractor';

describe('mapAiBiomarkers', () => {
  it('keeps absolute lymphocyte and monocyte counts that are not percents', () => {
    const extracted = mapAiBiomarkers([
      { name: 'Lymphocytes', value: 1800, unit: 'cells/uL' },
      { name: 'Monocytes', value: 0.42, unit: 'x10^3/uL' },
      { name: 'Glucose', value: 90, unit: 'mg/dL' },
    ]);

    expect(extracted.lymphocytes).toBe(1800);
    expect(extracted.lymphocytePercent).toBeUndefined();
    expect(extracted.monocytes).toBe(420);
    expect(extracted.all?.find((marker) => marker.name === 'Monocytes')).toMatchObject({
      value: 420,
      unit: 'cells/uL',
    });
    expect(extracted.monocytePercent).toBeUndefined();
    expect(extracted.glucose).toBe(90);
  });

  it('maps common fasting blood glucose labels onto the glucose key', () => {
    expect(mapAiBiomarkers([{ name: 'Fasting Blood Glucose', value: 100, unit: 'mg/dL' }]).glucose).toBe(100);
    expect(mapAiBiomarkers([{ name: 'Fasting Plasma Glucose', value: 100, unit: 'mg/dL' }]).glucose).toBe(100);
    expect(mapAiBiomarkers([{ name: 'Fasting Blood Sugar', value: 100, unit: 'mg/dL' }]).glucose).toBe(100);
  });

  it('does not map mmol/L fasting plasma glucose onto the mg/dL glucose key', () => {
    const extracted = mapAiBiomarkers([
      { name: 'Fasting Plasma Glucose', value: 5.6, unit: 'mmol/L' },
    ]);

    expect(extracted.glucose).toBeUndefined();
    expect(extracted.all?.[0]).toMatchObject({ name: 'Fasting Plasma Glucose', value: 5.6, unit: 'mmol/L' });
  });

  it('does not map mmol/L fasting glucose aliases onto the mg/dL glucose key', () => {
    expect(mapAiBiomarkers([{ name: 'Fasting Glucose', value: 5.6, unit: 'mmol/L' }]).glucose).toBeUndefined();
    expect(mapAiBiomarkers([{ name: 'Glucose, fasting', value: 5.6, unit: 'mmol/L' }]).glucose).toBeUndefined();
    expect(mapAiBiomarkers([{ name: 'Glucose, serum', value: 5.6, unit: 'mmol/L' }]).glucose).toBeUndefined();
    expect(mapAiBiomarkers([{ name: 'Fasting Glucose', value: 100, unit: 'mg/dL' }]).glucose).toBe(100);
  });

  it('stores percent differentials on the percent keys, including bare neutrophil names', () => {
    const extracted = mapAiBiomarkers([
      { name: 'Lymphocytes', value: 32, unit: '%' },
      { name: 'Neutrophils', value: 55, unit: '%' },
      { name: 'Absolute Lymphocytes', value: 1.8, unit: 'x10^3/uL' },
    ]);

    expect(extracted.lymphocytePercent).toBe(32);
    expect(extracted.neutrophilPercent).toBe(55);
    expect(extracted.neutrophils).toBeUndefined();
    expect(extracted.lymphocytes).toBe(1800);

    const panel = {
      albumin: 4.5,
      creatinine: 0.9,
      glucose: 85,
      crp: 0.5,
      mcv: 88,
      rdw: 12.5,
      alkalinePhosphatase: 50,
      wbc: 5.5,
    };
    expect(calculatePhenoAge({ ...panel, lymphocytes: extracted.lymphocytes }, 35)).toEqual(
      calculatePhenoAge({ ...panel, lymphocytes: 1800 }, 35)
    );
  });

  it('scales K/μL when the micro sign is Greek mu', () => {
    const extracted = mapAiBiomarkers([{ name: 'Lymphocytes', value: 1.8, unit: 'K/μL' }]);

    expect(extracted.lymphocytes).toBe(1800);
    expect(extracted.all?.[0]).toMatchObject({ value: 1800, unit: 'cells/uL' });
  });
});

it('normalizes recognized units even when scaling a zero leaves its value unchanged', () => {
  const data = mapAiBiomarkers([
    { name: 'Lymphocytes', value: 0, unit: 'K/μL' },
    { name: 'Monocytes', value: 0, unit: '%' },
  ]);
  expect(data.all?.[0]).toMatchObject({ value: 0, unit: 'cells/uL' });
  expect(data.all?.[1]).toMatchObject({ value: 0, unit: '%' });
});
