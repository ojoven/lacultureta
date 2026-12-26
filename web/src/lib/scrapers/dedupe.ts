import type Database from 'better-sqlite3';

/** A stored upcoming event, as the duplicate check sees it. */
export interface DedupeEvent {
  id: string; startDate: string; endDate: string; firstSeen: string;
  /** The Spanish and Basque titles. */
  titles: string[]; url: string; hours: string;
  /** Catalogue venue IDs. A place that is not in the catalogue has an `unresolved-` ID made from its text. */
  venues: string[];
  /** Organiser agendas, not Kulturklik, that list the event now. */
  directSources: string[];
}
export type DuplicateReason = 'same page and title' | 'same page and start time' | 'same title, start time and venue' | 'same title and long run';
/** `id` is merged into `survivor`. */
export interface Duplicate { id: string; survivor: string; reason: DuplicateReason }

const stopWords = new Set('a al and con da de del du e el en eta for la las los of on the to un una y'.split(' '));
function titleWords(title: string) {
  const text = title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\bsan sebastian\b/g, 'donostia');
  return new Set(text.split(/[^a-z0-9]+/).filter(word => word && !stopWords.has(word)));
}
/** When every word of one title is in the other, in either language, the number of words in the shorter title. Otherwise 0. */
function titleOverlap(a: DedupeEvent, b: DedupeEvent) {
  let best = 0;
  for (const first of a.titles.map(titleWords)) for (const second of b.titles.map(titleWords)) {
    const [small, large] = first.size <= second.size ? [first, second] : [second, first];
    const words = [...small];
    // One short word, such as "cine", says too little.
    if (words.every(word => large.has(word)) && (words.length > 1 || (words[0]?.length ?? 0) >= 5)) best = Math.max(best, words.length);
  }
  return best;
}
/** Minutes after midnight of the first time in the hours text. Tabakalera marks all-day records with 00:00, so 00:00 counts as unknown. */
function startMinutes(hours: string) {
  const time = hours.match(/\b(\d{1,2}):(\d{2})\b/);
  return (time ? Number(time[1]) * 60 + Number(time[2]) : 0) || undefined;
}
/** `near`: up to 30 minutes apart, as when one source gives the time the doors open. */
function timeRelation(a: DedupeEvent, b: DedupeEvent) {
  const first = startMinutes(a.hours), second = startMinutes(b.hours);
  if (first === undefined || second === undefined) return 'unknown';
  const gap = Math.abs(first - second);
  return gap === 0 ? 'same' : gap <= 30 ? 'near' : 'different';
}
const languageSegment = /^(es|eu|en|fr|eus|cas|[a-z]{2}_[a-z]{2})$/i;
const listingPage = /^(agenda|agenda-cultural-san-sebastian|agenda-kulturala-donostia|programacion|programazioa|eventos|ekitaldiak)$/;
/** The official page without language markers. A listing page, such as an agenda, names no single event, so it gives ''. */
export function pageKey(url: string) {
  try {
    const parsed = new URL(url);
    for (const key of [...parsed.searchParams.keys()]) if (/^(lang|language|idioma|utm_\w+)$/i.test(key)) parsed.searchParams.delete(key);
    parsed.searchParams.sort();
    const path = decodeURIComponent(parsed.pathname).split('/').filter(part => part && !languageSegment.test(part));
    const last = path[path.length - 1];
    if (!last || listingPage.test(last) || (path.length === 1 && /^index\.\w+$/.test(last) && !parsed.search)) return '';
    return parsed.hostname.replace(/^www\./, '') + '/' + path.join('/') + parsed.search;
  } catch { return ''; }
}
const days = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 86_400_000;
const reasons: DuplicateReason[] = ['same page and title', 'same page and start time', 'same title, start time and venue', 'same title and long run'];

/**
 * Pairs of stored events that are the same event, usually listed by two sources. Both must have the same dates and no conflicting venue or start time.
 * Two records from the same organiser agenda are never merged: an organiser lists separate sessions as separate records.
 */
