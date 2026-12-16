import { test, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fixtures from './fixtures/events.json';
import { db, storeEvents } from '../src/lib/db';
import { parseItem } from '../src/lib/scrapers/kulturklik';
import { listEvents, querySchema } from '../src/lib/events';
import { madridToday, addDays } from '../src/lib/dates';
import { neighbourhoodIds } from '../src/lib/neighbourhoods';
import { readableAddress } from '../src/lib/mcp';
import { cleanText, clientName, rybbitPayload } from '../src/lib/mcp-analytics';
import { POST } from '../src/app/mcp/route';
import { categories, type ImportedEvent } from '../src/lib/types';

const folder = mkdtempSync(join(tmpdir(), 'lacultureta-mcp-'));
process.env.DATABASE_PATH = join(folder, 'mcp.sqlite');
after(() => { db().close(); rmSync(folder, { recursive: true, force: true }); });
const today = madridToday();
function event(n: number, values: Partial<ImportedEvent>, texts: Partial<ImportedEvent['translations']['es']>) {
  const item = parseItem(fixtures[0]);
  Object.assign(item, { id: `kk-990${n}`, externalId: `990${n}`, source: 'kulturklik', category: 'music', startDate: today, endDate: today }, values);
  for (const lang of ['es', 'eu'] as const) Object.assign(item.translations[lang], { title: `Plan ${n}`, description: 'Cultura', place: 'Kursaal', price: '12 €', hours: '19:30', ticketUrl: '' }, texts);
  return item;
}
storeEvents([
  event(1, {}, { title: 'Concierto de Jazz y Música', ticketUrl: 'https://tickets.example/1' }),
  event(2, { source: 'tabakalera', category: 'cinema', startDate: addDays(today, 1), endDate: addDays(today, 1) }, { title: 'Buddy Buddy', place: 'Sala 1', price: 'Gratis' }),
  event(3, { startDate: addDays(today, 40), endDate: addDays(today, 40) }, { title: 'Taller familiar', description: 'Teatro infantil para toda la familia. ' + 'Palabra '.repeat(80), place: 'Un sitio nuevo', price: '', hours: '' }),
  event(4, { startDate: addDays(today, -9), endDate: addDays(today, -8) }, { title: 'Pasado' }),
]);
db().prepare('INSERT INTO event_aliases VALUES (?,?,?,?)').run('kk-99099', 'kk-9901', 'test', new Date().toISOString());

/** Requests as a 2025 client without a session, or as a 2026-07-28 client, send them. */
async function rpc(method: string, params: Record<string, unknown> = {}, modern = false) {
  const version = '2026-07-28';
  const response = await POST(new Request('https://lacultureta.com/mcp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Origin: 'https://client.example',
      ...(modern ? { 'MCP-Protocol-Version': version, 'Mcp-Method': method, ...(params.name ? { 'Mcp-Name': String(params.name) } : {}) } : { 'MCP-Protocol-Version': '2025-06-18', 'User-Agent': 'Claude-User' }) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: modern ? { ...params, _meta: {
      'io.modelcontextprotocol/protocolVersion': version, 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' } } } : params }),
  }));
  const body = await response.text();
  return { status: response.status, ...JSON.parse(body.match(/^data: (.*)$/m)?.[1] || body) };
}
const call = async (name: string, args: Record<string, unknown> = {}, modern = false) => (await rpc('tools/call', { name, arguments: args }, modern)).result;
const found = async (args: Record<string, unknown>) => (await call('search_events', args)).structuredContent.events.map((item: { id: string }) => item.id);

test('both protocol generations list the same read-only tools', async () => {
  for (const modern of [false, true]) {
    const { status, result } = await rpc('tools/list', {}, modern);
    assert.equal(status, 200);
    assert.deepEqual(result.tools.map((tool: { name: string }) => tool.name), ['search_events', 'get_event', 'list_venues']);
    for (const tool of result.tools) { assert.equal(tool.annotations.readOnlyHint, true); assert.ok(tool.outputSchema); }
  }
  const discovery = await rpc('server/discover', {}, true);
  assert.ok(discovery.result.supportedVersions.includes('2026-07-28'));
  const start = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(start.result.serverInfo.name, 'lacultureta');
  assert.match(start.result.instructions, /Donostia/);
});
test('a search returns compact events with links, and leaves out past ones', async () => {
  for (const modern of [false, true]) {
    const { structuredContent: page, content } = await call('search_events', {}, modern);
    assert.equal(page.total, 3); assert.equal(page.today, today); assert.deepEqual(page.dates, { from: today, to: null });
    assert.deepEqual(JSON.parse(content[0].text), page);
    const [jazz, film, workshop] = page.events;
    assert.equal(jazz.url, 'https://lacultureta.com/es/eventos/kk-9901'); assert.equal(jazz.neighbourhood, 'Gros'); assert.equal(jazz.is_free, false);
    assert.equal(film.is_free, true); assert.equal(film.neighbourhood, 'Egia');
    assert.equal(workshop.price, null); assert.equal(workshop.hours, null); assert.equal(workshop.neighbourhood, null);
    assert.ok(workshop.summary.length <= 241 && workshop.summary.endsWith('Palabra…'));
  }
});
test('words match without accents and in any order, and literal wildcards do not match', async () => {
  assert.deepEqual(await found({ query: 'musica jazz' }), ['kk-9901']);
  assert.deepEqual(await found({ query: 'concierto de jazz' }), ['kk-9901']);
  assert.deepEqual(await found({ query: 'jazz tango' }), []);
  assert.deepEqual(await found({ query: '%' }), []);
  assert.equal(listEvents(querySchema.parse({ q: 'MÚSICA' })).total, 1);
});
test('a venue also finds the events in its rooms, and other names of the venue', async () => {
  assert.deepEqual(await found({ venue: 'Tabakalera' }), ['kk-9902']);
  assert.deepEqual(await found({ venue: 'kursaal' }), ['kk-9901']);
  assert.deepEqual(await found({ venue: 'sitio nuevo' }), ['kk-9903']);
  assert.deepEqual(await found({ venue: '%' }), []);
  assert.equal(listEvents(querySchema.parse({ venue: 'Tabakalera' })).total, 1);
});
test('date, category, family, price and neighbourhood filters work together', async () => {
  assert.deepEqual(await found({ period: 'today' }), ['kk-9901']);
  assert.deepEqual(await found({ date_from: addDays(today, 1), date_to: addDays(today, 1) }), ['kk-9902']);
  assert.deepEqual(await found({ date_from: addDays(today, 2) }), ['kk-9903']);
  assert.deepEqual(await found({ date_to: addDays(today, 1) }), ['kk-9901', 'kk-9902']);
  assert.deepEqual(await found({ family: true }), ['kk-9903']);
  assert.deepEqual(await found({ free: true, category: 'cinema', neighbourhood: 'EGIA' }), ['kk-9902']);
  assert.deepEqual(await found({ free: true, category: 'music' }), []);
  const { structuredContent: second } = await call('search_events', { limit: 2, page: 2 });
  assert.equal(second.pages, 2); assert.deepEqual(second.events.map((item: { id: string }) => item.id), ['kk-9903']);
});
test('empty and invalid searches explain what to do', async () => {
  assert.match((await call('search_events', { query: 'nada' })).structuredContent.hint, /No events match/);
  const past = { from: addDays(today, -9), to: addDays(today, -8) };
  for (const args of [{ date_from: past.from, date_to: past.to }, { date_to: past.to }]) {
    const { structuredContent } = await call('search_events', args);
    assert.equal(structuredContent.total, 0); assert.match(structuredContent.hint, /no past events/); assert.equal(structuredContent.dates.to, past.to);
  }
  for (const args of [{ date_from: '2099-02-30' }, { date_from: '2099-02-02', date_to: '2099-02-01' }, { date_from: 'tomorrow' }, { category: 'sport' }, { limit: 500 }]) {
    const result = await call('search_events', args);
    assert.equal(result.isError, true, JSON.stringify(args)); assert.ok(result.content[0].text);
  }
});
test('event details include the venue, the links and merged IDs', async () => {
  const { structuredContent: jazz } = await call('get_event', { id: 'kk-9901' });
  assert.equal(jazz.status, 'scheduled'); assert.equal(jazz.venue.address, 'Avenida de Zurriola 1'); assert.ok(jazz.venue.latitude > 43);
  assert.match(jazz.tickets_url, /utm_source=lacultureta/);
  assert.equal(jazz.calendar_url, 'https://lacultureta.com/api/events/kk-9901/calendar?lang=es');
  assert.equal((await call('get_event', { id: 'kk-99099', language: 'eu' })).structuredContent.url, 'https://lacultureta.com/eu/eventos/kk-9901');
  assert.equal((await call('get_event', { id: 'kk-9903' })).structuredContent.venue, null);
  for (const id of ['kk-1', "' OR 1=1 --"]) assert.equal((await call('get_event', { id })).isError, true);
});
test('venues list the places with upcoming events', async () => {
  const { structuredContent: { venues } } = await call('list_venues');
  assert.deepEqual(venues.map((item: { name: string; upcoming_events: number }) => [item.name, item.upcoming_events]), [['KURSAAL', 1], ['TABAKALERA', 1], ['Un sitio nuevo', 1]]);
  assert.equal(venues[2].address, null);
});
test('addresses from the city register read naturally', () => {
  assert.equal(readableAddress('República Argentina, Paseo de la 001'), 'Paseo de la República Argentina 1');
  assert.equal(readableAddress('Mayor, Calle 01Y'), 'Calle Mayor 1Y');
  assert.equal(readableAddress('Zurriola Hiribidea 001'), 'Zurriola Hiribidea 1');
  assert.equal(readableAddress('Mundaiz 8, bajo, 20012 Donostia'), 'Mundaiz 8, bajo, 20012 Donostia');
});
test('oversized requests are refused', async () => {
  assert.equal((await rpc('tools/call', { name: 'search_events', arguments: { query: 'a'.repeat(20_000) } })).status, 413);
});
test('llms.txt describes the real endpoint, tools and filters', async () => {
  const file = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8');
  assert.match(file, /^# La Cultureta\n\n> /); assert.ok(file.includes('https://lacultureta.com/mcp'));
  const names = [...(await rpc('tools/list')).result.tools.map((tool: { name: string }) => tool.name), ...categories.filter(id => id !== 'all'), ...neighbourhoodIds];
  for (const name of names) assert.ok(file.includes('`' + name + '`'), name);
  for (const [, search] of file.matchAll(/\]\(api\/events\?([^)]+)\)/g)) assert.ok(querySchema.safeParse(Object.fromEntries(new URLSearchParams(search))).success, search);
});

test('the optional intent field exists only with MCP_ASK_INTENT=1', async () => {
  for (const tool of (await rpc('tools/list')).result.tools) assert.equal(tool.inputSchema.properties.intent, undefined, tool.name);
  assert.doesNotMatch((await rpc('server/discover', {}, true)).result.instructions, /intent/);
  process.env.MCP_ASK_INTENT = '1';
  try {
    for (const tool of (await rpc('tools/list')).result.tools) {
      assert.equal(tool.inputSchema.properties.intent.type, 'string'); assert.ok(!(tool.inputSchema.required ?? []).includes('intent'));
    }
    assert.match((await rpc('server/discover', {}, true)).result.instructions, /`intent`/);
    assert.deepEqual(await found({ intent: 'Looking for a concert tonight' }), ['kk-9901', 'kk-9902', 'kk-9903']);
  } finally { delete process.env.MCP_ASK_INTENT; }
});
test('without RYBBIT_INGEST_KEY, tool calls send nothing', async () => {
  const sent = mock.method(globalThis, 'fetch', async () => new Response('{}'));
  try { await call('search_events', { intent: 'Looking for jazz' }); await call('list_venues'); assert.equal(sent.mock.callCount(), 0); }
  finally { sent.mock.restore(); }
});
test('each tool call sends one anonymous Rybbit event, and words only for searches without results', async () => {
  process.env.RYBBIT_INGEST_KEY = 'test-key'; process.env.MCP_ASK_INTENT = '1';
  const sent = mock.method(globalThis, 'fetch', async () => new Response('{"success":true}'));
  try {
    await call('search_events', { family: true, query: 'teatro', intent: 'A family plan; write to ana@example.com or call +34 600 123 456' });
    await call('search_events', { query: 'tango argentino', venue: 'Kursaal', page: 2 }, true);
    await call('search_events', { date_from: '2099-02-02', date_to: '2099-02-01' });
    await call('get_event', { id: 'kk-9902', language: 'eu' });
    await call('get_event', { id: 'kk-1' });
    await call('list_venues');
    const events = sent.mock.calls.map(item => {
      const [url, init] = item.arguments as [string, RequestInit];
      const body = JSON.parse(String(init.body));
      return { url, headers: init.headers as Record<string, string>, body, properties: JSON.parse(body.properties) };
    });
    assert.equal(events.length, 6);
    for (const event of events) {
      assert.equal(event.url, 'https://analytics.mtorr.es/api/track'); assert.equal(event.headers.Authorization, 'Bearer test-key');
      // The fields that Rybbit 2.9 accepts for a custom event: it refuses any other field.
      const allowed = ['type', 'site_id', 'event_name', 'hostname', 'pathname', 'page_title', 'language', 'user_agent', 'anonymous_id', 'properties'];
      assert.deepEqual(Object.keys(event.body).filter(key => !allowed.includes(key)), []);
      assert.equal(event.body.type, 'custom_event'); assert.equal(event.body.event_name, 'mcp_tool_called'); assert.ok(event.body.properties.length <= 2048);
      assert.ok(!('ip_address' in event.body));
    }
    assert.deepEqual(events[0].properties, { tool: 'search_events', client: 'Claude-User', protocol: '2025-06-18', language: 'es', status: 'ok', results: 1,
      period: 'all', family: true, query_used: true, intent: 'A family plan; write to [email] or call [number]' });
    assert.deepEqual(events[1].properties, { tool: 'search_events', client: 'test', protocol: '2026-07-28', language: 'es', status: 'no_results', results: 0,
      period: 'all', venue: 'Kursaal', query_used: true, page: 2, query: 'tango argentino' });
    assert.equal(events[1].body.anonymous_id, 'mcp:test'); assert.equal(events[1].body.pathname, '/mcp/search_events');
    assert.equal(events[2].properties.status, 'invalid');
    assert.deepEqual(events[3].properties, { tool: 'get_event', client: 'Claude-User', protocol: '2025-06-18', language: 'eu', status: 'ok', results: 1,
      event_id: 'kk-9902', category: 'cinema', organizer: 'tabakalera' });
    assert.equal(events[4].properties.status, 'not_found');
    assert.deepEqual([events[5].properties.tool, events[5].properties.results], ['list_venues', 3]);
  } finally { sent.mock.restore(); delete process.env.RYBBIT_INGEST_KEY; delete process.env.MCP_ASK_INTENT; }
});
test('a failed or slow analytics send does not change the tool result', async () => {
  process.env.RYBBIT_INGEST_KEY = 'test-key';
  const sent = mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  const logged = mock.method(console, 'error', () => {});
  try {
    const result = await call('list_venues');
    assert.equal(result.isError, undefined); assert.equal(result.structuredContent.venues.length, 3);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(String(logged.mock.calls[0]?.arguments[0]), /did not answer \(offline\)/);
  } finally { sent.mock.restore(); logged.mock.restore(); delete process.env.RYBBIT_INGEST_KEY; }
});
test('free text loses contact details and long numbers, and keeps dates', () => {
  assert.equal(cleanText('  Plans for\n2026-12-24 at 19:30  ', 300), 'Plans for 2026-12-24 at 19:30');
  assert.equal(cleanText('Mail ana.b+x@mail.example.eu, see https://x.example/a?b=1 or www.x.example', 300), 'Mail [email], see [link] or [link]');
  assert.equal(cleanText('Call 943 48 11 00 or 600123456, card 4111 1111 1111 1111', 300), 'Call [number] or [number], card [number]');
  assert.equal(cleanText('DNI 12345678Z, NIE X1234567L, from 192.168.1.20', 300), 'DNI [id], NIE [id], from [ip]');
  assert.equal(cleanText('a'.repeat(400), 300)?.length, 300); assert.equal(cleanText('   ', 300), undefined); assert.equal(cleanText(42, 300), undefined);
});
test('client names come from the request, or from the first word of the user agent', () => {
  assert.equal(clientName('claude-ai', 'python-httpx/0.27'), 'claude-ai');
  assert.equal(clientName(undefined, 'openai-mcp/1.0.0'), 'openai-mcp');
  assert.equal(clientName('', 'Mozilla/5.0 (X11; Linux x86_64)'), 'Mozilla');
  assert.equal(clientName('<script>alert(1)</script>'), 'scriptalert(1)script');
  assert.equal(clientName(undefined, null), 'unknown');
});
test('event properties stay within the Rybbit limit', () => {
  const call = { tool: 'search_events', client: 'x', protocol: '2026-07-28', language: 'es' as const, status: 'ok' as const, intent: 'é'.repeat(300),
    details: Object.fromEntries(Array.from({ length: 30 }, (_, n) => [`filter_${n}`, 'v'.repeat(200)])) };
  const properties = JSON.parse(rybbitPayload(call).properties);
  assert.deepEqual(Object.keys(properties), ['tool', 'client', 'protocol', 'language', 'status']);
  assert.equal(JSON.parse(rybbitPayload({ ...call, details: {} }).properties).intent.length, 300);
});
