import { describe, expect, it } from 'vitest';
import { getImprovements } from '../improvements';

describe('getImprovements', () => {
  it('lists only non-optimal markers, most severe first, with targets and advice', () => {
    const improvements = getImprovements(
      { hdl: 45, ldl: 200, vitaminD: 60, tsh: 2, patientAge: 40, all: [] } as never,
      { bodyFatPercent: 22, leanMass: 140 }
    );

    expect(improvements.map((i) => [i.biomarker, i.status])).toEqual([
      ['ldl', 'out_of_range'],
      ['hdl', 'normal'],
      ['bodyFatPercent', 'normal'],
    ]);
    expect(improvements[0]).toMatchObject({
      displayName: 'LDL',
      currentValue: 200,
      unit: 'mg/dL',
      targetValue: '<70 mg/dL',
    });
    expect(improvements[0].recommendation).toMatch(/saturated fat/);
    expect(improvements[1].targetValue).toBe('>60 mg/dL');
    expect(improvements[2]).toMatchObject({ displayName: 'Body Fat', targetValue: '10-18 %' });
  });

  it('formats targets for unitless markers without a trailing space', () => {
    const [tScore] = getImprovements({} as never, { boneDensityTScore: -2 } as never);
    expect(tScore).toMatchObject({ biomarker: 'boneDensityTScore', status: 'out_of_range', targetValue: '>0' });
  });

  it('returns nothing when every marker is optimal or missing', () => {
    expect(getImprovements({ vitaminD: 55, ldl: undefined } as never, { bodyFatPercent: 15 })).toEqual([]);
  });
});
