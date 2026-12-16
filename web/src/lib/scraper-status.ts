import { db } from './db';
import { madridToday } from './dates';
import type { SkippedRecord } from './scrapers/skipped';

/** The importers, in the order scripts/scrape.ts runs them. An optional importer appears once it has run: it needs credentials. */
export const importers: readonly { source: string; name: string; url: string; optional?: boolean }[] = [
  { source: 'donostia-kultura', name: 'Donostia Kultura', url: 'https://www.donostiakultura.eus/es/agenda' },
  { source: 'tabakalera', name: 'Tabakalera', url: 'https://www.tabakalera.eus/es/agenda-cultural-san-sebastian/' },
  { source: 'fever', name: 'Fever', url: 'https://feverup.com/es/san-sebastian', optional: true },
  { source: 'kulturklik', name: 'Kulturklik (other organisers)', url: 'https://opendata.euskadi.eus/api-culture/?api=culture_events' },
];

/** Same limit as /api/health: older data means that imports have stopped. */
export const STALE_HOURS = 36;
/** TimeoutStartSec in ops/lacultureta-scrape.service. A run still marked as running after this was stopped. */
const RUN_LIMIT_MINUTES = 15;
const HISTORY = 12;

export type ImporterState = 'ok' | 'warning' | 'stale' | 'failing' | 'never';
const severity: ImporterState[] = ['ok', 'warning', 'stale', 'failing', 'never'];
export interface ImportRunSummary {
  id: number; startedAt: string; finishedAt: string | null;
  status: 'success' | 'failed' | 'running' | 'interrupted'; events: number; error: string | null; skipped: SkippedRecord[];
}
export interface ImporterStatus {
  source: string; name: string; url: string; state: ImporterState;
  lastRun?: ImportRunSummary; lastSuccess?: ImportRunSummary;
  /** Start of the first failed run after the last success. */
  failingSince?: string; failedRuns: number;
  /** Upcoming events that this importer currently supplies. An event can come from more than one importer. */
  upcomingEvents: number; runs: ImportRunSummary[];
}
/** A duplicate that an import merged into another event. `id` is the removed ID; it still leads to `eventId`. */
export interface MergeSummary { id: string; eventId: string; title: string; reason: string; mergedAt: string }
export interface ScraperStatus {
  checkedAt: string; state: ImporterState; upcomingEvents: number; nextImport: string; importers: ImporterStatus[];
  merges: { lastWeek: number; recent: MergeSummary[] };
}

type RunRow = { id: number; started_at: string; finished_at: string | null; status: string; event_count: number; error: string | null; skipped: string | null };
function summary(row: RunRow, now: Date): ImportRunSummary {
  let skipped: SkippedRecord[] = [];
  try { const list = JSON.parse(row.skipped || '[]'); if (Array.isArray(list)) skipped = list; } catch {}
  const stopped = row.status === 'running' && now.getTime() - Date.parse(row.started_at) > RUN_LIMIT_MINUTES * 60000;
  return { id: row.id, startedAt: row.started_at, finishedAt: row.finished_at, status: stopped ? 'interrupted' : row.status as ImportRunSummary['status'],
    events: row.event_count, error: stopped ? 'The import did not finish. It was probably stopped by its time limit or a restart.' : row.error, skipped };
}

/** Imports start at 00:15, 06:15, 12:15 and 18:15 UTC (ops/lacultureta-scrape.timer), up to two minutes late. */
export function nextImport(now: Date) {
  for (let hours = 0; hours <= 24; hours += 6) {
    const slot = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hours, 15));
    if (slot > now) return slot.toISOString();
  }
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 15)).toISOString();
}

export function scraperStatus(now = new Date()): ScraperStatus {
  const database = db(), today = madridToday(now);
  const recent = database.prepare('SELECT id,started_at,finished_at,status,event_count,error,skipped FROM scraper_runs WHERE source=? ORDER BY id DESC LIMIT ?');
  const success = database.prepare("SELECT id,started_at,finished_at,status,event_count,error,skipped FROM scraper_runs WHERE source=? AND status='success' ORDER BY id DESC LIMIT 1");
  const failures = database.prepare("SELECT COUNT(*) AS count,MIN(started_at) AS since FROM scraper_runs WHERE source=? AND id>? AND status<>'success' AND finished_at IS NOT NULL");
  const supplied = database.prepare('SELECT COUNT(DISTINCT o.event_id) AS count FROM event_origins o JOIN events e ON e.id=o.event_id WHERE o.source=? AND o.active=1 AND e.end_date>=?');
  const hasRuns = database.prepare('SELECT 1 FROM scraper_runs WHERE source=? LIMIT 1');
  const list = importers.filter(item => !item.optional || hasRuns.get(item.source)).map(({ source, name, url }): ImporterStatus => {
    const runs = (recent.all(source, HISTORY) as RunRow[]).map(row => summary(row, now));
    const lastSuccessRow = success.get(source) as RunRow | undefined, lastSuccess = lastSuccessRow && summary(lastSuccessRow, now);
    const lastRun = runs.find(run => run.status !== 'running');
    const failed = failures.get(source, lastSuccess?.id || 0) as { count: number; since: string | null };
    const age = lastSuccess?.finishedAt ? now.getTime() - Date.parse(lastSuccess.finishedAt) : Infinity;
    const state: ImporterState = !runs.length ? 'never' : lastRun && lastRun.status !== 'success' ? 'failing'
      : age > STALE_HOURS * 3600000 ? 'stale' : lastRun?.skipped.length ? 'warning' : 'ok';
    return { source, name, url, state, lastRun, lastSuccess, failedRuns: failed.count, failingSince: failed.count ? failed.since || undefined : undefined,
      upcomingEvents: (supplied.get(source, today) as { count: number }).count, runs };
  });
  const { count } = database.prepare('SELECT COUNT(*) AS count FROM events WHERE end_date>=?').get(today) as { count: number };
  const state = list.reduce<ImporterState>((worst, item) => severity.indexOf(item.state) > severity.indexOf(worst) ? item.state : worst, 'ok');
  const merged = database.prepare(`SELECT a.id,a.event_id AS eventId,COALESCE(t.title,'') AS title,a.reason,a.merged_at AS mergedAt FROM event_aliases a
    LEFT JOIN event_translations t ON t.event_id=a.event_id AND t.language='es' ORDER BY a.merged_at DESC,a.id LIMIT 10`).all() as MergeSummary[];
  const lastWeek = (database.prepare('SELECT COUNT(*) AS count FROM event_aliases WHERE merged_at>=?').get(new Date(now.getTime() - 7 * 86400000).toISOString()) as { count: number }).count;
  return { checkedAt: now.toISOString(), state, upcomingEvents: count, nextImport: nextImport(now), importers: list, merges: { lastWeek, recent: merged } };
}
