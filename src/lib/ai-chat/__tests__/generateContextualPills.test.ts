import { describe, expect, it } from 'vitest';
import { generateContextualPills } from '../generateContextualPills';

describe('generateContextualPills', () => {
  it('offers optimisation questions when nothing needs attention', () => {
    expect(generateContextualPills({ vitaminD: 60, ldl: 50, patientAge: 40, all: [] } as never).map((p) => p.id)).toEqual([
      'optimal-1',
      'optimal-2',
      'optimal-3',
    ]);
  });

  it('asks why a marker is high or low', () => {
    const pills = generateContextualPills({ ldl: 200, hdl: 20 } as never);
    expect(pills).toEqual([
      { id: 'marker-ldl', label: 'Why is my LDL high?' },
      { id: 'marker-hdl', label: 'Why is my HDL low?' },
    ]);
  });

  it('puts HbA1c first, then other priority markers such as vitamin D, and caps at three', () => {
    const pills = generateContextualPills({
      albumin: 1,
      creatinine: 9,
      vitaminD: 5,
      fastingInsulin: 60,
      hba1c: 9,
    } as never);

    expect(pills.map((p) => p.id)).toEqual(['marker-hba1c', 'marker-vitaminD', 'marker-fastingInsulin']);
    expect(pills[1].label).toBe('Why is my Vit D low?');
    expect(pills[2].label).toBe('Why is my Insulin high?');
  });

  it('ignores keys without a reference and non-numeric values', () => {
    expect(generateContextualPills({ unknownMarker: 999, ldl: 'n/a' } as never)[0].id).toBe('optimal-1');
  });

  it('asks how to improve a below-range WBC instead of treating it as optimal', () => {
    expect(generateContextualPills({ wbc: 4.2 } as never)).toEqual([
      { id: 'marker-wbc', label: 'How to improve WBC?' },
    ]);
  });

  it('asks about fasting glucose at the prediabetes cutoff', () => {
    expect(generateContextualPills({ glucose: 100 } as never)).toEqual([
      { id: 'marker-glucose', label: 'Why is my Glucose high?' },
    ]);
  });
});
