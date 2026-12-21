/**
 * Formats a numeric count with a guaranteed single space and proper singular/plural label,
 * returning one indivisible string so layout containers never collapse whitespace between
 * numbers and words (e.g. "1 photo", "2 photos", "1 plan", "10 plans", "1 item").
 */
export function formatCount(count: number, singular: string, plural?: string): string {
  const safeCount = Number.isFinite(count) ? count : 0;
  const word = safeCount === 1 ? singular : plural ?? `${singular}s`;
  return `${safeCount} ${word}`;
}
