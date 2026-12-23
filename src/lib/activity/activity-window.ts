const DAY_MS = 24 * 60 * 60 * 1000;

export interface DatedActivityRow {
  date: string;
}

/**
 * Parse a wearable date as a UTC calendar day.
 * YYYY-MM-DD prefixes stay on that civil date so local timezones cannot
 * shift the window. Unreadable values return null.
 */
export function parseActivityDay(date: string): number | null {
  const trimmed = date.trim();
  if (!trimmed) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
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

  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) return null;
  const instant = new Date(parsed);
  return Date.UTC(instant.getUTCFullYear(), instant.getUTCMonth(), instant.getUTCDate());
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

/**
 * Keep rows whose dates fall in the last `days` calendar days ending on the
 * latest parseable date. This is a date window, not "the last N records".
 *
 * If no row has a parseable date, fall back to the last N rows so undated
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
