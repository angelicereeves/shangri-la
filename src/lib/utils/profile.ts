export function getInitials(
  name: string,
  fallback = "SL"
): string {
  const cleanedName = name.trim();

  if (!cleanedName) {
    return fallback;
  }

  const parts = cleanedName
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 1) {
    return Array.from(parts[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  }

  return (
    Array.from(parts[0])[0] +
    Array.from(parts[parts.length - 1])[0]
  ).toUpperCase();
}