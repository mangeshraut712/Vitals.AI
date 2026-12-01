import { describe, expect, it } from 'vitest';
import { getRegionHealthData } from '../regions';

describe('getRegionHealthData', () => {
  it('classifies body fat above 30% as critical rather than warning', () => {
    const data = getRegionHealthData('torso-core', {}, { bodyFatPercent: 35 });
    const bodyFat = data.metrics.find((metric) => metric.name === 'Body Fat');

    expect(bodyFat?.status).toBe('critical');
  });

  it('classifies glucose above 126 mg/dL as critical rather than warning', () => {
    const data = getRegionHealthData('head', { glucose: 180 }, {});
    const glucose = data.metrics.find((metric) => metric.name === 'Glucose');

    expect(glucose?.status).toBe('critical');
  });
});
