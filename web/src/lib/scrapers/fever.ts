import { z } from 'zod';
import type { Category, EventTranslation } from '../types';
import type { DirectEvent } from './direct';
import { cleanText, safeUrl } from './kulturklik';
import { assertFewSkipped, checkDateRange, parseRecord, uniqueSkipped, type SkippedRecord } from './skipped';

/**
 * Fever (ticket seller, organiser of the Candlelight concerts) through its official MCP server:
 * https://developer.feverup.com. The import needs machine-to-machine credentials, which Fever sends on request
 * (data-ai@feverup.com), in FEVER_CLIENT_ID and FEVER_CLIENT_SECRET. Without them, scripts/scrape.ts skips Fever.
 */
const API = 'https://data-search.apigw.feverup.com';
const USER_AGENT = 'LaCultureta/2.0 (+https://lacultureta.com)';
/**
 * Fever's own "San Sebastián" city also lists events in Bilbao, Logroño and Pamplona. So the search uses the
 * coordinates of Donostia, and the import keeps only events whose location names the city.
 */
const DONOSTIA = { latitude: 43.3183, longitude: -1.9812, radius: 12_000 };
const DAYS = 120, WINDOW_DAYS = 7, PAGE_SIZE = 99, MAX_PAGES = 10;
/** Fever returns at most three sessions of an event for each search, so the import searches one week at a time. */
const windows = (now: Date) => Array.from({ length: Math.ceil(DAYS / WINDOW_DAYS) }, (_, index) => ({
  start: new Date(now.getTime() + index * WINDOW_DAYS * 86_400_000).toISOString(),
  end: new Date(now.getTime() + (index + 1) * WINDOW_DAYS * 86_400_000 - 1000).toISOString(),
}));
/** An event with sessions on more days than this, such as an exhibition, is shown once, from its first day to its last. */
const MAX_DAILY_EVENTS = 6;
/** Fever also sells gift cards, tours, games and sport. La Cultureta is a cultural agenda. */
const NOT_CULTURAL = /tarjeta regalo|gift card|juego de exploraci|exploration game|visita guiada|guided tour|free tour|\btour\b|escape room|supercopa|\bpartido\b/i;

export function feverCredentials(env: Record<string, string | undefined> = process.env) {
  const id = env.FEVER_CLIENT_ID?.trim(), secret = env.FEVER_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : undefined;
}

const eventSchema = z.object({
  id: z.union([z.number().int(), z.string().regex(/^\d{1,20}$/)]).transform(String),
  name: z.string().min(1), url: z.string().url(),
  cover_image_url: z.string().optional(), price: z.string().optional(), location: z.string().default(''),
  session_start_times: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)).default([]),
  timezone: z.string().optional(), description: z.string().optional(),
  keywords: z.unknown().optional(), music_genres: z.unknown().optional(),
}).catchall(z.unknown());
export type FeverEvent = z.infer<typeof eventSchema>;
type Raw = { id?: unknown; name?: unknown; url?: unknown };

/** "Aquarium Donostia - San Sebastián, San Sebastián": the venue, then the city. */
export function feverPlace(location: string) {
  const parts = location.split(',').map(part => part.trim()).filter(Boolean);
  const city = parts.length > 1 ? parts.slice(1).join(', ') : location;
  return { place: parts.length > 1 ? parts[0] : location, inDonostia: /donostia|san sebasti/i.test(city) };
}
const words = (value: unknown) => Array.isArray(value) ? value.filter(item => typeof item === 'string').join(' ') : typeof value === 'string' ? value : '';
export function feverCategory(event: Pick<FeverEvent, 'name' | 'keywords' | 'music_genres'>): Category {
  const text = `${event.name} ${words(event.keywords)} ${words(event.music_genres)}`;
  if (/candlelight|concierto|concert|tributo|tribute|jazz|orquesta|orchestra|ópera|opera\b|piano|cuarteto|quartet/i.test(text)) return 'music';
  if (/ballet|danza|dance|teatro|theatre|theater|musical|comedia|comedy|monólogo|stand.?up|impro|jury experience|circo|magia/i.test(text)) return 'theatre';
  if (/exposici|exhibition|museo|museum|inmersiv|immersive/i.test(text)) return 'art';
  if (/\bcine\b|película|\bfilm|movie/i.test(text)) return 'cinema';
  if (/taller|workshop|\bclase\b|\bcurso\b/i.test(text)) return 'workshops';
  return 'other';
}
/** Kulturklik links Fever events as https://feverup.com/m/<id>. The same form lets the merge find those records. */
const canonicalUrl = (url: string) => { const plan = url.match(/feverup\.com\/(?:[a-z]{2}\/)?m\/(\d+)/)?.[1]; return plan ? `https://feverup.com/m/${plan}` : url; };

