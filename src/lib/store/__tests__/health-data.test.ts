import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock modules
vi.mock('@/lib/files', () => ({
  getDataFiles: vi.fn(),
}));

vi.mock('@/lib/parsers/text', () => ({
  parseTextFile: vi.fn(),
}));

vi.mock('@/lib/parsers/pdf', () => ({
  parsePdf: vi.fn(),
}));

vi.mock('@/lib/parsers/csv', () => ({
  parseCsv: vi.fn(),
}));

vi.mock('@/lib/extractors/biomarkers', () => ({
  extractBiomarkers: vi.fn(),
}));

vi.mock('@/lib/extractors/ai-extractor', () => ({
  extractBiomarkersWithAI: vi.fn(),
}));

vi.mock('@/lib/extractors/body-comp', () => ({
  extractBodyComposition: vi.fn(),
}));

vi.mock('@/lib/parsers/withings', () => ({
  parseWithingsExport: vi.fn(),
  convertWithingsToActivity: vi.fn(),
}));

vi.mock('@/lib/calculations/phenoage', () => ({
  calculatePhenoAge: vi.fn(),
}));

import { getDataFiles } from '@/lib/files';
import { parseCsv } from '@/lib/parsers/csv';
import { parseTextFile } from '@/lib/parsers/text';
import { parsePdf } from '@/lib/parsers/pdf';
import { extractBiomarkers } from '@/lib/extractors/biomarkers';
import { extractBiomarkersWithAI } from '@/lib/extractors/ai-extractor';
import { extractBodyComposition } from '@/lib/extractors/body-comp';
import { calculatePhenoAge } from '@/lib/calculations/phenoage';

