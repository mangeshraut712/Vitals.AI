import { describe, expect, it } from 'vitest';
import type { ActivityData } from '@/lib/store/health-data';
import { calculateWeeklySummary, getSleepConsistencyDetails } from '../calculateWeeklySummary';

function day(n: number, overrides: Partial<ActivityData> = {}): ActivityData {
  return { date: '2024-01-' + String(n).padStart(2, '0'), hrv: 0, rhr: 0, sleepHours: 0, ...overrides };
}

describe('calculateWeeklySummary', () => {
  it('returns null without data', () => {
    expect(calculateWeeklySummary([])).toBeNull();
  });

  it('averages only the last seven days and ignores zero or missing values', () => {
    const data = [
      day(1, { hrv: 200, steps: 99999, sleepHours: 12 }),
      day(2, { hrv: 40, strain: 10, recovery: 70, steps: 8000, sleepHours: 7 }),
      day(3, { hrv: 50, strain: 14, sleepScore: 80, steps: 0, sleepHours: 8 }),
      day(4, { hrv: 0, strain: 0, recovery: 0, sleepHours: 0 }),
      day(5, { hrv: 45 }),
      day(6),
      day(7),
      day(8, { steps: 9001 }),
    ];

    expect(calculateWeeklySummary(data)).toEqual({
      hrv: 45,
      strain: 12,
      recovery: 75,
      steps: 8501,
      sleepHours: 7.5,
      sleepConsistency: 100,
    });
  });

  it("prefers the device's own sleep consistency score", () => {
    const summary = calculateWeeklySummary([
      day(1, { sleepHours: 5, sleepConsistency: 60 }),
      day(2, { sleepHours: 9, sleepConsistency: 81 }),
    ]);
    expect(summary?.sleepConsistency).toBe(71);
  });

  it('derives consistency from nights within 30 minutes of the average', () => {
    const summary = calculateWeeklySummary([
      day(1, { sleepHours: 7 }),
      day(2, { sleepHours: 7.4 }),
      day(3, { sleepHours: 7.2 }),
      day(4, { sleepHours: 5 }),
    ]);
    // Average is 6.65h: only the 7.0h night is within 0.5h of it.
    expect(summary?.sleepConsistency).toBe(25);
    expect(summary?.sleepHours).toBe(6.7);
  });

  it('leaves every metric null when no day has data', () => {
    expect(calculateWeeklySummary([day(1, { sleepHours: 6 })])).toEqual({
      hrv: null,
      strain: null,
      recovery: null,
      steps: null,
      sleepHours: 6,
      sleepConsistency: null,
    });
  });
});

describe('getSleepConsistencyDetails', () => {
  it('needs at least two nights', () => {
    expect(getSleepConsistencyDetails([day(1, { sleepHours: 7 })])).toEqual({
      consistency: null,
      avgSleepHours: null,
      variance: null,
    });
  });

  it('reports consistency, average and the variance of nightly sleep', () => {
    expect(getSleepConsistencyDetails([day(1, { sleepHours: 6 }), day(2, { sleepHours: 8 }), day(3, { sleepHours: 7 })])).toEqual({
      consistency: 33,
      avgSleepHours: 7,
      variance: 0.67,
    });
  });
});
