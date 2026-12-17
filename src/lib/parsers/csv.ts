import fs from 'fs';
import path from 'path';
import Papa from 'papaparse';

export interface CsvRow {
  [key: string]: string | number | boolean | null | undefined;
}

const NUMBER_PATTERN = /^\s*-?(\d+\.?|\.\d+|\d+\.\d+)([eE][-+]?\d+)?\s*$/;

/**
 * Same typing as Papa's dynamicTyping (numbers, booleans, empty cells as
 * null) but timestamps stay strings. Papa turns ISO times such as
 * "2024-01-14T23:10:00Z" into Date objects, which the parsers then stringify
 * into "Sun Jan 14 2024 ..." and can no longer read a date from.
 */
function typeCell(value: string): string | number | boolean | null {
  if (value === 'true' || value === 'TRUE') return true;
  if (value === 'false' || value === 'FALSE') return false;
  if (NUMBER_PATTERN.test(value)) {
    const num = parseFloat(value);
    if (num > -Number.MAX_SAFE_INTEGER - 1 && num < Number.MAX_SAFE_INTEGER + 1) return num;
  }
  return value === '' ? null : value;
}

export function parseCsv(filePath: string): CsvRow[] {
  try {
    return parseCsvText(fs.readFileSync(filePath, 'utf-8'), path.basename(filePath));
  } catch (error) {
    console.error('[Vitals.AI] Error reading CSV file:', filePath, error);
    return [];
  }
}

/**
 * Parse CSV text that has already been read, for exports that need a
 * preamble removed first. `label` names the source in warnings.
 */
export function parseCsvText(content: string, label: string): CsvRow[] {
  const result = Papa.parse<Record<string, string | undefined>>(content, {
    header: true,
    skipEmptyLines: true,
  });

  // Filter out benign errors like "TooFewFields" which often occur on trailing newlines
  const meaningfulErrors = result.errors.filter((err) => err.code !== 'TooFewFields');

  if (meaningfulErrors.length > 0) {
    const preview = meaningfulErrors
      .slice(0, 5)
      .map((err) => {
        const row = typeof err.row === 'number' ? `row ${err.row}` : 'row ?';
        return `${row}: ${err.code}`;
      })
      .join(', ');

    console.warn(
      `[Vitals.AI] CSV parsing warnings in ${label}: ` +
      `${meaningfulErrors.length} total (${preview}${meaningfulErrors.length > 5 ? ', ...' : ''})`
    );
  }

  return result.data.map((row) => {
    const typed: CsvRow = {};
    for (const [key, value] of Object.entries(row)) {
      typed[key] = typeof value === 'string' ? typeCell(value) : value;
    }
    return typed;
  });
}
