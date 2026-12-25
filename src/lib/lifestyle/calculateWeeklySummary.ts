import { selectActivityWindow } from '@/lib/activity/activity-window';
import { averageMeasured, averageRecorded } from '@/lib/activity/measured-values';
import type { ActivityData } from '@/lib/store/health-data';
import type { WeeklySummary } from '@/components/dashboard/WeeklyLifestyleCard';

const WEEKLY_WINDOW_DAYS = 7;

/**
 * Calculate weekly lifestyle summary from activity data
 *
 * Calculates:
 * - Sleep Consistency: % of nights within 30min of average bedtime
 * - HRV: 7-day average
 * - Strain: 7-day average
 * - Recovery: 7-day average of sleep score (Whoop uses sleep score as recovery proxy)
 *
 * The window is the last 7 calendar days ending on the latest dated row,
 * not merely the last 7 records in file order.
 *
 * HRV and sleep hours treat 0 as a missing placeholder. Steps, recovery,
 * strain, and device sleep consistency keep an explicit 0.
 *
 * @param activityData - Array of daily activity records
 * @returns WeeklySummary object or null if no data
 */
export function calculateWeeklySummary(
  activityData: ActivityData[]
): WeeklySummary | null {
  if (!activityData || activityData.length === 0) {
    return null;
  }

  const recentData = selectActivityWindow(activityData, WEEKLY_WINDOW_DAYS);
  if (recentData.length === 0) {
    return null;
  }

  // HRV uses 0 when the parser has no reading.
  const hrv = roundMeasured(averageMeasured(recentData.map((d) => d.hrv)));

  // Strain, recovery, and steps keep an explicit 0. Missing cells stay unset.
  const strain = averageRecorded(recentData.map((d) => d.strain));

  // Prefer actual recovery, then sleep score as the Whoop recovery proxy.
  const recovery = roundMeasured(
    averageRecorded(recentData.map((d) => d.recovery ?? d.sleepScore))
  );

  const steps = roundMeasured(averageRecorded(recentData.map((d) => d.steps)));

  // Sleep hours use 0 when the parser has no reading.
  const avgSleepHours = roundMeasured(
    averageMeasured(recentData.map((d) => d.sleepHours)),
    1
  );
  const sleepHoursValues = recentData
    .map((d) => d.sleepHours)
    .filter((v) => v > 0);

  // Calculate Sleep Consistency
  // Prefer actual Whoop sleep consistency data if available
  const recordedConsistency = averageRecorded(recentData.map((d) => d.sleepConsistency));

  let sleepConsistency: number | null = null;

  if (recordedConsistency !== null) {
    // Use Whoop's actual sleep consistency metric (average of recent days)
    sleepConsistency = Math.round(recordedConsistency);
  } else if (sleepHoursValues.length > 1) {
    // Fallback: calculate consistency from sleep duration variance
    const avgSleep = sleepHoursValues.reduce((sum, v) => sum + v, 0) / sleepHoursValues.length;
    const tolerance = 0.5; // 30 minutes in hours

    const consistentNights = sleepHoursValues.filter(
      (hours) => Math.abs(hours - avgSleep) <= tolerance
    ).length;

    sleepConsistency = Math.round((consistentNights / sleepHoursValues.length) * 100);
  }

  return {
    sleepConsistency,
    sleepHours: avgSleepHours,
    hrv,
    strain,
    recovery,
    steps,
  };
}

/**
 * Get a more detailed sleep consistency calculation
 * This considers bedtime variance if we had that data
 * For now, we use sleep duration variance as a proxy
 */
export function getSleepConsistencyDetails(activityData: ActivityData[]): {
  consistency: number | null;
  avgSleepHours: number | null;
  variance: number | null;
} {
  const recentData = selectActivityWindow(activityData, WEEKLY_WINDOW_DAYS);
  const sleepHours = recentData
    .map((d) => d.sleepHours)
    .filter((v) => v > 0);

  if (sleepHours.length < 2) {
    return { consistency: null, avgSleepHours: null, variance: null };
  }

  const avgSleepHours = sleepHours.reduce((sum, v) => sum + v, 0) / sleepHours.length;

  // Calculate variance
  const squaredDiffs = sleepHours.map((v) => Math.pow(v - avgSleepHours, 2));
  const variance = squaredDiffs.reduce((sum, v) => sum + v, 0) / sleepHours.length;

  const tolerance = 0.5; // 30 minutes

  const consistentNights = sleepHours.filter(
    (hours) => Math.abs(hours - avgSleepHours) <= tolerance
  ).length;

  const consistency = Math.round((consistentNights / sleepHours.length) * 100);

  return {
    consistency,
    avgSleepHours: Math.round(avgSleepHours * 10) / 10,
    variance: Math.round(variance * 100) / 100,
  };
}

function roundMeasured(value: number | null, digits = 0): number | null {
  if (value === null) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export default calculateWeeklySummary;
