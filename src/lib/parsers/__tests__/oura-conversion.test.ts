import { describe, expect, it } from 'vitest';
import { convertOuraToActivity, type OuraData } from '../oura';

function makeOuraData(overrides: Partial<OuraData> = {}): OuraData {
  return {
    readiness: [],
    sleepScores: [],
    sleeps: [],
    activities: [],
    heartRates: [],
    dateRange: { start: null, end: null },
    ...overrides,
  };
}

describe('convertOuraToActivity', () => {
  it('keeps readiness, sleep score, and steps on a day without a sleep record', () => {
    const day = '2026-02-01';

    const [entry] = convertOuraToActivity(
      makeOuraData({
        readiness: [
          {
            day,
            score: 82,
            temperature_deviation: 0,
            temperature_trend_deviation: 0,
            contributors: {
              activity_balance: 0,
              body_temperature: 0,
              hrv_balance: 0,
              previous_day_activity: 0,
              previous_night: 0,
              recovery_index: 0,
              resting_heart_rate: 0,
              sleep_balance: 0,
            },
          },
        ],
        sleepScores: [
          {
            day,
            score: 76,
            timestamp: '',
            contributors: {
              deep_sleep: 0,
              efficiency: 0,
              latency: 0,
              rem_sleep: 0,
              restfulness: 0,
              timing: 0,
              total_sleep: 0,
            },
          },
        ],
        activities: [
          {
            day,
            score: 70,
            steps: 8123,
            active_calories: 400,
            total_calories: 2100,
            target_calories: 2000,
            meet_daily_targets: 60,
          },
        ],
      })
    );

    expect(entry).toBeDefined();
    expect(entry).toMatchObject({ date: day, recovery: 82, sleepScore: 76, steps: 8123 });
  });

  it('keeps steps recorded on a day that has no sleep data at all', () => {
    const [entry] = convertOuraToActivity(
      makeOuraData({
        activities: [
          {
            day: '2026-02-02',
            score: 0,
            steps: 5500,
            active_calories: 0,
            total_calories: 0,
            target_calories: 0,
            meet_daily_targets: 0,
          },
        ],
      })
    );

    expect(entry?.date).toBe('2026-02-02');
    expect(entry?.steps).toBe(5500);
  });
});
