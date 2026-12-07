import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

interface ArchiveUtils {
  file: {
    expand(options: Record<string, unknown>, ...patterns: (string | string[])[]): string[];
    expandMapping(pattern: string, destination: string, options: Record<string, unknown>): {
      src: string[];
      dest: string;
    }[];
  };
}

const consumers: [string, ArchiveUtils][] = [
  ['archiver-utils', require('archiver-utils')],
  ['zip-stream archiver-utils', createRequire(require.resolve('zip-stream'))('archiver-utils')],
];

async function withFiles(check: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'vitals-archive-{7,8}-'));
  try {
    await writeFile(path.join(directory, 'public.xlsx'), 'synthetic filename fixture');
    await writeFile(path.join(directory, 'private.xlsx'), 'excluded synthetic filename fixture');
    await writeFile(path.join(directory, 'notes.txt'), 'not a spreadsheet');
    await check(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe.each(consumers)('%s glob compatibility', (_name, archiveUtils) => {
  it('honors an absolute ignore under a root containing literal braces', async () => {
    await withFiles(async (directory) => {
      expect(archiveUtils.file.expand({
        cwd: directory,
        root: directory,
        ignore: ['/private.xlsx'],
      }, '*.xlsx')).toEqual(['public.xlsx']);
    });
  });

  it('preserves exclusion patterns, uniqueness and file filtering', async () => {
    await withFiles(async (directory) => {
      expect(archiveUtils.file.expand({ cwd: directory, filter: 'isFile' },
        ['*.xlsx', 'public.xlsx', '!private.xlsx'])).toEqual(['public.xlsx']);
    });
  });

  it('preserves archive destination mapping and function filters', async () => {
    await withFiles(async (directory) => {
      expect(archiveUtils.file.expandMapping('*.xlsx', 'export', {
        cwd: directory,
        ext: '.json',
        filter: (filename: string) => path.basename(filename) === 'public.xlsx',
      })).toEqual([{
        src: [path.join(directory, 'public.xlsx')],
        dest: path.join('export', 'public.json'),
      }]);
    });
  });
});
