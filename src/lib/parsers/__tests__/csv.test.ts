import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseCsv } from '../csv';

let dir: string;

function csvFile(content: string): string {
  const file = path.join(dir, 'data.csv');
  fs.writeFileSync(file, content);
  return file;
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('parseCsv', () => {
  it('types numbers, booleans and empty cells', () => {
    const rows = parseCsv(csvFile('a,b,c,d,e\n42,-1.5,TRUE,false,\n007,1e3,yes, 3 ,x\n'));
    expect(rows).toEqual([
      { a: 42, b: -1.5, c: true, d: false, e: null },
      { a: 7, b: 1000, c: 'yes', d: 3, e: 'x' },
    ]);
  });

  it('keeps ISO timestamps as strings so their date can be read', () => {
    const rows = parseCsv(
      csvFile('Start time,End time\n2024-01-14T23:10:00Z,2024-01-15T01:10:00.000+05:30\n2024-01-14 22:10:00,2024-01-14\n')
    );
    expect(rows).toEqual([
      { 'Start time': '2024-01-14T23:10:00Z', 'End time': '2024-01-15T01:10:00.000+05:30' },
      { 'Start time': '2024-01-14 22:10:00', 'End time': '2024-01-14' },
    ]);
  });

  it('leaves integers beyond the safe range as text', () => {
    expect(parseCsv(csvFile('id\n90071992547409930\n'))).toEqual([{ id: '90071992547409930' }]);
  });

  it('skips blank lines', () => {
    expect(parseCsv(csvFile('a,b\n1,2\n\n3,4\n'))).toEqual([
      { a: 1, b: 2 },
      { a: 3, b: 4 },
    ]);
  });

  it('returns no rows when the file cannot be read', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(parseCsv(path.join(dir, 'missing.csv'))).toEqual([]);
    expect(error).toHaveBeenCalled();
  });
});
