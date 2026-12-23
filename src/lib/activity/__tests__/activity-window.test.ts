import { describe, expect, it } from 'vitest';
import {
  parseActivityDay,
  parseActivityInstant,
  selectActivityWindow,
  selectRecentWorkouts,
  sortActivityByDate,
  sortWorkoutsByStart,
} from '../activity-window';

function row(date: string, value = 1) {
  return { date, value };
}

function workout(date: string, workoutStart: string, name: string) {
  return { date, workoutStart, name };
}

describe('parseActivityDay', () => {
  it('reads a YYYY-MM-DD prefix without shifting the civil date', () => {
    expect(parseActivityDay('2026-01-08')).toBe(Date.UTC(2026, 0, 8));
    expect(parseActivityDay('2026-01-08T23:10:00Z')).toBe(Date.UTC(2026, 0, 8));
  });

  it('rejects blank, impossible, and non-ISO dates', () => {
    expect(parseActivityDay('')).toBeNull();
    expect(parseActivityDay('2026-02-31')).toBeNull();
    expect(parseActivityDay('not-a-date')).toBeNull();
    expect(parseActivityDay('01/15/2026')).toBeNull();
    expect(parseActivityDay('January 15, 2026')).toBeNull();
  });
});

describe('parseActivityInstant', () => {
  it('keeps same-day workout start times in order', () => {
    expect(parseActivityInstant('2026-03-03 07:00:00')).toBe(Date.UTC(2026, 2, 3, 7, 0, 0));
    expect(parseActivityInstant('2026-03-03 18:00:00')).toBe(Date.UTC(2026, 2, 3, 18, 0, 0));
  });

  it('rejects non-ISO timestamps', () => {
    expect(parseActivityInstant('03/03/2026 18:00:00')).toBeNull();
  });

  it('applies explicit timezone offsets when comparing workout starts', () => {
    expect(parseActivityInstant('2026-03-03T17:00:00Z')).toBe(Date.UTC(2026, 2, 3, 17, 0, 0));
    expect(parseActivityInstant('2026-03-03 18:00:00+02:00')).toBe(Date.UTC(2026, 2, 3, 16, 0, 0));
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

  it('ignores non-ISO dates when ISO rows are present', () => {
    const window = selectActivityWindow(
      [
        row('01/20/2026', 10),
        row('2026-01-20', 60),
        row('2026-01-21', 62),
      ],
      7
    );

    expect(window.map((entry) => entry.date)).toEqual(['2026-01-20', '2026-01-21']);
  });

  it('falls back to the last N rows when no date can be parsed', () => {
    const window = selectActivityWindow(
      [row(''), row('yesterday'), row('later'), row('newest')],
      2
    );
    expect(window.map((entry) => entry.date)).toEqual(['later', 'newest']);
  });
});

describe('selectRecentWorkouts', () => {
  it('orders same-day workouts by start time so the later session is kept', () => {
    const recent = selectRecentWorkouts(
      [
        workout('2026-03-03', '2026-03-03 18:00:00', 'evening'),
        workout('2026-03-03', '2026-03-03 07:00:00', 'morning'),
        workout('2026-03-02', '2026-03-02 12:00:00', 'previous'),
      ],
      2
    );

    expect(recent.map((entry) => entry.name)).toEqual(['morning', 'evening']);
  });

  it('excludes undated workouts from the recent list', () => {
    const recent = selectRecentWorkouts(
      [
        workout('2026-03-02', '2026-03-02 12:00:00', 'dated-old'),
        workout('', '', 'undated'),
        workout('2026-03-03', '2026-03-03 18:00:00', 'dated-new'),
      ],
      2
    );

    expect(recent.map((entry) => entry.name)).toEqual(['dated-old', 'dated-new']);
  });

  it('keeps the later UTC instant when same-day workouts use mixed offsets', () => {
    const recent = selectRecentWorkouts(
      [
        workout('2026-03-03', '2026-03-03 18:00:00+02:00', 'plus2'),
        workout('2026-03-03', '2026-03-03T17:00:00Z', 'utc'),
      ],
      1
    );

    expect(recent.map((entry) => entry.name)).toEqual(['utc']);
  });

  it('sorts newest-first same-day workouts into start-time order', () => {
    const sorted = sortWorkoutsByStart([
      workout('2026-03-03', '2026-03-03 18:00:00', 'evening'),
      workout('2026-03-03', '2026-03-03 07:00:00', 'morning'),
    ]);

    expect(sorted.map((entry) => entry.name)).toEqual(['morning', 'evening']);
  });
});