/** One event for each day with sessions, as Kulturklik lists them, or one event for a long run of days. */
export function feverEvents(event: FeverEvent, sessions: string[]): DirectEvent[] {
  if (NOT_CULTURAL.test(event.name)) return [];
  const { place, inDonostia } = feverPlace(cleanText(event.location));
  if (!inDonostia) return [];
  if (event.timezone && event.timezone !== 'Europe/Madrid') throw new Error(`Unexpected time zone ${event.timezone}`);
  const byDay = new Map<string, Set<string>>();
  for (const session of sessions) {
    const day = session.slice(0, 10), time = session.slice(11, 16);
    if (Number.isNaN(Date.parse(day))) throw new Error(`Invalid session ${session}`);
    byDay.set(day, (byDay.get(day) || new Set()).add(time));
  }
  const days = [...byDay.keys()].sort();
  if (!days.length) return [];
  const url = canonicalUrl(event.url);
  const translation = (hours: string): EventTranslation => ({
    title: cleanText(event.name), description: cleanText(event.description), place, price: cleanText(event.price), hours,
    url, ticketUrl: safeUrl(event.url),
  });
  const base = { source: 'fever' as const, category: feverCategory(event), image: safeUrl(event.cover_image_url), eventLanguage: '',
    originUrl: url, cancelled: false, translatedLanguages: ['es' as const] };
  if (days.length > MAX_DAILY_EVENTS) {
    const start = days[0], end = days.at(-1)!;
    checkDateRange(start, end);
    const text = translation('');
    return [{ ...base, id: `fv-${event.id}`, externalId: event.id, originKey: event.id, startDate: start, endDate: end, translations: { es: text, eu: text } }];
  }
  return days.map(day => {
    const text = translation([...byDay.get(day)!].sort().join(' + '));
    const key = `${event.id}-${day}`;
    return { ...base, id: `fv-${event.id}-${day.replaceAll('-', '')}`, externalId: key, originKey: key, startDate: day, endDate: day, translations: { es: text, eu: text } };
  });
}

