// Existing optional-field editors distinguish an explicit undefined from an
// omitted field. Keep that distinction across the JSON request boundary.
const undefinedKey = "$goalUndefined";

export function encodeGoalOperation(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry === undefined ? { [undefinedKey]: true } : entry,
  );
}

export function decodeGoalOperation(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decodeGoalOperation);
  if (value === null || typeof value !== "object") return value;
  const entries = Object.entries(value);
  if (entries.length === 1 && entries[0][0] === undefinedKey && entries[0][1] === true) {
    return undefined;
  }
  return Object.fromEntries(entries.map(([key, entry]) => [key, decodeGoalOperation(entry)]));
}
