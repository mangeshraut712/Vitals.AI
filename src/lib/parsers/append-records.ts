// Exports may split a series across files. Avoid spreading large sample
// arrays into push(), which can exceed the runtime's argument limit.
export function appendRecords<T>(target: T[], records: readonly T[]): number {
  for (const record of records) target.push(record);
  return records.length;
}