/** The few MCP messages the import needs, over Streamable HTTP. Fever may answer with JSON or with an event stream. */
class FeverClient {
  private session?: string; private version = '2025-06-18'; private next = 0;
  constructor(private token: string, private fetcher: typeof fetch) {}
  private async send(method: string, params: object, notification = false) {
    const id = ++this.next;
    const response = await this.fetcher(`${API}/mcp/`, {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${this.token}`,
        'MCP-Protocol-Version': this.version, 'User-Agent': USER_AGENT, ...(this.session ? { 'Mcp-Session-Id': this.session } : {}) },
      body: JSON.stringify(notification ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id, method, params }),
    });
    if (!response.ok) throw new Error(`Fever answered ${response.status} to ${method}`);
    this.session = response.headers.get('mcp-session-id') || this.session;
    const body = await response.text();
    if (notification) return undefined;
    const messages = (response.headers.get('content-type') || '').includes('text/event-stream')
      ? body.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => JSON.parse(line.slice(5)))
      : [JSON.parse(body)];
    const message = messages.find(item => item?.id === id);
    if (!message) throw new Error(`Fever sent no answer to ${method}`);
    if (message.error) throw new Error(`Fever: ${String(message.error.message).slice(0, 200)}`);
    return message.result as Record<string, unknown>;
  }
  async connect() {
    const result = await this.send('initialize', { protocolVersion: this.version, capabilities: {}, clientInfo: { name: 'lacultureta-importer', version: '1.0.0' } });
    if (typeof result?.protocolVersion === 'string') this.version = result.protocolVersion;
    await this.send('notifications/initialized', {}, true);
  }
  async call(name: string, args: object) {
    const result = await this.send('tools/call', { name, arguments: args }) as { isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] };
    const text = result.content?.find(item => item.type === 'text')?.text;
    if (result.isError) throw new Error(`Fever ${name}: ${(text || 'error').slice(0, 200)}`);
    const data = (result.structuredContent ?? (text ? JSON.parse(text) : {})) as Record<string, unknown>;
    // Some servers wrap a tool's answer in { result }.
    return (data.result && typeof data.result === 'object' ? data.result : data) as Record<string, unknown>;
  }
}

async function accessToken(credentials: { id: string; secret: string }, fetcher: typeof fetch) {
  const response = await fetcher(`${API}/token`, {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: credentials.id, client_secret: credentials.secret }),
  });
  if (!response.ok) throw new Error(`Fever refused the credentials (${response.status})`);
  const { access_token: token } = await response.json() as { access_token?: string };
  if (!token) throw new Error('Fever sent no access token');
  return token;
}

/**
 * Fever's events in Donostia for the next four months. Fever's tokens last about a day, and asking again while one is
 * valid returns the same token, so each import asks for one.
 */
export async function fetchFeverEvents(skipped: SkippedRecord[] = [], options: { fetcher?: typeof fetch; now?: Date; credentials?: { id: string; secret: string } } = {}) {
  const credentials = options.credentials || feverCredentials();
  if (!credentials) throw new Error('FEVER_CLIENT_ID and FEVER_CLIENT_SECRET are not set');
  const fetcher = options.fetcher || fetch;
  const client = new FeverClient(await accessToken(credentials, fetcher), fetcher);
  await client.connect();
  const found = new Map<string, { raw: unknown; sessions: Set<string> }>();
  for (const window of windows(options.now || new Date())) {
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await client.call('search_events', { ...DONOSTIA, locale: 'es', page, page_size: PAGE_SIZE, start_datetime: window.start, end_datetime: window.end, include_description: true, sort_by: 'closest_session' });
      const results = data.results ?? data.events;
      if (!Array.isArray(results)) throw new Error('Unexpected answer from Fever search_events');
      for (const raw of results as Raw[]) {
        const id = String(raw?.id ?? '');
        const entry = found.get(id) || { raw, sessions: new Set<string>() };
        const times = (raw as { session_start_times?: unknown }).session_start_times;
        if (Array.isArray(times)) for (const time of times) if (typeof time === 'string') entry.sessions.add(time);
        found.set(id, entry);
      }
      if (!data.next || results.length < PAGE_SIZE) break;
      if (page === MAX_PAGES - 1) throw new Error('Too many Fever pages; refusing an incomplete import');
    }
  }
  const events: DirectEvent[] = [], invalid: SkippedRecord[] = [];
  for (const { raw, sessions } of found.values()) {
    const record = raw as Raw;
    const parsed = parseRecord(invalid, { record: String(record?.id ?? '?'), title: cleanText(record?.name), url: typeof record?.url === 'string' ? record.url : undefined },
      () => feverEvents(eventSchema.parse(raw), [...sessions]));
    if (parsed) events.push(...parsed);
  }
  skipped.push(...uniqueSkipped(invalid));
  assertFewSkipped('Fever', events.length, uniqueSkipped(invalid));
  return events;
}
