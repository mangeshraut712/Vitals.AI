// A later export can include earlier records. Keep the highest number of
// occurrences of each complete parsed row in any one file. A timestamp alone
// cannot distinguish separate sessions or journal questions.
export function combinePartitions<T>(parts: T[][], keyOf: (row: T) => string = row => JSON.stringify(row)): T[] {
  if (parts.length <= 1) return parts[0] ?? [];

  const combined: T[] = [];
  const retained = new Map<string, number>();
  for (const part of parts) {
    const occurrences = new Map<string, number>();
    for (const record of part) {
      const key = keyOf(record);
      const count = (occurrences.get(key) ?? 0) + 1;
      occurrences.set(key, count);
      if (count > (retained.get(key) ?? 0)) {
        retained.set(key, count);
        combined.push(record);
      }
    }
  }
  return combined;
}
