import fs from 'fs';
import path from 'path';
import { appendRecords } from './append-records';
import type { ActivityData } from '@/lib/store/health-data';
import { parseCsv, CsvRow } from './csv';

/**
 * Oura Ring Data Parser
 * Handles JSON exports from Oura API or CSV exports from the app
 */

// ===== Type Definitions =====

// Oura API v2 daily readiness format
interface OuraDailyReadiness {
  day: string;
  score?: number;
  temperature_deviation: number;
  temperature_trend_deviation: number;
  contributors: {
    activity_balance: number;
    body_temperature: number;
    hrv_balance: number;
    previous_day_activity: number;
    previous_night: number;
    recovery_index: number;
    resting_heart_rate: number;
    sleep_balance: number;
  };
}

// Oura API v2 daily sleep format
interface OuraDailySleep {
  day: string;
  score?: number;
  timestamp?: string;
  contributors?: {
    deep_sleep: number;
    efficiency: number;
    latency: number;
    rem_sleep: number;
    restfulness: number;
    timing: number;
    total_sleep: number;
  };
}

// Oura API v2 sleep format
interface OuraSleep {
  day: string;
  bedtime_start: string;
  bedtime_end: string;
  total_sleep_duration?: number; // seconds
  deep_sleep_duration: number;
  light_sleep_duration: number;
  rem_sleep_duration: number;
  awake_time: number;
  efficiency?: number;
  average_heart_rate?: number;
  lowest_heart_rate?: number;
  average_hrv?: number;
}

// Oura API v2 daily activity format
interface OuraDailyActivity {
  day: string;
  score: number;
  steps?: number;
  active_calories: number;
  total_calories: number;
  target_calories: number;
  meet_daily_targets: number;
}

// Oura API v2 heart rate format
interface OuraHeartRate {
  timestamp: string;
  bpm: number;
  source: string;
}

export interface OuraData {
  readiness: OuraDailyReadiness[];
  sleepScores: OuraDailySleep[];
  sleeps: OuraSleep[];
  activities: OuraDailyActivity[];
  heartRates: OuraHeartRate[];
  dateRange: { start: string | null; end: string | null };
}

// ===== Helper Functions =====

