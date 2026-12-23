// Biomarker Cache System
// Persists extracted biomarkers to local JSON file
// Eliminates in-memory singleton issues and makes data persistent

import fs from 'fs';
import path from 'path';
import { calculateDerivedBiomarkers } from '@/lib/biomarkers/calculations';
import { BIOMARKER_REFERENCES } from '@/lib/biomarkers/reference';

const DATA_DIR = path.join(process.cwd(), 'data');
const CACHE_DIR = path.join(DATA_DIR, '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'biomarkers.json');

// Normalized biomarker entry (deduplicated)
export interface CachedBiomarker {
  id: string; // Normalized key (e.g., "vitaminD")
  name: string; // Display name (e.g., "Vitamin D (25-OH)")
  value: number;
  unit: string;
  referenceRange?: string;
  labStatus?: 'normal' | 'high' | 'low'; // From lab H/L flag
  category?: string;
  source: 'measured' | 'calculated';
}

export interface BiomarkerCache {
  version: number;
  extractedAt: string;
  sourceFile: string;
  sourceHash: string;
  patientAge?: number;
  biomarkers: CachedBiomarker[];
}

// Name normalization map - maps various lab names to our standard IDs
const NAME_TO_ID: Record<string, string> = {
  // Lipids
  'total cholesterol': 'totalCholesterol',
  'cholesterol, total': 'totalCholesterol',
  'cholesterol': 'totalCholesterol',
  'ldl': 'ldl',
  'ldl cholesterol': 'ldl',
  'ldl-cholesterol': 'ldl',
  'ldl-c': 'ldl',
  'ldl chol calc': 'ldl',
  'hdl': 'hdl',
  'hdl cholesterol': 'hdl',
  'hdl-c': 'hdl',
  'triglycerides': 'triglycerides',
  'apolipoprotein b': 'apoB',
  'apob': 'apoB',
  'apo b': 'apoB',
  'lp(a)': 'lpa',
  'lipoprotein(a)': 'lpa',
  'lipoprotein a': 'lpa',
  'vldl': 'vldl',
  'vldl cholesterol': 'vldl',

  // Metabolic
  'glucose': 'glucose',
  'glucose, fasting': 'glucose',
  'fasting glucose': 'glucose',
  'glucose, serum': 'glucose',
  'fasting blood sugar': 'glucose',
  'fasting blood glucose': 'glucose',
  'fasting plasma glucose': 'glucose',
  'blood glucose': 'glucose',
  'plasma glucose': 'glucose',
  'hba1c': 'hba1c',
  'hemoglobin a1c': 'hba1c',
  'glycohemoglobin': 'hba1c',
  'a1c': 'hba1c',
  'insulin': 'fastingInsulin',
  'fasting insulin': 'fastingInsulin',
  'c-peptide': 'cPeptide',
  'c peptide': 'cPeptide',

  // Liver
  'ast': 'ast',
  'sgot': 'ast',
  'aspartate aminotransferase': 'ast',
  'alt': 'alt',
  'sgpt': 'alt',
  'alanine aminotransferase': 'alt',
  'ggt': 'ggt',
  'gamma gt': 'ggt',
  'gamma-glutamyl transferase': 'ggt',
  'alkaline phosphatase': 'alkalinePhosphatase',
  'alp': 'alkalinePhosphatase',
  'alk phos': 'alkalinePhosphatase',
  'bilirubin': 'totalBilirubin',
  'total bilirubin': 'totalBilirubin',
  'bilirubin, total': 'totalBilirubin',
  'albumin': 'albumin',
  'total protein': 'totalProtein',
  'globulin': 'globulin',

  // Kidney
  'creatinine': 'creatinine',
  'bun': 'bun',
  'blood urea nitrogen': 'bun',
  'urea nitrogen': 'bun',
  'egfr': 'egfr',
  'gfr': 'egfr',
  'estimated gfr': 'egfr',
  'cystatin c': 'cystatinC',
  'uric acid': 'uricAcid',

  // CBC
  'rbc': 'rbc',
  'red blood cell count': 'rbc',
  'red blood cells': 'rbc',
  'wbc': 'wbc',
  'white blood cell count': 'wbc',
  'white blood cells': 'wbc',
  'hemoglobin': 'hemoglobin',
  'hgb': 'hemoglobin',
  'hematocrit': 'hematocrit',
  'hct': 'hematocrit',
  'mcv': 'mcv',
  'mean cell volume': 'mcv',
  'mean corpuscular volume': 'mcv',
  'mch': 'mch',
  'mean cell hemoglobin': 'mch',
  'mean corpuscular hemoglobin': 'mch',
  'mchc': 'mchc',
  'mean cell hemoglobin concentration': 'mchc',
  'rdw': 'rdw',
  'red cell distribution width': 'rdw',
  'platelets': 'platelets',
  'platelet count': 'platelets',
  'mpv': 'mpv',
  'mean platelet volume': 'mpv',

  // Differential
  'neutrophils': 'neutrophils',
  'neutrophil count': 'neutrophils',
  'absolute neutrophils': 'neutrophils',
  'anc': 'neutrophils',
  'neutrophils %': 'neutrophilPercent',
  'neutrophil %': 'neutrophilPercent',
  'lymphocytes': 'lymphocytes',
  'lymphocyte count': 'lymphocytes',
  'absolute lymphocytes': 'lymphocytes',
  'alc': 'lymphocytes',
  'lymphocytes %': 'lymphocytePercent',
  'lymphocyte %': 'lymphocytePercent',
  'monocytes': 'monocytes',
  'monocyte count': 'monocytes',
  'absolute monocytes': 'monocytes',
  'monocytes %': 'monocytePercent',
  'monocyte %': 'monocytePercent',
  'eosinophils': 'eosinophils',
  'eosinophil count': 'eosinophils',
  'basophils': 'basophils',
  'basophil count': 'basophils',

  // Iron
  'ferritin': 'ferritin',
  'iron': 'serumIron',
  'serum iron': 'serumIron',
  'tibc': 'tibc',
  'total iron binding capacity': 'tibc',
  'iron saturation': 'ironSaturation',
  '% saturation': 'ironSaturation',
  'transferrin': 'transferrin',

  // Thyroid
  'tsh': 'tsh',
  'thyroid stimulating hormone': 'tsh',
  't4, free': 'freeT4',
  'free t4': 'freeT4',
  'ft4': 'freeT4',
  't3, free': 'freeT3',
  'free t3': 'freeT3',
  'ft3': 'freeT3',
  'reverse t3': 'reverseT3',
  'rt3': 'reverseT3',
  'tpo antibodies': 'tpoAntibodies',
  'thyroid peroxidase ab': 'tpoAntibodies',

  // Inflammation
  'crp': 'crp',
  'c-reactive protein': 'crp',
  'hs crp': 'crp',
  'hs-crp': 'crp',
  'high sensitivity crp': 'crp',
  'esr': 'esr',
  'sed rate': 'esr',
  'erythrocyte sedimentation rate': 'esr',
  'homocysteine': 'homocysteine',
  'fibrinogen': 'fibrinogen',

  // Vitamins
  'vitamin d': 'vitaminD',
  'vitamin d, 25-oh': 'vitaminD',
  'vitamin d,25-oh,total,ia': 'vitaminD',
  '25-oh vitamin d': 'vitaminD',
  '25-hydroxyvitamin d': 'vitaminD',
  'vitamin b12': 'vitaminB12',
  'b12': 'vitaminB12',
  'folate': 'folate',
  'folic acid': 'folate',
  'vitamin b6': 'vitaminB6',

  // Minerals
  'magnesium': 'magnesiumSerum',
  'magnesium, serum': 'magnesiumSerum',
  'magnesium rbc': 'magnesiumRbc',
  'zinc': 'zinc',
  'selenium': 'selenium',
  'copper': 'copper',

  // Electrolytes
  'sodium': 'sodium',
  'potassium': 'potassium',
  'chloride': 'chloride',
  'co2': 'co2',
  'carbon dioxide': 'co2',
  'bicarbonate': 'co2',
  'calcium': 'calcium',

  // Hormones
  'testosterone': 'totalTestosterone',
  'total testosterone': 'totalTestosterone',
  'free testosterone': 'freeTestosterone',
  'shbg': 'shbg',
  'sex hormone binding globulin': 'shbg',
  'estradiol': 'estradiol',
  'e2': 'estradiol',
  'dhea-s': 'dheas',
  'dheas': 'dheas',
  'cortisol': 'cortisolAm',
  'cortisol, am': 'cortisolAm',
  'igf-1': 'igf1',
  'igf1': 'igf1',
  'prolactin': 'prolactin',
  'lh': 'lh',
  'luteinizing hormone': 'lh',
  'fsh': 'fsh',
  'follicle stimulating hormone': 'fsh',
  'progesterone': 'progesterone',
  'amh': 'amh',
  'anti-mullerian hormone': 'amh',

  // Additional aliases for lab report variations
  // Iron panel
  'iron, total': 'serumIron',
  'iron total': 'serumIron',
  'total iron': 'serumIron',
  'iron binding capacity': 'tibc',
  'iron bind.cap.(tibc)': 'tibc',

  // Thyroid - additional aliases
  't3 uptake': 't3Uptake',
  't4 (thyroxine), total': 'totalT4',
  't4, total': 'totalT4',
  'thyroxine, total': 'totalT4',
  't4 thyroxine total': 'totalT4',
  'free t4 index (t7)': 'freeT4Index',
  'free t4 index': 'freeT4Index',
  't7': 'freeT4Index',

  // Testosterone - additional aliases
  'testosterone, total, ms': 'totalTestosterone',
  'testosterone total ms': 'totalTestosterone',
  'testosterone, free': 'freeTestosterone',
  'testosterone, bioavailable': 'bioavailableTestosterone',
  'bioavailable testosterone': 'bioavailableTestosterone',

  // Lipid ratios from lab
  'chol/hdlc ratio': 'tcHdlRatio',
  'cholesterol/hdl ratio': 'tcHdlRatio',
  'ldl/hdl ratio': 'ldlHdlRatio',
  'non hdl cholesterol': 'nonHdlC',
  'non-hdl cholesterol': 'nonHdlC',
  'non hdl-c': 'nonHdlC',

  // Metabolic - additional aliases
  'urea nitrogen (bun)': 'bun',
  'protein, total': 'totalProtein',
  'protein total': 'totalProtein',
  'albumin/globulin ratio': 'agRatio',
  'a/g ratio': 'agRatio',
  'ag ratio': 'agRatio',
  'eag (mg/dl)': 'eagMgDl',
  'eag mg/dl': 'eagMgDl',
  'eag (mmol/l)': 'eagMmolL',
  'eag mmol/l': 'eagMmolL',

  // Liver - additional aliases
  'bilirubin, direct': 'directBilirubin',
  'direct bilirubin': 'directBilirubin',
  'bilirubin, indirect': 'indirectBilirubin',
  'indirect bilirubin': 'indirectBilirubin',

  // Hormones - additional aliases
  'dhea sulfate': 'dheas',
  'dhea-sulfate': 'dheas',
  'cortisol, total': 'cortisolAm',
  'cortisol total': 'cortisolAm',

  // WBC Differential - absolute count variations
  'absolute eosinophils': 'eosinophils',
  'eosinophils absolute': 'eosinophils',
  'absolute basophils': 'basophils',
  'basophils absolute': 'basophils',
  'neutrophils (absolute)': 'neutrophils',
  'lymphocytes (absolute)': 'lymphocytes',
  'monocytes (absolute)': 'monocytes',
};

/**
 * Normalize a biomarker name to our standard ID
 */
const UNIT_GATED_GLUCOSE_ALIASES = new Set([
  'fasting blood sugar',
  'fasting blood glucose',
  'fasting plasma glucose',
  'blood glucose',
  'plasma glucose',
]);

function isGlucoseMgDl(unit: string): boolean {
  const compact = unit.toLowerCase().replace(/\s+/g, '');
  return compact === 'mg/dl' || compact === 'mgdl';
}

export function normalizeBiomarkerName(name: string, unit?: string): string {
  const normalized = name.toLowerCase().trim();
  const mapped = NAME_TO_ID[normalized] ?? normalized.replace(/[^a-z0-9]/g, '_');
  if (
    mapped === 'glucose' &&
    UNIT_GATED_GLUCOSE_ALIASES.has(normalized) &&
    unit !== undefined &&
    !isGlucoseMgDl(unit)
  ) {
    return normalized.replace(/[^a-z0-9]/g, '_');
  }
  return mapped;
}

/**
 * Promote cached fasting-glucose aliases to the glucose id and refresh
 * derived markers when that remap changes the glucose input.
 */
function isUrineGlucoseCacheRow(marker: CachedBiomarker): boolean {
  const name = marker.name.toLowerCase();
  const category = marker.category?.toLowerCase() ?? '';
  return (
    name.includes('urine') ||
    name.includes('urinalysis') ||
    category.includes('urine') ||
    category.includes('urinalysis')
  );
}

function glucoseCacheRank(marker: CachedBiomarker, canonical: boolean): number {
  if (isUrineGlucoseCacheRow(marker) || !isGlucoseMgDl(marker.unit)) return 0;
  return canonical ? 2 : 1;
}

function displacedGlucoseId(marker: CachedBiomarker): string {
  if (marker.id !== 'glucose') return marker.id;
  const fallback = marker.name.toLowerCase().trim().replace(/[^a-z0-9]/g, '_') || 'glucose';
  if (isUrineGlucoseCacheRow(marker)) return fallback === 'glucose' ? 'urine_glucose' : fallback;
  if (!isGlucoseMgDl(marker.unit)) {
    const unit = marker.unit.toLowerCase().replace(/[^a-z0-9]/g, '_') || 'unit';
    return `glucose_${unit}`;
  }
  return fallback === 'glucose' ? 'glucose_alternate' : fallback;
}

function retainDisplacedGlucose(
  measured: CachedBiomarker[],
  seenIds: Set<string>,
  displaced: CachedBiomarker
): void {
  const id = displacedGlucoseId(displaced);
  if (id === 'glucose' || seenIds.has(id)) return;
  seenIds.add(id);
  measured.push({ ...displaced, id });
}

export function canonicalizeCachedBiomarkers(biomarkers: CachedBiomarker[]): CachedBiomarker[] {
  let remappedGlucose = false;
  const measured: CachedBiomarker[] = [];
  const seenIds = new Set<string>();
  let keptGlucoseCanonical = false;
  let keptGlucoseSource: CachedBiomarker | undefined;

  for (const biomarker of biomarkers) {
    if (biomarker.source === 'calculated') continue;
    const remappedId = normalizeBiomarkerName(biomarker.name, biomarker.unit);
    const wasCanonicalGlucose = biomarker.id === 'glucose';
    const next =
      remappedId === 'glucose' && biomarker.id !== 'glucose'
        ? { ...biomarker, id: 'glucose' }
        : biomarker;
    if (next.id === 'glucose' && biomarker.id !== 'glucose') remappedGlucose = true;

    if (next.id === 'glucose' && seenIds.has('glucose')) {
      const index = measured.findIndex((marker) => marker.id === 'glucose');
      const current = index >= 0 ? measured[index] : undefined;
      if (
        current &&
        glucoseCacheRank(next, wasCanonicalGlucose) > glucoseCacheRank(current, keptGlucoseCanonical)
      ) {
        if (keptGlucoseSource) retainDisplacedGlucose(measured, seenIds, keptGlucoseSource);
        measured[index] = next;
        keptGlucoseCanonical = wasCanonicalGlucose;
        keptGlucoseSource = biomarker;
      } else {
        retainDisplacedGlucose(measured, seenIds, biomarker);
      }
      continue;
    }

    if (seenIds.has(next.id)) continue;
    seenIds.add(next.id);
    measured.push(next);
    if (next.id === 'glucose') {
      keptGlucoseCanonical = wasCanonicalGlucose;
      keptGlucoseSource = biomarker;
    }
  }

  if (!remappedGlucose) return biomarkers;

  const rawValues: Record<string, number> = {};
  for (const marker of measured) {
    rawValues[marker.id] = marker.value;
  }

  const calculated = calculateDerivedBiomarkers(rawValues).map((marker) => ({
    id: marker.id,
    name: marker.name,
    value: marker.value,
    unit: marker.unit,
    source: 'calculated' as const,
    category: 'Calculated',
  }));

  return [...measured, ...calculated.filter((marker) => !seenIds.has(marker.id))];
}

/**
 * Get display name for a biomarker ID
 */
export function getDisplayName(id: string, originalName: string): string {
  const ref = BIOMARKER_REFERENCES[id];
  return ref?.name ?? originalName;
}

/**
 * Ensure cache directory exists
 */
function ensureCacheDir(): void {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

/**
 * Read biomarker cache from file
 */
export function readCache(): BiomarkerCache | null {
  try {
    if (!fs.existsSync(CACHE_FILE)) {
      return null;
    }
    const data = fs.readFileSync(CACHE_FILE, 'utf-8');
    const cache = JSON.parse(data) as BiomarkerCache;

    // Validate cache has meaningful data (at least 10 biomarkers)
    if (!cache.biomarkers || cache.biomarkers.length < 10) {
      console.log(
        `[Cache] Biomarker cache has only ${cache.biomarkers?.length ?? 0} items, ignoring`
      );
      return null;
    }

    return {
      ...cache,
      biomarkers: canonicalizeCachedBiomarkers(cache.biomarkers),
    };
  } catch (error) {
    console.error('[Cache] Error reading cache:', error);
    return null;
  }
}

/**
 * Write biomarker cache to file
 */
export function writeCache(cache: BiomarkerCache): void {
  try {
    ensureCacheDir();
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
    console.log(`[Cache] Saved ${cache.biomarkers.length} biomarkers to cache`);
  } catch (error) {
    console.error('[Cache] Error writing cache:', error);
    throw error;
  }
}

/**
 * Clear the cache
 */
export function clearCache(): void {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      fs.unlinkSync(CACHE_FILE);
      console.log('[Cache] Cache cleared');
    }
  } catch (error) {
    console.error('[Cache] Error clearing cache:', error);
  }
}

/**
 * Check if cache exists and is valid
 */
export function isCacheValid(): boolean {
  const cache = readCache();
  return cache !== null && cache.biomarkers.length > 0;
}

/**
 * Check if cached biomarkers match current file hash
 */
export function isBiomarkerCacheValid(currentHash: string): boolean {
  const cache = readCache();
  return cache !== null && cache.sourceHash === currentHash && cache.biomarkers.length > 0;
}
