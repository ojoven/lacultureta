import { z } from 'zod';

/** A source record left out of an import because its data is invalid, such as an end date before the start date. */
export interface SkippedRecord { record: string; title: string; reason: string; url?: string }

/**
 * Parses one source record. When that record is invalid, it is added to `skipped` and `undefined` is returned,
 * so one typo in an organiser's system does not stop the whole source.
 */
export function parseRecord<T>(skipped: SkippedRecord[], record: Omit<SkippedRecord, 'reason'>, parse: () => T): T | undefined {
  try { return parse(); } catch (error) {
    const reason = error instanceof z.ZodError ? 'Unexpected format: ' + error.issues.slice(0, 2).map(issue => `${issue.path.join('.') || 'record'} ${issue.message}`).join('; ')
      : error instanceof Error ? error.message : String(error);
    skipped.push({ ...record, reason: reason.slice(0, 300) });
    return undefined;
  }
}

/**
 * Many invalid records at once usually mean that the source changed its format, not that it has a few typos.
 * Then the import stops, and the previous records stay active.
 */
export function assertFewSkipped(source: string, accepted: number, skipped: SkippedRecord[]) {
  if (skipped.length > Math.max(3, accepted * 0.1)) throw new Error(`${source} has ${skipped.length} invalid records (first: ${skipped[0].reason}); keeping previous records`);
}

/** Both language pages of a source list the same record, so it is reported once. */
export function uniqueSkipped(skipped: SkippedRecord[]) {
  const unique = new Map<string, SkippedRecord>();
  for (const item of skipped) if (!unique.has(item.record + '|' + item.reason)) unique.set(item.record + '|' + item.reason, item);
  return [...unique.values()];
}

export function checkDateRange(startDate: string, endDate: string) {
  if (endDate < startDate) throw new Error(`End date ${endDate} is before start date ${startDate}`);
}
