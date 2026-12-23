import { describe, expect, it } from 'vitest';
import { normalizeBiomarkerName } from '../biomarker-cache';

describe('normalizeBiomarkerName', () => {
  it('maps mg/dL fasting glucose aliases onto glucose and leaves mmol/L aliases unmapped', () => {
    expect(normalizeBiomarkerName('Fasting Blood Glucose', 'mg/dL')).toBe('glucose');
    expect(normalizeBiomarkerName('Fasting Plasma Glucose', 'mmol/L')).toBe('fasting_plasma_glucose');
  });
});
