export const UNIT_GATED_GLUCOSE_ALIASES = new Set([
  'glucose, fasting',
  'fasting glucose',
  'glucose, serum',
  'fasting blood sugar',
  'fasting blood glucose',
  'fasting plasma glucose',
  'blood glucose',
  'plasma glucose',
]);

export function isGlucoseMgDl(unit: string): boolean {
  const compact = unit.toLowerCase().replace(/\s+/g, '');
  return compact === 'mg/dl' || compact === 'mgdl';
}

export function isUnitGatedGlucoseAlias(name: string): boolean {
  return UNIT_GATED_GLUCOSE_ALIASES.has(name.toLowerCase().trim());
}
