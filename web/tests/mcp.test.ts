import { test, after } from 'node:test';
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
      ...(modern ? { 'MCP-Protocol-Version': version, 'Mcp-Method': method, ...(params.name ? { 'Mcp-Name': String(params.name) } : {}) } : { 'MCP-Protocol-Version': '2025-06-18' }) },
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
