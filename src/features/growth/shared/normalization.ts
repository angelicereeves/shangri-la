/**
 * Normalizes searchable text without modifying the
 * authoritative display value.
 *
 * NFC preserves canonical Unicode equivalence.
 * Case conversion is independent of the user's locale.
 */
export function normalizeGrowthText(
  value: string,
): string {
  return value
    .trim()
    .normalize("NFC")
    .toLowerCase()
    .normalize("NFC");
}
