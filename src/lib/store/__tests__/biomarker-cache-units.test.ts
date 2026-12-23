import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/files', () => ({
  getDataFiles: vi.fn(),
}));

vi.mock('@/lib/parsers/pdf', () => ({
  parsePdf: vi.fn(),
}));

vi.mock('@/lib/parsers/text', () => ({
  parseTextFile: vi.fn(),
}));

vi.mock('@/lib/parsers/csv', () => ({
  parseCsv: vi.fn(),
}));

vi.mock('@/lib/extractors/biomarkers', () => ({
  extractBiomarkers: vi.fn(() => ({})),
}));

vi.mock('@/lib/extractors/ai-extractor', async () => {
  const actual = await vi.importActual<typeof import('@/lib/extractors/ai-extractor')>(
    '@/lib/extractors/ai-extractor'
  );
  return {
    ...actual,
    extractBiomarkersWithAI: vi.fn(),
  };
});

vi.mock('@/lib/extractors/body-comp', () => ({
  extractBodyComposition: vi.fn(() => ({})),
}));

vi.mock('@/lib/cache', async () => {
  const actual = await vi.importActual<typeof import('@/lib/cache')>('@/lib/cache');
  return {
    ...actual,
    calculateFileHash: vi.fn(() => 'hash'),
    readManifest: vi.fn(() => ({ files: {} })),
    writeManifest: vi.fn(),
    needsExtraction: vi.fn(() => false),
    updateManifestEntry: vi.fn(),
    readBiomarkerCache: vi.fn(),
    writeBiomarkerCache: vi.fn(),
    readBodyCompCache: vi.fn(),
    writeBodyCompCache: vi.fn(),
  };
});

import { readBiomarkerCache } from '@/lib/cache';
import { getDataFiles } from '@/lib/files';

describe('cached absolute cell counts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;
  });

  it('scales a cached K/μL lymphocyte count when the cache is reloaded', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'labs.pdf',
        type: 'bloodwork',
        path: '/data/labs.pdf',
        extension: '.pdf',
      },
    ]);
    vi.mocked(readBiomarkerCache).mockReturnValue({
      version: 1,
      extractedAt: '2026-01-01T00:00:00.000Z',
      sourceFile: 'labs.pdf',
      sourceHash: 'hash',
      patientAge: 35,
      biomarkers: [
        {
          id: 'lymphocytes',
          name: 'Lymphocytes',
          value: 1.8,
          unit: 'K/μL',
          source: 'measured',
        },
      ],
    });

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const biomarkers = await HealthDataStore.getBiomarkers();

    expect(biomarkers.lymphocytes).toBe(1800);
    expect(biomarkers.all?.[0]).toMatchObject({ value: 1800, unit: 'cells/uL' });
  });

  it('does not let a retained urine glucose row overwrite the blood mg/dL glucose key', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'labs.pdf',
        type: 'bloodwork',
        path: '/data/labs.pdf',
        extension: '.pdf',
      },
    ]);
    vi.mocked(readBiomarkerCache).mockReturnValue({
      version: 1,
      extractedAt: '2026-01-01T00:00:00.000Z',
      sourceFile: 'labs.pdf',
      sourceHash: 'hash',
      patientAge: 35,
      biomarkers: [
        {
          id: 'glucose',
          name: 'Fasting Blood Glucose',
          value: 100,
          unit: 'mg/dL',
          source: 'measured',
        },
        {
          id: 'urine_glucose',
          name: 'Glucose',
          value: 20,
          unit: 'mg/dL',
          category: 'Urinalysis',
          source: 'measured',
        },
      ],
    });

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const biomarkers = await HealthDataStore.getBiomarkers();
    const events = await HealthDataStore.getHealthEvents({ limit: 10 });

    expect(biomarkers.glucose).toBe(100);
    expect(events.find((event) => event.metric === 'Glucose')?.status).not.toBe('out_of_range');
  });

  it('does not judge a retained mmol/L glucose row against the blood mg/dL range', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'labs.pdf',
        type: 'bloodwork',
        path: '/data/labs.pdf',
        extension: '.pdf',
      },
    ]);
    vi.mocked(readBiomarkerCache).mockReturnValue({
      version: 1,
      extractedAt: '2026-01-01T00:00:00.000Z',
      sourceFile: 'labs.pdf',
      sourceHash: 'hash',
      patientAge: 35,
      biomarkers: [
        {
          id: 'glucose',
          name: 'Fasting Blood Glucose',
          value: 100,
          unit: 'mg/dL',
          source: 'measured',
        },
        {
          id: 'glucose_mmol_l',
          name: 'Glucose',
          value: 5.6,
          unit: 'mmol/L',
          source: 'measured',
        },
      ],
    });

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const biomarkers = await HealthDataStore.getBiomarkers();
    const events = await HealthDataStore.getHealthEvents({ limit: 10 });
    const mmolEvent = events.find((event) => event.unit === 'mmol/L');

    expect(biomarkers.glucose).toBe(100);
    expect(mmolEvent?.status).not.toBe('out_of_range');
    expect(mmolEvent?.id.startsWith('biomarker:glucose:')).toBe(false);
    expect(mmolEvent?.id.startsWith('biomarker:glucose_mmol_l:')).toBe(true);
  });

  it('does not load a stale mmol/L fasting glucose cache row onto the glucose key', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'labs.pdf',
        type: 'bloodwork',
        path: '/data/labs.pdf',
        extension: '.pdf',
      },
    ]);
    vi.mocked(readBiomarkerCache).mockReturnValue({
      version: 1,
      extractedAt: '2026-01-01T00:00:00.000Z',
      sourceFile: 'labs.pdf',
      sourceHash: 'hash',
      patientAge: 35,
      biomarkers: [
        {
          id: 'glucose',
          name: 'Fasting Glucose',
          value: 5.6,
          unit: 'mmol/L',
          source: 'measured',
        },
      ],
    });

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const biomarkers = await HealthDataStore.getBiomarkers();

    expect(biomarkers.glucose).toBeUndefined();
  });

  it('keeps a lab high flag on a mmol/L fasting glucose event', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'labs.pdf',
        type: 'bloodwork',
        path: '/data/labs.pdf',
        extension: '.pdf',
      },
    ]);
    vi.mocked(readBiomarkerCache).mockReturnValue({
      version: 1,
      extractedAt: '2026-01-01T00:00:00.000Z',
      sourceFile: 'labs.pdf',
      sourceHash: 'hash',
      patientAge: 35,
      biomarkers: [
        {
          id: 'fasting_glucose',
          name: 'Fasting Glucose',
          value: 7.2,
          unit: 'mmol/L',
          labStatus: 'high',
          source: 'measured',
        },
      ],
    });

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const events = await HealthDataStore.getHealthEvents({ limit: 10 });
    const mmolEvent = events.find((event) => event.unit === 'mmol/L');

    expect(mmolEvent?.status).toBe('out_of_range');
    expect(mmolEvent?.id.startsWith('biomarker:glucose_mmol_l:')).toBe(true);
  });
});
