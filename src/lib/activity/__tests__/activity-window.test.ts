import { describe, expect, it } from 'vitest';
import { parseActivityDay, selectActivityWindow, sortActivityByDate } from '../activity-window';

function row(date: string, value = 1) {
  return { date, value };
}

describe('parseActivityDay', () => {
  it('reads a YYYY-MM-DD prefix without shifting the civil date', () => {
    expect(parseActivityDay('2026-01-08')).toBe(Date.UTC(2026, 0, 8));
    expect(parseActivityDay('2026-01-08T23:10:00Z')).toBe(Date.UTC(2026, 0, 8));
  });

  it('rejects blank and impossible dates', () => {
    expect(parseActivityDay('')).toBeNull();
    expect(parseActivityDay('2026-02-31')).toBeNull();
    expect(parseActivityDay('not-a-date')).toBeNull();
  });
});

describe('sortActivityByDate', () => {
  it('orders reverse-chronological exports from oldest to newest', () => {
    const sorted = sortActivityByDate([
      row('2026-01-03'),
      row('2026-01-01'),
      row('2026-01-02'),
    ]);
    expect(sorted.map((entry) => entry.date)).toEqual([
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
    ]);
  });
});

describe('selectActivityWindow', () => {
  it('uses the last seven calendar days instead of the last seven records', () => {
    const window = selectActivityWindow(
      [
        row('2026-01-01', 99),
        row('2026-01-20', 60),
        row('2026-01-21', 62),
      ],
      7
    );

    expect(window.map((entry) => entry.date)).toEqual(['2026-01-20', '2026-01-21']);
  });

  it('includes every row that shares a date inside the window', () => {
    const window = selectActivityWindow(
      [
        row('2026-01-01'),
        row('2026-01-07'),
        row('2026-01-07'),
        row('2026-01-08'),
      ],
      2
    );

    expect(window.map((entry) => entry.date)).toEqual([
      '2026-01-07',
      '2026-01-07',
      '2026-01-08',
    ]);
  });

  it('falls back to the last N rows when no date can be parsed', () => {
    const window = selectActivityWindow(
      [row(''), row('yesterday'), row('later'), row('newest')],
      2
    );
    expect(window.map((entry) => entry.date)).toEqual(['later', 'newest']);
  });
});