describe('HealthDataStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    // Default mock returns
    vi.mocked(extractBiomarkers).mockReturnValue({});
    vi.mocked(extractBiomarkersWithAI).mockResolvedValue({});
    vi.mocked(extractBodyComposition).mockReturnValue({});
    vi.mocked(calculatePhenoAge).mockReturnValue({ phenoAge: 40, delta: -5 });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should parse PDF bloodwork files with AI extraction', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'labs.pdf',
        type: 'bloodwork',
        path: '/data/labs.pdf',
        extension: '.pdf',
      },
    ]);
    vi.mocked(parsePdf).mockResolvedValue('Glucose: 95 mg/dL');
    vi.mocked(extractBiomarkersWithAI).mockResolvedValue({ glucose: 95 });

    // Re-import to get fresh instance
    const { HealthDataStore } = await import('../health-data');

    // Force async reload
    await HealthDataStore.loadAllData();

    expect(parsePdf).toHaveBeenCalledWith('/data/labs.pdf');
    // PDFs use AI extraction, not regex
    expect(extractBiomarkersWithAI).toHaveBeenCalledWith('Glucose: 95 mg/dL');
  });

  it('should still parse TXT bloodwork files', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'blood.txt',
        type: 'bloodwork',
        path: '/data/blood.txt',
        extension: '.txt',
      },
    ]);
    vi.mocked(parseTextFile).mockReturnValue('Glucose: 95');
    vi.mocked(extractBiomarkers).mockReturnValue({ glucose: 95 });

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();

    expect(parseTextFile).toHaveBeenCalledWith('/data/blood.txt');
    expect(extractBiomarkers).toHaveBeenCalledWith('Glucose: 95');
  });

  it('does not write locally extracted biomarker values to diagnostic logs', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'blood.txt',
        type: 'bloodwork',
        path: '/data/blood.txt',
        extension: '.txt',
      },
    ]);
    vi.mocked(parseTextFile).mockReturnValue('Glucose: 95');
    vi.mocked(extractBiomarkers).mockReturnValue({ glucose: 95 });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();

    const messages = logSpy.mock.calls.flat().map(String).join('\n');
    expect(messages).not.toContain('95');
    logSpy.mockRestore();
  });

  it('does not write Withings body-composition measurements to diagnostic logs', async () => {
    const { convertWithingsToActivity, parseWithingsExport } = await import('@/lib/parsers/withings');
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'withings',
        type: 'activity_folder',
        path: '/data/withings',
        extension: '',
        isFolder: true,
        trackerType: 'withings',
      },
    ]);
    vi.mocked(parseWithingsExport).mockReturnValue({
      bodyMeasurements: [{ date: '2026-10-28', weight: 70.4, fatRatio: 24.6 }],
      sleepRecords: [],
      activityRecords: [],
      intraDayActivities: [],
      dateRange: { start: '2026-10-28', end: '2026-10-28' },
    });
    vi.mocked(convertWithingsToActivity).mockReturnValue([]);
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();

    expect(parseWithingsExport).toHaveBeenCalledWith('/data/withings');
    const loggedBodyComposition = logSpy.mock.calls.flat().some((argument) => {
      if (!argument || typeof argument !== 'object') return false;
      const candidate = argument as { totalMass?: unknown; bodyFatPercent?: unknown };
      return typeof candidate.totalMass === 'number' || typeof candidate.bodyFatPercent === 'number';
    });
    expect(loggedBodyComposition).toBe(false);
    logSpy.mockRestore();
  });

  it('should generate canonical health events after data load', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'blood.txt',
        type: 'bloodwork',
        path: '/data/blood.txt',
        extension: '.txt',
      },
    ]);
    vi.mocked(parseTextFile).mockReturnValue('Glucose: 95');
    vi.mocked(extractBiomarkers).mockReturnValue({
      glucose: 95,
      patientAge: 35,
    });

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();

    const events = await HealthDataStore.getHealthEvents({ limit: 10 });

    expect(events.length).toBeGreaterThan(0);
    expect(events.some((event) => event.domain === 'biomarker')).toBe(true);
    expect(events.some((event) => event.metric.toLowerCase().includes('glucose'))).toBe(true);
  });

  it('should fallback to regex extraction when AI biomarker extraction fails', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'labs.pdf',
        type: 'bloodwork',
        path: '/data/labs.pdf',
        extension: '.pdf',
      },
    ]);
    vi.mocked(parsePdf).mockResolvedValue('Glucose: 101');
    vi.mocked(extractBiomarkersWithAI).mockRejectedValue(new Error('Missing API key'));
    vi.mocked(extractBiomarkers).mockReturnValue({ glucose: 101, patientAge: 40 });

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();

    const biomarkers = await HealthDataStore.getBiomarkers();

    expect(extractBiomarkersWithAI).toHaveBeenCalledWith('Glucose: 101');
    expect(extractBiomarkers).toHaveBeenCalledWith('Glucose: 101');
    expect(biomarkers.glucose).toBe(101);
  });

  it('should handle mixed file types', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'labs.pdf',
        type: 'bloodwork',
        path: '/data/labs.pdf',
        extension: '.pdf',
      },
      {
        name: 'dexa.txt',
        type: 'dexa',
        path: '/data/dexa.txt',
        extension: '.txt',
      },
    ]);
    vi.mocked(parsePdf).mockResolvedValue('Glucose: 100');
    vi.mocked(parseTextFile).mockReturnValue('Body Fat: 15%');
    vi.mocked(extractBiomarkersWithAI).mockResolvedValue({ glucose: 100 });
    vi.mocked(extractBodyComposition).mockReturnValue({ bodyFatPercent: 15 });

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();

    expect(parsePdf).toHaveBeenCalledWith('/data/labs.pdf');
    expect(parseTextFile).toHaveBeenCalledWith('/data/dexa.txt');
    // PDFs use AI extraction
    expect(extractBiomarkersWithAI).toHaveBeenCalledWith('Glucose: 100');
  });

  it('does not flag missing HRV stored as zero when sleep was measured', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'activity.csv',
        type: 'activity',
        path: '/data/activity.csv',
        extension: '.csv',
      },
    ]);
    vi.mocked(parseCsv).mockReturnValue([{ date: '2026-01-02', sleep_hours: 8 }]);
    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const events = await HealthDataStore.getHealthEvents({ limit: 20 });
    const activityEvent = events.find((event) => event.domain === 'activity');

    expect(activityEvent?.severity).toBe('info');
    expect(activityEvent?.summary).toBe('Sleep 8.0h');
  });

  it('still flags a measured low HRV as critical', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'activity.csv',
        type: 'activity',
        path: '/data/activity.csv',
        extension: '.csv',
      },
    ]);
    vi.mocked(parseCsv).mockReturnValue([
      { date: '2026-01-03', hrv_ms: 20, rhr_bpm: 72, sleep_hours: 8 },
    ]);
    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const events = await HealthDataStore.getHealthEvents({ limit: 20 });
    const activityEvent = events.find((event) => event.domain === 'activity');

    expect(activityEvent?.severity).toBe('critical');
    expect(activityEvent?.summary).toContain('HRV 20 ms');
  });

  it('flags a recorded recovery of zero as critical and ignores a blank recovery', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'activity.csv',
        type: 'activity',
        path: '/data/activity.csv',
        extension: '.csv',
      },
    ]);
    vi.mocked(parseCsv).mockReturnValue([
      { date: '2026-01-04', hrv_ms: 60, rhr_bpm: 55, sleep_hours: 8, recovery: 0 },
      { date: '2026-01-05', hrv_ms: 60, rhr_bpm: 55, sleep_hours: 8 },
    ]);
    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const events = (await HealthDataStore.getHealthEvents({ limit: 20 })).filter(
      (event) => event.domain === 'activity'
    );

    const severityByDate = Object.fromEntries(
      events.map((event) => [event.id.split(':')[1], event.severity])
    );
    expect(severityByDate['2026-01-04']).toBe('critical');
    expect(events.find((event) => event.id.includes('2026-01-04'))?.summary).toContain('Recovery 0%');
    expect(severityByDate['2026-01-05']).toBe('info');
  });

  it('keeps a large activity CSV and the adjacent file in date order', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      { name: 'activity.csv', path: '/data/activity.csv', type: 'activity', extension: '.csv' },
      { name: 'activity-old.csv', path: '/data/activity-old.csv', type: 'activity', extension: '.csv' },
    ]);
    vi.mocked(parseCsv)
      .mockReturnValueOnce([
        ...Array(150_000).fill({ date: '2026-01-02', steps: 42 }),
        { date: '2026-01-03', steps: 99 },
      ])
      .mockReturnValueOnce([{ date: '2026-01-01', steps: 0 }]);
    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const activity = await HealthDataStore.getActivity();

    expect(activity).toHaveLength(150_002);
    expect(activity[0].steps).toBe(0);
    expect(activity[150_000].steps).toBe(42);
    expect(activity.at(-1)?.steps).toBe(99);
  });

  it('does not treat whitespace or boolean step cells as recorded zeros', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'activity.csv',
        type: 'activity',
        path: '/data/activity.csv',
        extension: '.csv',
      },
    ]);
    vi.mocked(parseCsv).mockReturnValue([
      { date: '2026-01-08', hrv_ms: 60, rhr_bpm: 55, sleep_hours: 8, steps: '   ' },
      { date: '2026-01-09', hrv_ms: 60, rhr_bpm: 55, sleep_hours: 8, steps: false },
      { date: '2026-01-10', hrv_ms: 60, rhr_bpm: 55, sleep_hours: 8, steps: 0 },
    ]);
    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const activity = await HealthDataStore.getActivity();

    expect(activity.map((row) => row.steps)).toEqual([undefined, undefined, 0]);
  });

  it('does not treat a blank recovery cell as a recorded zero', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'activity.csv',
        type: 'activity',
        path: '/data/activity.csv',
        extension: '.csv',
      },
    ]);
    vi.mocked(parseCsv).mockReturnValue([
      { date: '2026-01-06', hrv_ms: 60, rhr_bpm: 55, sleep_hours: 8, recovery: '' },
    ]);
    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const activityEvent = (await HealthDataStore.getHealthEvents({ limit: 20 })).find(
      (event) => event.domain === 'activity'
    );

    expect(activityEvent?.severity).toBe('info');
    expect(activityEvent?.summary).not.toContain('Recovery');
  });

  it('names recovery when that is the only measured signal', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'activity.csv',
        type: 'activity',
        path: '/data/activity.csv',
        extension: '.csv',
      },
    ]);
    vi.mocked(parseCsv).mockReturnValue([{ date: '2026-01-07', recovery: 0 }]);
    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const activityEvent = (await HealthDataStore.getHealthEvents({ limit: 20 })).find(
      (event) => event.domain === 'activity'
    );

    expect(activityEvent?.severity).toBe('critical');
    expect(activityEvent?.summary).toBe('Recovery 0%');
  });

  it('sorts activity by date and ignores non-numeric wearable cells', async () => {
    vi.mocked(getDataFiles).mockReturnValue([
      {
        name: 'activity.csv',
        type: 'activity',
        path: '/data/activity.csv',
        extension: '.csv',
      },
    ]);
    vi.mocked(parseCsv).mockReturnValue([
      { date: '2026-01-21', hrv_ms: 62, rhr_bpm: 54, sleep_hours: 8 },
      { date: '2026-01-01', hrv_ms: 'n/a', rhr_bpm: 80, sleep_hours: 4 },
      { date: '2026-01-20', hrv_ms: 60, rhr_bpm: 55, sleep_hours: 8 },
    ]);
    delete (globalThis as { healthDataStore?: unknown }).healthDataStore;

    const { HealthDataStore } = await import('../health-data');
    await HealthDataStore.loadAllData();
    const activity = await HealthDataStore.getActivity();
    const summary = await HealthDataStore.getHealthSummary();

    expect(activity.map((row) => row.date)).toEqual(['2026-01-01', '2026-01-20', '2026-01-21']);
    expect(activity[0]?.hrv).toBe(0);
    expect(summary).toContain('HRV: 61.0 ms');
    expect(summary).not.toContain('HRV: 20');
  });
});
