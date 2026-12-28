const DAY_MS = 24 * 60 * 60 * 1000;

export interface DatedActivityRow {
  date: string;
}

export interface TimedWorkoutRow extends DatedActivityRow {
  workoutStart?: string;
}

/**
 * Parse a wearable date as a UTC calendar day.
 * Only ISO `YYYY-MM-DD` prefixes are accepted so local-time `Date.parse`
 * cannot shift a civil day. Unreadable or non-ISO values return null.
 */
export function parseActivityDay(date: string): number | null {
  const trimmed = date.trim();
  if (!trimmed) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

/**
 * Parse an ISO-like workout timestamp for same-day ordering.
 * Date-only values sort at midnight. Non-ISO values return null.
 */
export function parseActivityInstant(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/.exec(
      trimmed
    );
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4] ?? 0);
  const minute = Number(match[5] ?? 0);
  const second = Number(match[6] ?? 0);
  const utc = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute ||
    check.getUTCSeconds() !== second
  ) {
    return null;
  }

  const offset = match[7];
  if (!offset || offset === 'Z') {
    return utc;
  }

  const sign = offset.startsWith('-') ? -1 : 1;
  const digits = offset.slice(1).replace(':', '');
  const offsetMinutes = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2)));
  if (!Number.isFinite(offsetMinutes)) return null;
  return utc - offsetMinutes * 60 * 1000;
}

export function sortActivityByDate<T extends DatedActivityRow>(rows: T[]): T[] {
  return [...rows].sort((left, right) => {
    const leftDay = parseActivityDay(left.date);
    const rightDay = parseActivityDay(right.date);
    if (leftDay === null && rightDay === null) return 0;
    if (leftDay === null) return 1;
    if (rightDay === null) return -1;
    return leftDay - rightDay;
  });
}

function workoutInstant(workout: TimedWorkoutRow): number | null {
  if (workout.workoutStart) {
    const started = parseActivityInstant(workout.workoutStart);
    if (started !== null) return started;
  }
  return parseActivityDay(workout.date);
}

export function sortWorkoutsByStart<T extends TimedWorkoutRow>(workouts: T[]): T[] {
  return [...workouts].sort((left, right) => {
    const leftInstant = workoutInstant(left);
    const rightInstant = workoutInstant(right);
    if (leftInstant === null && rightInstant === null) return 0;
    if (leftInstant === null) return 1;
    if (rightInstant === null) return -1;
    return leftInstant - rightInstant;
  });
}

/**
 * Keep dated workouts only, order them by start time, and return the newest
 * `limit` rows. Blank or non-ISO dates never enter the recent list.
 */
export function selectRecentWorkouts<T extends TimedWorkoutRow>(workouts: T[], limit: number): T[] {
  if (!Number.isFinite(limit) || limit < 1 || workouts.length === 0) {
    return [];
  }

  const dated = workouts.filter((workout) => parseActivityDay(workout.date) !== null);
  return sortWorkoutsByStart(dated).slice(-Math.floor(limit));
}

/**
 * Keep rows whose dates fall in the last `days` calendar days ending on the
 * latest parseable date. This is a date window, not "the last N records".
 *
 * If no row has a parseable ISO date, fall back to the last N rows so undated
 * imports still produce a summary.
 */
export function selectActivityWindow<T extends DatedActivityRow>(rows: T[], days: number): T[] {
  if (!Number.isFinite(days) || days < 1 || rows.length === 0) {
    return [];
  }

  const windowDays = Math.floor(days);
  const sorted = sortActivityByDate(rows);
  const dated = sorted.filter((row) => parseActivityDay(row.date) !== null);
  if (dated.length === 0) {
    return sorted.slice(-windowDays);
  }

  const end = parseActivityDay(dated[dated.length - 1].date);
  if (end === null) {
    return [];
  }

  const start = end - (windowDays - 1) * DAY_MS;
  return dated.filter((row) => {
    const day = parseActivityDay(row.date);
    return day !== null && day >= start && day <= end;
  });
}