export function findDuplicates(events: DedupeEvent[]): Duplicate[] {
  // A page that several events share on one day, or a whole series shares on many days, is not evidence on its own.
  const pages = new Map<string, Map<string, number>>();
  for (const event of events) {
    const key = pageKey(event.url);
    if (!key) continue;
    const dates = pages.get(key) ?? new Map<string, number>();
    dates.set(event.startDate, (dates.get(event.startDate) ?? 0) + 1);
    pages.set(key, dates);
  }
  function reasonFor(a: DedupeEvent, b: DedupeEvent): DuplicateReason | undefined {
    if (a.directSources.some(source => b.directSources.includes(source))) return;
    const knownA = a.venues.filter(venue => !venue.startsWith('unresolved-')), knownB = b.venues.filter(venue => !venue.startsWith('unresolved-'));
    if (knownA.length && knownB.length && !knownA.some(venue => knownB.includes(venue))) return;
    const time = timeRelation(a, b), title = titleOverlap(a, b);
    if (time === 'different') return;
    const page = pageKey(a.url), dates = pages.get(page);
    const samePage = !!page && page === pageKey(b.url) && (dates?.get(a.startDate) ?? 0) <= 2;
    if (samePage && title) return 'same page and title';
    if (samePage && time === 'same' && dates?.size === 1) return 'same page and start time';
    if (time === 'near') return;
    if (title && time === 'same' && a.venues.some(venue => b.venues.includes(venue))) return 'same title, start time and venue';
    if (title >= 3 && days(a.startDate, a.endDate) >= 7) return 'same title and long run';
  }
  const byDates = new Map<string, DedupeEvent[]>();
  for (const event of events) {
    const key = event.startDate + '|' + event.endDate;
    byDates.set(key, [...(byDates.get(key) ?? []), event]);
  }
  const pairs: { a: DedupeEvent; b: DedupeEvent; reason: DuplicateReason }[] = [];
  for (const group of byDates.values()) for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
    const reason = reasonFor(group[i], group[j]);
    if (reason) pairs.push({ a: group[i], b: group[j], reason });
  }
  pairs.sort((x, y) => reasons.indexOf(x.reason) - reasons.indexOf(y.reason));
  // Join pairs into groups, strongest evidence first. A group never holds two records of one organiser agenda.
  const groupOf = new Map<string, DedupeEvent[]>(), reasonOf = new Map<string, DuplicateReason>();
  for (const { a, b, reason } of pairs) {
    const first = groupOf.get(a.id) ?? [a], second = groupOf.get(b.id) ?? [b];
    if (first === second) continue;
    const sources = first.flatMap(event => event.directSources);
    if (second.some(event => event.directSources.some(source => sources.includes(source)))) continue;
    const joined = [...first, ...second];
    for (const event of joined) groupOf.set(event.id, joined);
    if (!reasonOf.has(a.id)) reasonOf.set(a.id, reason);
    if (!reasonOf.has(b.id)) reasonOf.set(b.id, reason);
  }
  const duplicates: Duplicate[] = [];
  for (const group of new Set(groupOf.values())) {
    // Keep an event that an organiser agenda lists, then the oldest one: its ID has been shared the longest.
    const [survivor, ...others] = [...group].sort((x, y) => Number(!x.directSources.length) - Number(!y.directSources.length) || x.firstSeen.localeCompare(y.firstSeen) || x.id.localeCompare(y.id));
    for (const event of others) duplicates.push({ id: event.id, survivor: survivor.id, reason: reasonOf.get(event.id)! });
  }
  return duplicates.sort((x, y) => x.id.localeCompare(y.id));
}

