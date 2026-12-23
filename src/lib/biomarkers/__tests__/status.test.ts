import { describe, expect, it } from 'vitest';
import { getBiomarkerStatus } from '../calculations';
import { BIOMARKER_REFERENCES, type BiomarkerReference } from '../reference';

function isReference(value: unknown): value is BiomarkerReference {
  return typeof value === 'object' && value !== null && 'id' in value;
}

function rangeContains(
  outer: { min?: number; max?: number },
  inner: { min?: number; max?: number }
): boolean {
  if (inner.min !== undefined && outer.min !== undefined && inner.min < outer.min) return false;
  if (inner.max !== undefined && outer.max !== undefined && inner.max > outer.max) return false;
  if (inner.min === undefined && outer.min !== undefined) return false;
  if (inner.max === undefined && outer.max !== undefined) return false;
  return true;
}

describe('longevity getBiomarkerStatus', () => {
  it('keeps every optimal range inside the matching lab range', () => {
    for (const [key, ref] of Object.entries(BIOMARKER_REFERENCES)) {
      if (!isReference(ref) || !ref.optimalRange || !ref.standardRange) continue;
      expect(rangeContains(ref.standardRange, ref.optimalRange), key).toBe(true);
    }
  });

  it('does not classify below-range CBC or liver markers as optimal', () => {
    expect(getBiomarkerStatus('alkalinePhosphatase', 44)).toBe('out_of_range');
    expect(getBiomarkerStatus('alkalinePhosphatase', 45)).toBe('optimal');
    expect(getBiomarkerStatus('rbc', 4.5)).toBe('out_of_range');
    expect(getBiomarkerStatus('rbc', 4.6)).toBe('optimal');
    expect(getBiomarkerStatus('hematocrit', 39)).toBe('out_of_range');
    expect(getBiomarkerStatus('hematocrit', 40)).toBe('optimal');
    expect(getBiomarkerStatus('ast', 5)).toBe('out_of_range');
    expect(getBiomarkerStatus('ast', 10)).toBe('optimal');
    expect(getBiomarkerStatus('homocysteine', 2)).toBe('out_of_range');
    expect(getBiomarkerStatus('homocysteine', 6)).toBe('optimal');
  });

  it('does not classify above-range vitamin or hormone readings as optimal', () => {
    expect(getBiomarkerStatus('folate', 25)).toBe('out_of_range');
    expect(getBiomarkerStatus('folate', 12)).toBe('optimal');
    expect(getBiomarkerStatus('vitaminB12', 1500)).toBe('out_of_range');
    expect(getBiomarkerStatus('vitaminB12', 500)).toBe('optimal');
    expect(getBiomarkerStatus('freeT4Index', 4.0)).toBe('out_of_range');
    expect(getBiomarkerStatus('freeT4Index', 3.8)).toBe('optimal');
    expect(getBiomarkerStatus('dheas', 450)).toBe('out_of_range');
    expect(getBiomarkerStatus('dheas', 449)).toBe('optimal');
  });

  it('keeps cardioprotective omega-3 and omega-6 ratios optimal', () => {
    expect(getBiomarkerStatus('omega3Index', 8)).toBe('optimal');
    expect(getBiomarkerStatus('omega3Index', 6)).toBe('borderline');
    expect(getBiomarkerStatus('omega3Index', 3.5)).toBe('out_of_range');
    expect(getBiomarkerStatus('omega6Omega3Ratio', 3)).toBe('optimal');
    expect(getBiomarkerStatus('omega6Omega3Ratio', 10)).toBe('borderline');
    expect(getBiomarkerStatus('omega6Omega3Ratio', 21)).toBe('out_of_range');
  });

  it('does not treat a non-finite reading as in range', () => {
    expect(getBiomarkerStatus('wbc', Number.NaN)).toBe('out_of_range');
    expect(getBiomarkerStatus('wbc', Number.POSITIVE_INFINITY)).toBe('out_of_range');
    expect(getBiomarkerStatus('alkalinePhosphatase', Number.NaN)).not.toBe('optimal');
    expect(getBiomarkerStatus('ast', Number.NEGATIVE_INFINITY)).toBe('out_of_range');
  });

  it('never classifies a reading outside the lab range as optimal', () => {
    for (const [id, ref] of Object.entries(BIOMARKER_REFERENCES)) {
      if (!isReference(ref) || !ref.standardRange) continue;

      if (ref.standardRange.min !== undefined) {
        expect(getBiomarkerStatus(id, ref.standardRange.min - 0.1), `${id} below min`).not.toBe(
          'optimal'
        );
      }
      if (ref.standardRange.max !== undefined) {
        expect(getBiomarkerStatus(id, ref.standardRange.max + 0.1), `${id} above max`).not.toBe(
          'optimal'
        );
      }
    }
  });

  it('keeps unknown markers and in-range non-optimal values classified', () => {
    expect(getBiomarkerStatus('notAMarker', 12)).toBe('normal');
    expect(getBiomarkerStatus('ast', 21)).toBe('borderline');
    expect(getBiomarkerStatus('ast', 20)).toBe('optimal');
    expect(getBiomarkerStatus('hba1c', 5.7)).toBe('out_of_range');
  });
});
