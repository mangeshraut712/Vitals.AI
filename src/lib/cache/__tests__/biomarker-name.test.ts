import { describe, expect, it } from 'vitest';
import { canonicalizeCachedBiomarkers, normalizeBiomarkerName } from '../biomarker-cache';

describe('normalizeBiomarkerName', () => {
  it('maps mg/dL fasting glucose aliases onto glucose and leaves mmol/L aliases unmapped', () => {
    expect(normalizeBiomarkerName('Fasting Blood Glucose', 'mg/dL')).toBe('glucose');
    expect(normalizeBiomarkerName('Fasting Plasma Glucose', 'mmol/L')).toBe('fasting_plasma_glucose');
    expect(normalizeBiomarkerName('Fasting Glucose', 'mmol/L')).toBe('fasting_glucose');
    expect(normalizeBiomarkerName('Glucose, fasting', 'mmol/L')).toBe('glucose__fasting');
    expect(normalizeBiomarkerName('Glucose, serum', 'mmol/L')).toBe('glucose__serum');
    expect(normalizeBiomarkerName('Fasting Glucose', 'mg/dL')).toBe('glucose');
  });

  it('remaps a cached fasting glucose alias and recomputes glucose-derived markers', () => {
    const canonical = canonicalizeCachedBiomarkers([
      {
        id: 'fasting_blood_glucose',
        name: 'Fasting Blood Glucose',
        value: 100,
        unit: 'mg/dL',
        source: 'measured',
      },
      {
        id: 'fastingInsulin',
        name: 'Fasting Insulin',
        value: 8,
        unit: 'uIU/mL',
        source: 'measured',
      },
    ]);

    expect(canonical.find((marker) => marker.id === 'glucose')).toMatchObject({ value: 100 });
    expect(canonical.find((marker) => marker.id === 'homaIr')?.value).toBeCloseTo((8 * 100) / 405, 2);
  });

  it('keeps an existing canonical glucose row when a remapped alias is also cached', () => {
    const aliasFirst = canonicalizeCachedBiomarkers([
      {
        id: 'fasting_blood_glucose',
        name: 'Fasting Blood Glucose',
        value: 100,
        unit: 'mg/dL',
        source: 'measured',
      },
      {
        id: 'glucose',
        name: 'Glucose',
        value: 90,
        unit: 'mg/dL',
        source: 'measured',
      },
    ]);
    const canonicalFirst = canonicalizeCachedBiomarkers([
      {
        id: 'glucose',
        name: 'Glucose',
        value: 90,
        unit: 'mg/dL',
        source: 'measured',
      },
      {
        id: 'fasting_blood_glucose',
        name: 'Fasting Blood Glucose',
        value: 100,
        unit: 'mg/dL',
        source: 'measured',
      },
    ]);

    expect(aliasFirst.filter((marker) => marker.id === 'glucose')).toEqual([
      expect.objectContaining({ value: 90, name: 'Glucose' }),
    ]);
    expect(canonicalFirst.filter((marker) => marker.id === 'glucose')).toEqual([
      expect.objectContaining({ value: 90, name: 'Glucose' }),
    ]);
  });

  it('prefers a fasting mg/dL glucose alias over a urine or mmol/L glucose row', () => {
    const urineFirst = canonicalizeCachedBiomarkers([
      {
        id: 'glucose',
        name: 'Glucose',
        value: 20,
        unit: 'mg/dL',
        category: 'Urinalysis',
        source: 'measured',
      },
      {
        id: 'fasting_blood_glucose',
        name: 'Fasting Blood Glucose',
        value: 100,
        unit: 'mg/dL',
        source: 'measured',
      },
    ]);
    const mmolFirst = canonicalizeCachedBiomarkers([
      {
        id: 'glucose',
        name: 'Glucose',
        value: 5.6,
        unit: 'mmol/L',
        source: 'measured',
      },
      {
        id: 'fasting_blood_glucose',
        name: 'Fasting Blood Glucose',
        value: 100,
        unit: 'mg/dL',
        source: 'measured',
      },
    ]);

    expect(urineFirst.find((marker) => marker.id === 'glucose')).toMatchObject({
      value: 100,
      name: 'Fasting Blood Glucose',
    });
    expect(urineFirst.find((marker) => marker.id === 'urine_glucose')).toMatchObject({
      value: 20,
      category: 'Urinalysis',
    });
    expect(mmolFirst.find((marker) => marker.id === 'glucose')).toMatchObject({
      value: 100,
      name: 'Fasting Blood Glucose',
    });
    expect(mmolFirst.find((marker) => marker.id === 'glucose_mmol_l')).toMatchObject({
      value: 5.6,
      unit: 'mmol/L',
    });
  });

  it('demotes a stale mmol/L fasting glucose row that was cached as glucose', () => {
    const canonical = canonicalizeCachedBiomarkers([
      {
        id: 'glucose',
        name: 'Fasting Glucose',
        value: 5.6,
        unit: 'mmol/L',
        source: 'measured',
      },
      {
        id: 'fastingInsulin',
        name: 'Fasting Insulin',
        value: 8,
        unit: 'uIU/mL',
        source: 'measured',
      },
    ]);

    expect(canonical.find((marker) => marker.id === 'glucose')).toBeUndefined();
    expect(canonical.find((marker) => marker.id === 'glucose_mmol_l')).toMatchObject({
      value: 5.6,
      unit: 'mmol/L',
    });
  });
});
