import { describe, expect, it } from 'vitest';
import { BIOMARKER_REFERENCES, getBiomarkerStatus } from '../health';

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

describe('getBiomarkerStatus', () => {
  it('keeps every optimal range inside the matching lab range', () => {
    for (const [key, ref] of Object.entries(BIOMARKER_REFERENCES)) {
      if (!ref.optimal || !ref.normal) continue;
      expect(rangeContains(ref.normal, ref.optimal), key).toBe(true);
    }
  });

  it('does not classify a below-range WBC or alkaline phosphatase as optimal', () => {
    expect(getBiomarkerStatus('wbc', 4.2)).toBe('borderline');
    expect(getBiomarkerStatus('wbc', 4.5)).toBe('optimal');
    expect(getBiomarkerStatus('alkalinePhosphatase', 42)).toBe('borderline');
    expect(getBiomarkerStatus('alkalinePhosphatase', 44)).toBe('optimal');
  });

  it('does not treat a non-finite reading as in range', () => {
    expect(getBiomarkerStatus('wbc', Number.NaN)).toBe('out_of_range');
    expect(getBiomarkerStatus('wbc', Number.POSITIVE_INFINITY)).toBe('out_of_range');
    expect(getBiomarkerStatus('alkalinePhosphatase', Number.NaN)).not.toBe('optimal');
  });
  it('treats one-sided low HDL as borderline before it is out of range', () => {
    expect(getBiomarkerStatus('hdl', 80)).toBe('optimal');
    expect(getBiomarkerStatus('hdl', 38)).toBe('borderline');
    expect(getBiomarkerStatus('hdl', 20)).toBe('out_of_range');
  });

  it('keeps a 10% buffer above max-only ranges without inventing a floor of zero', () => {
    expect(getBiomarkerStatus('ldl', 60)).toBe('optimal');
    expect(getBiomarkerStatus('ldl', 105)).toBe('borderline');
    expect(getBiomarkerStatus('ldl', 130)).toBe('out_of_range');
  });

  it('treats HbA1c at the ADA prediabetes cutoff as out of range', () => {
    expect(getBiomarkerStatus('hba1c', 5.2)).toBe('optimal');
    expect(getBiomarkerStatus('hba1c', 5.6)).toBe('normal');
    expect(getBiomarkerStatus('hba1c', 5.7)).toBe('out_of_range');
    expect(getBiomarkerStatus('hba1c', 6.5)).toBe('out_of_range');
  });

  it('treats fasting glucose at the ADA prediabetes cutoff as out of range', () => {
    expect(getBiomarkerStatus('glucose', 85)).toBe('optimal');
    expect(getBiomarkerStatus('glucose', 99)).toBe('normal');
    expect(getBiomarkerStatus('glucose', 100)).toBe('out_of_range');
    expect(getBiomarkerStatus('glucose', 101)).toBe('out_of_range');
    expect(getBiomarkerStatus('glucose', 126)).toBe('out_of_range');
  });
});
