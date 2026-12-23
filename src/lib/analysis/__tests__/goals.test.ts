import { describe, expect, it } from 'vitest';
import { generateGoals } from '../goals';

describe('generateGoals', () => {
  it('returns no goals for optimal or normal markers', () => {
    expect(generateGoals({ ldl: 60, hdl: 70, vitaminD: 55 } as never, null)).toEqual([]);
    expect(generateGoals({ ldl: 85 } as never, null)).toEqual([]);
    expect(generateGoals({ glucose: 99 } as never, null)).toEqual([]);
  });

  it('creates a glucose goal at the ADA prediabetes cutoff', () => {
    const goals = generateGoals({ glucose: 100 } as never, null);

    expect(goals).toHaveLength(1);
    expect(goals[0]).toMatchObject({
      id: 'goal-glucose',
      biomarkerKey: 'glucose',
      currentValue: 100,
      priority: 'high',
      targetValue: '70-85 mg/dL',
    });
  });

  it('builds a goal per out-of-range marker with a directional target', () => {
    const goals = generateGoals({ ldl: 200, hdl: 20, vitaminD: 5 } as never, null);
    const byKey = Object.fromEntries(goals.map((g) => [g.biomarkerKey, g]));

    expect(byKey.ldl).toMatchObject({ id: 'goal-ldl', priority: 'high', currentValue: 200, targetValue: '<70 mg/dL' });
    expect(byKey.hdl).toMatchObject({ priority: 'high', targetValue: '>60 mg/dL' });
    expect(byKey.vitaminD).toMatchObject({ priority: 'medium', targetValue: '50-70 ng/mL' });
    expect(goals.map((g) => g.priority)).toEqual(['high', 'high', 'medium']);
  });

  it('adds biological age and body fat goals by their thresholds', () => {
    const goals = generateGoals({} as never, { phenoAge: 46, delta: 6 }, { bodyFatPercent: 27 });
    expect(goals.map((g) => [g.id, g.priority])).toEqual([
      ['goal-bioage', 'high'],
      ['goal-bodyfat', 'medium'],
    ]);
    expect(goals[0].description).toContain('6.0 years older');

    expect(generateGoals({} as never, { phenoAge: 41, delta: 2 }, { bodyFatPercent: 25 })).toEqual([]);
    expect(generateGoals({} as never, { phenoAge: 44, delta: 4 }, { bodyFatPercent: 31 }).map((g) => [g.id, g.priority])).toEqual([
      ['goal-bodyfat', 'high'],
      ['goal-bioage', 'medium'],
    ]);
  });

  it('caps the list at seven goals', () => {
    const goals = generateGoals(
      { ldl: 300, glucose: 300, crp: 30, hdl: 10, triglycerides: 900, vitaminD: 3, hba1c: 12 } as never,
      { phenoAge: 60, delta: 10 },
      { bodyFatPercent: 40 }
    );
    expect(goals).toHaveLength(7);
    expect(goals.every((g) => g.priority === 'high')).toBe(true);
  });
});