export function storedDedupeEvents(database: Database.Database, today: string): DedupeEvent[] {
  const rows = database.prepare(`SELECT e.id,e.start_date AS startDate,e.end_date AS endDate,COALESCE(f.first_seen_at,e.updated_at) AS firstSeen,
    es.title AS esTitle,eu.title AS euTitle,es.url,es.hours,
    (SELECT group_concat(v.venue_id) FROM event_venues v WHERE v.event_id=e.id) AS venues,
    (SELECT group_concat(DISTINCT o.source) FROM event_origins o WHERE o.event_id=e.id AND o.active=1 AND o.source<>'kulturklik') AS directSources
    FROM events e JOIN event_translations es ON es.event_id=e.id AND es.language='es' JOIN event_translations eu ON eu.event_id=e.id AND eu.language='eu'
    LEFT JOIN event_first_seen f ON f.event_id=e.id WHERE e.end_date>=?`).all(today) as (Omit<DedupeEvent, 'titles' | 'venues' | 'directSources'> & { esTitle: string; euTitle: string; venues: string | null; directSources: string | null })[];
  return rows.map(({ esTitle, euTitle, venues, directSources, ...row }) => ({ ...row, titles: [esTitle, euTitle], venues: venues ? venues.split(',') : [], directSources: directSources ? directSources.split(',') : [] }));
}

/**
 * Merges each duplicate into its survivor. The survivor takes the duplicate's source records, fills its empty fields from it,
 * and keeps the earlier first-seen time. The duplicate's ID stays as an alias, so saved plans and shared links still work.
 */
export function mergeDuplicates(database: Database.Database, duplicates: Duplicate[], now = new Date().toISOString()) {
  database.transaction(() => {
    for (const { id, survivor, reason } of duplicates) {
      const ids = { id, survivor };
      database.prepare(`UPDATE events SET image=CASE WHEN image='' THEN (SELECT image FROM events WHERE id=@id) ELSE image END,
        event_language=CASE WHEN event_language='' THEN (SELECT event_language FROM events WHERE id=@id) ELSE event_language END WHERE id=@survivor`).run(ids);
      for (const field of ['description', 'place', 'price', 'hours', 'ticket_url']) database.prepare(`UPDATE event_translations
        SET ${field}=COALESCE((SELECT d.${field} FROM event_translations d WHERE d.event_id=@id AND d.language=event_translations.language),'')
        WHERE event_id=@survivor AND ${field}=''`).run(ids);
      database.prepare('UPDATE event_origins SET event_id=@survivor WHERE event_id=@id').run(ids);
      database.prepare(`UPDATE event_first_seen SET first_seen_at=MIN(first_seen_at,COALESCE((SELECT first_seen_at FROM event_first_seen WHERE event_id=@id),first_seen_at))
        WHERE event_id=@survivor`).run(ids);
      database.prepare(`INSERT INTO event_family_labels SELECT @survivor,family FROM event_family_labels WHERE event_id=@id
        ON CONFLICT(event_id) DO UPDATE SET family=MAX(family,excluded.family)`).run(ids);
      database.prepare('UPDATE event_aliases SET event_id=@survivor WHERE event_id=@id').run(ids);
      database.prepare(`INSERT INTO event_aliases(id,event_id,reason,merged_at) VALUES (@id,@survivor,@reason,@now)
        ON CONFLICT(id) DO UPDATE SET event_id=excluded.event_id,reason=excluded.reason,merged_at=excluded.merged_at`).run({ ...ids, reason, now });
      // This also removes the duplicate's saved-plan notification state. It starts again from the survivor, so the merge is not announced as a change.
      database.prepare('DELETE FROM events WHERE id=@id').run(ids);
    }
    // An ID that is an event again is no longer an alias.
    database.prepare('DELETE FROM event_aliases WHERE id IN (SELECT id FROM events)').run();
  })();
}

export function deduplicateStoredEvents(database: Database.Database, today: string, apply = true) {
  const duplicates = findDuplicates(storedDedupeEvents(database, today));
  if (apply && duplicates.length) mergeDuplicates(database, duplicates);
  return duplicates;
}