function optionalCsvNumber(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  if (typeof value === 'string' && !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

// Accept exported timestamps without shifting the local day across time zones.
const OURA_TIME = /^[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$/i;

function extractDate(dateStr: string): string {
  const value = dateStr.trim();
  const day = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
  if (value.length > 10 && !OURA_TIME.test(value.slice(10))) return '';

  // Date.parse normalizes invalid dates such as February 30 into March.
  const ms = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day ? day : '';
}

function parseJsonFile<T>(filePath: string, dateField: keyof T): T[] {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const data = JSON.parse(content);

    const rows = Array.isArray(data) ? data : data?.data;
    if (!Array.isArray(rows)) return [];

    // A bad row in one monthly file must not abort conversion of the entire folder.
    return rows.filter((row: T | null) => {
      const date = row?.[dateField];
      return typeof date === 'string' && extractDate(date) !== '';
    });
  } catch {
    return [];
  }
}

// ===== Main Parser =====

/**
 * Parse Oura data export folder
 * Supports both JSON API exports and CSV app exports
 */
export function parseOuraExport(folderPath: string): OuraData {
  console.log(`[Oura] Parsing folder: ${folderPath}`);

  const result: OuraData = {
    readiness: [],
    sleepScores: [],
    sleeps: [],
    activities: [],
    heartRates: [],
    dateRange: { start: null, end: null },
  };

  if (!fs.existsSync(folderPath)) {
    console.warn(`[Oura] Folder not found: ${folderPath}`);
    return result;
  }

  const files = fs.readdirSync(folderPath);

  for (const file of files) {
    const filePath = path.join(folderPath, file);
    const lowerFile = file.toLowerCase();
    // Timing recommendations are not sessions. Both export formats use
    // compact and separated names for the different sleep datasets.
    const series = lowerFile.replace(/[ _-]/g, '');
    if (series.includes('sleeptime')) continue;
    const dailySleep = series.includes('dailysleep');

    if (lowerFile.endsWith('.json')) {
      // Parse JSON files
      if (lowerFile.includes('readiness')) {
        const count = appendRecords(result.readiness, parseJsonFile<OuraDailyReadiness>(filePath, 'day'));
        console.log(`[Oura] Parsed ${count} readiness records`);
      } else if (dailySleep) {
        const count = appendRecords(result.sleepScores, parseJsonFile<OuraDailySleep>(filePath, 'day'));
        console.log(`[Oura] Parsed ${count} daily sleep scores`);
      } else if (lowerFile.includes('sleep') && !lowerFile.includes('daily')) {
        const count = appendRecords(result.sleeps, parseJsonFile<OuraSleep>(filePath, 'day'));
        console.log(`[Oura] Parsed ${count} sleep records`);
      } else if (lowerFile.includes('activity')) {
        const count = appendRecords(result.activities, parseJsonFile<OuraDailyActivity>(filePath, 'day'));
        console.log(`[Oura] Parsed ${count} activity records`);
      } else if (lowerFile.includes('heart_rate') || lowerFile.includes('heartrate')) {
        const count = appendRecords(result.heartRates, parseJsonFile<OuraHeartRate>(filePath, 'timestamp'));
        console.log(`[Oura] Parsed ${count} heart rate records`);
      }
    } else if (lowerFile.endsWith('.csv')) {
      // Parse CSV files (app export format)
      const rows = parseCsv(filePath);
      if (dailySleep) {
        for (const row of rows) {
          const day = String(row.date ?? row.day ?? '');
          const score = optionalCsvNumber(row.score);
          if (extractDate(day) && score !== undefined) {
            result.sleepScores.push({ day, score });
          }
        }
      } else if (lowerFile.includes('sleep')) {
        const count = appendRecords(result.sleeps, parseOuraSleepCsv(rows));
        console.log(`[Oura] Parsed ${count} sleep records from CSV`);
      } else if (lowerFile.includes('readiness')) {
        const count = appendRecords(result.readiness, parseOuraReadinessCsv(rows));
        console.log(`[Oura] Parsed ${count} readiness records from CSV`);
      } else if (lowerFile.includes('activity')) {
        const count = appendRecords(result.activities, parseOuraActivityCsv(rows));
        console.log(`[Oura] Parsed ${count} activity records from CSV`);
      }
    }
  }

  // Calculate date range
  const allDates = [
    ...result.readiness.map((r) => r.day),
    ...result.sleeps.map((s) => s.day),
    ...result.sleepScores.map((s) => s.day),
    ...result.activities.map((a) => a.day),
  ]
    .filter((d) => d)
    .map(extractDate)
    .filter((d) => d);

  if (allDates.length > 0) {
    allDates.sort();
    result.dateRange.start = allDates[0];
    result.dateRange.end = allDates[allDates.length - 1];
  }

  console.log(`[Oura] Date range: ${result.dateRange.start} to ${result.dateRange.end}`);

  return result;
}

// CSV parsing helpers for app export format
function parseOuraSleepCsv(rows: CsvRow[]): OuraSleep[] {
  return rows.map((row) => ({
    day: String(row.date ?? row.day ?? ''),
    bedtime_start: String(row.bedtime_start ?? ''),
    bedtime_end: String(row.bedtime_end ?? ''),
    total_sleep_duration: optionalCsvNumber(row.total_sleep_duration ?? row.total),
    deep_sleep_duration: Number(row.deep_sleep_duration ?? row.deep ?? 0),
    light_sleep_duration: Number(row.light_sleep_duration ?? row.light ?? 0),
    rem_sleep_duration: Number(row.rem_sleep_duration ?? row.rem ?? 0),
    awake_time: Number(row.awake_time ?? row.awake ?? 0),
    efficiency: optionalCsvNumber(row.efficiency),
    average_heart_rate: optionalCsvNumber(row.average_heart_rate ?? row.hr_average),
    lowest_heart_rate: optionalCsvNumber(row.lowest_heart_rate ?? row.hr_lowest),
    average_hrv: optionalCsvNumber(row.average_hrv ?? row.hrv_average ?? row.rmssd),
  }));
}

function parseOuraReadinessCsv(rows: CsvRow[]): OuraDailyReadiness[] {
  return rows.map((row) => ({
    day: String(row.date ?? row.day ?? ''),
    score: optionalCsvNumber(row.score ?? row.readiness_score),
    temperature_deviation: Number(row.temperature_deviation ?? 0),
    temperature_trend_deviation: Number(row.temperature_trend_deviation ?? 0),
    contributors: {
      activity_balance: Number(row.activity_balance ?? 0),
      body_temperature: Number(row.body_temperature ?? 0),
      hrv_balance: Number(row.hrv_balance ?? 0),
      previous_day_activity: Number(row.previous_day_activity ?? 0),
      previous_night: Number(row.previous_night ?? 0),
      recovery_index: Number(row.recovery_index ?? 0),
      resting_heart_rate: Number(row.resting_heart_rate ?? 0),
      sleep_balance: Number(row.sleep_balance ?? 0),
    },
  }));
}

function parseOuraActivityCsv(rows: CsvRow[]): OuraDailyActivity[] {
  return rows.map((row) => ({
    day: String(row.date ?? row.day ?? ''),
    score: Number(row.score ?? row.activity_score ?? 0),
    steps: optionalCsvNumber(row.steps),
    active_calories: Number(row.active_calories ?? row.cal_active ?? 0),
    total_calories: Number(row.total_calories ?? row.cal_total ?? 0),
    target_calories: Number(row.target_calories ?? 0),
    meet_daily_targets: Number(row.meet_daily_targets ?? 0),
  }));
}

function createEmptyActivityEntry(date: string): ActivityData {
  return {
    date,
    hrv: 0,
    rhr: 0,
    sleepHours: 0,
    sleepScore: undefined,
    sleepConsistency: undefined,
    strain: undefined,
    recovery: undefined,
    steps: undefined,
  };
}

/**
 * Convert Oura data to ActivityData format
 */
export function convertOuraToActivity(ouraData: OuraData): ActivityData[] {
  // Create a map of date -> ActivityData
  const dataByDate = new Map<string, ActivityData>();

  // Process sleep data (primary source for HRV and RHR)
  for (const sleep of ouraData.sleeps) {
    const date = extractDate(sleep.day);
    if (!date) continue;

    const existing = dataByDate.get(date) || {
      date,
      hrv: 0,
      rhr: 0,
      sleepHours: 0,
      sleepScore: undefined,
      sleepConsistency: undefined,
      strain: undefined,
      recovery: undefined,
      steps: undefined,
    };

    // An overlapping export can supply only some measurements for this day.
    const hrv = optionalCsvNumber(sleep.average_hrv);
    const rhr = optionalCsvNumber(sleep.lowest_heart_rate) ?? optionalCsvNumber(sleep.average_heart_rate);
    const seconds = optionalCsvNumber(sleep.total_sleep_duration);
    if (hrv !== undefined) existing.hrv = Math.round(hrv);
    if (rhr !== undefined) existing.rhr = Math.round(rhr);
    if (seconds !== undefined) existing.sleepHours = Math.round(seconds / 360) / 10;
    const efficiency = optionalCsvNumber(sleep.efficiency);
    if (efficiency !== undefined) {
      existing.sleepScore = Math.round(efficiency);
    }

    dataByDate.set(date, existing);
  }

  // Add readiness scores (maps to recovery)
  // Readiness can exist on days without a sleep record, so create an entry when needed.
  for (const readiness of ouraData.readiness) {
    const date = extractDate(readiness.day);
    if (!date) continue;

    const readinessScore = optionalCsvNumber(readiness.score);
    if (readinessScore === undefined) continue;

    const existing = dataByDate.get(date) ?? createEmptyActivityEntry(date);
    existing.recovery = readinessScore;
    dataByDate.set(date, existing);
  }

  // Add sleep scores
  for (const sleepScore of ouraData.sleepScores) {
    const date = extractDate(sleepScore.day);
    if (!date) continue;

    const dailySleepScore = optionalCsvNumber(sleepScore.score);
    if (dailySleepScore === undefined) continue;

    const existing = dataByDate.get(date) ?? createEmptyActivityEntry(date);
    existing.sleepScore = dailySleepScore;
    dataByDate.set(date, existing);
  }

  // Add activity data (steps)
  for (const activity of ouraData.activities) {
    const date = extractDate(activity.day);
    if (!date) continue;

    const steps = optionalCsvNumber(activity.steps);
    if (steps === undefined) continue;

    const existing = dataByDate.get(date) ?? createEmptyActivityEntry(date);
    existing.steps = steps;
    dataByDate.set(date, existing);
  }

  // Convert to array and sort
  const activityData = Array.from(dataByDate.values());
  activityData.sort((a, b) => a.date.localeCompare(b.date));

  return activityData;
}

/**
 * Check if a folder contains Oura export data
 */
export function isOuraFolder(folderPath: string): boolean {
  if (!fs.existsSync(folderPath) || !fs.statSync(folderPath).isDirectory()) {
    return false;
  }

  const files = fs.readdirSync(folderPath);
  return files.some(
    (f) =>
      f.toLowerCase().includes('oura') ||
      f.toLowerCase().startsWith('daily_') ||
      f.toLowerCase().startsWith('sleep_') ||
      f.toLowerCase().startsWith('readiness_')
  );
}
