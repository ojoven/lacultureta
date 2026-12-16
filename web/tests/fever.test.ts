import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feverCategory, feverCredentials, feverEvents, feverPlace, fetchFeverEvents, type FeverEvent } from '../src/lib/scrapers/fever';
import { mergeImports } from '../src/lib/scrapers/merge';
import { EVENT_ID_PATTERN, type ImportedEvent } from '../src/lib/types';
import type { SkippedRecord } from '../src/lib/scrapers/skipped';

const candlelight: FeverEvent = {
  id: '656240', name: 'Candlelight: La ley innata', url: 'https://feverup.com/m/656240?utm_source=mcp',
  location: 'Aquarium Donostia - San Sebastián, San Sebastián', price: 'Desde 24,50 €', timezone: 'Europe/Madrid',
  cover_image_url: 'https://applications-media.feverup.com/image/upload/plan.jpg', description: '<p>Un concierto <b>a la luz</b> de las velas.</p>',
  session_start_times: [],
};

test('only events in Donostia are kept, with the venue as the place', () => {
  assert.deepEqual(feverPlace('Aquarium Donostia - San Sebastián, San Sebastián'), { place: 'Aquarium Donostia - San Sebastián', inDonostia: true });
  assert.deepEqual(feverPlace('Teatro Arriaga, Bilbao'), { place: 'Teatro Arriaga', inDonostia: false });
  assert.equal(feverPlace('Kursaal, Donostia-San Sebastián, Spain').inDonostia, true);
  assert.equal(feverPlace('Pamplona').inDonostia, false);
  assert.deepEqual(feverEvents({ ...candlelight, location: 'Palacio Euskalduna, Bilbao' }, ['2027-01-16T17:00:00']), []);
});

test('categories come from the title, keywords and genres', () => {
  const category = (name: string, keywords?: string[]) => feverCategory({ name, keywords });
  assert.equal(category('Candlelight: Tributo a Hans Zimmer'), 'music');
  assert.equal(category('Ballet of Lights: La Bella Durmiente'), 'theatre');
  assert.equal(category('The Jury Experience - Travesía Mortal'), 'theatre');
  assert.equal(category('Van Gogh: la experiencia inmersiva'), 'art');
  assert.equal(category('Noche especial', ['jazz']), 'music');
  assert.equal(category('Algo distinto'), 'other');
});

test('a Fever event becomes one event for each day, or one event for a long run of days', () => {
  const daily = feverEvents(candlelight, ['2027-02-20T21:00:00', '2027-01-16T17:00:00', '2027-01-16T21:00:00']);
  assert.deepEqual(daily.map(event => [event.id, event.startDate, event.endDate, event.translations.es.hours]),
    [['fv-656240-20270116', '2027-01-16', '2027-01-16', '17:00 + 21:00'], ['fv-656240-20270220', '2027-02-20', '2027-02-20', '21:00']]);
  const [first] = daily;
  assert.equal(first.source, 'fever'); assert.equal(first.category, 'music'); assert.equal(first.originKey, '656240-2027-01-16');
  // The link without tracking matches Kulturklik's records; the ticket link keeps Fever's own address.
  assert.equal(first.translations.es.url, 'https://feverup.com/m/656240'); assert.equal(first.translations.es.ticketUrl, candlelight.url);
  assert.equal(first.translations.es.description, 'Un concierto a la luz de las velas.');
  assert.equal(first.translations.es.place, 'Aquarium Donostia - San Sebastián'); assert.deepEqual(first.translations.eu, first.translations.es);
  assert.deepEqual(first.translatedLanguages, ['es']);
  for (const event of daily) assert.match(event.id, EVENT_ID_PATTERN);

  const sessions = Array.from({ length: 9 }, (_, day) => `2027-03-${String(day + 1).padStart(2, '0')}T11:00:00`);
  const [ranged, ...rest] = feverEvents({ ...candlelight, id: '1001', name: 'Van Gogh: la experiencia inmersiva' }, sessions);
  assert.equal(rest.length, 0);
  assert.deepEqual([ranged.id, ranged.startDate, ranged.endDate, ranged.translations.es.hours, ranged.category], ['fv-1001', '2027-03-01', '2027-03-09', '', 'art']);
  assert.match(ranged.id, EVENT_ID_PATTERN);
});

test('gift cards, tours, games and events without sessions are left out', () => {
  for (const name of ['¡¡Gracias!! - Tarjeta regalo Special Edition', 'San Sebastian Old Town Outdoor Exploration Game', 'TOP Donostia: Visita Guiada con tu móvil'])
    assert.deepEqual(feverEvents({ ...candlelight, name }, ['2027-01-16T17:00:00']), [], name);
  assert.deepEqual(feverEvents(candlelight, []), []);
  assert.throws(() => feverEvents({ ...candlelight, timezone: 'America/New_York' }, ['2027-01-16T17:00:00']), /time zone/);
});

/** A fake Fever: a token endpoint and an MCP server that answers one search with an event stream. */
function fakeFever(results: (args: Record<string, unknown>) => unknown[]) {
  const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input), headers = init?.headers as Record<string, string>, body = String(init?.body ?? '');
    calls.push({ url, headers, body });
    if (url.endsWith('/token')) return Response.json({ access_token: 'token-1', expires_in: 86400 });
    const message = JSON.parse(body);
    if (message.method === 'initialize') return Response.json({ jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2025-06-18', capabilities: { tools: {} } } }, { headers: { 'mcp-session-id': 'session-1' } });
    if (!('id' in message)) return new Response(null, { status: 202 });
    const args = message.params.arguments;
    const data = { count: 1, next: null, previous: null, results: results(args) };
    const answer = { jsonrpc: '2.0', id: message.id, result: { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data } };
    // The first week answers with an event stream, the others with JSON.
    return args.start_datetime === '2027-01-10T00:00:00.000Z'
      ? new Response(`event: message\ndata: ${JSON.stringify(answer)}\n\n`, { headers: { 'content-type': 'text/event-stream' } })
      : Response.json(answer);
  }) as typeof fetch;
  return { fetcher, calls };
}

test('the import searches Donostia week by week, joins the sessions and skips invalid records', async () => {
  const { fetcher, calls } = fakeFever(args => {
    const week = args.start_datetime === '2027-01-10T00:00:00.000Z';
    return week ? [
      { ...candlelight, session_start_times: ['2027-01-16T17:00:00', '2027-01-16T21:00:00'] },
      { ...candlelight, id: 77, name: 'Candlelight: Queen vs ABBA', location: 'Palacio Euskalduna, Bilbao', session_start_times: ['2027-01-15T20:00:00'] },
      { id: 'abc', name: 'Sin identificador válido', url: 'https://feverup.com/m/1' },
    ] : args.start_datetime === '2027-02-14T00:00:00.000Z' ? [{ ...candlelight, session_start_times: ['2027-02-20T21:00:00'] }] : [];
  });
  const skipped: SkippedRecord[] = [];
  const events = await fetchFeverEvents(skipped, { fetcher, now: new Date('2027-01-10T00:00:00Z'), credentials: { id: 'client', secret: 'secret' } });
  assert.deepEqual(events.map(event => event.id), ['fv-656240-20270116', 'fv-656240-20270220']);
  assert.deepEqual(skipped.map(item => item.record), ['abc']);

  assert.equal(calls[0].url, 'https://data-search.apigw.feverup.com/token');
  assert.equal(new URLSearchParams(calls[0].body).get('grant_type'), 'client_credentials');
  const searches = calls.filter(call => call.body.includes('search_events'));
  assert.equal(searches.length, 18);
  assert.equal(searches[0].headers.Authorization, 'Bearer token-1'); assert.equal(searches[0].headers['Mcp-Session-Id'], 'session-1');
  const args = JSON.parse(searches[0].body).params.arguments;
  assert.deepEqual([args.latitude, args.longitude, args.radius, args.locale, args.page_size, args.include_description], [43.3183, -1.9812, 12000, 'es', 99, true]);
});

test('a refused token or a tool error stops the Fever import', async () => {
  const refused = (async () => new Response('no', { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(fetchFeverEvents([], { fetcher: refused, credentials: { id: 'a', secret: 'b' } }), /refused the credentials \(401\)/);
  const failing = fakeFever(() => { throw new Error('unused'); });
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const message = String(input).endsWith('/token') ? undefined : JSON.parse(String(init?.body));
    if (message?.method === 'tools/call') return Response.json({ jsonrpc: '2.0', id: message.id, result: { isError: true, content: [{ type: 'text', text: 'city not found' }] } });
    return failing.fetcher(input, init);
  }) as typeof fetch;
  await assert.rejects(fetchFeverEvents([], { fetcher, credentials: { id: 'a', secret: 'b' } }), /Fever search_events: city not found/);
  assert.equal(feverCredentials({}), undefined);
  assert.deepEqual(feverCredentials({ FEVER_CLIENT_ID: ' a ', FEVER_CLIENT_SECRET: 'b' }), { id: 'a', secret: 'b' });
  if (!feverCredentials()) await assert.rejects(fetchFeverEvents([], { fetcher: refused }), /FEVER_CLIENT_ID and FEVER_CLIENT_SECRET are not set/);
});

test("a Fever day merges with Kulturklik's record of the same concert, and keeps the Basque text", () => {
  const text = (title: string) => ({ title, description: 'Kontzertua', place: 'Aquarium-Palacio del Mar de Donostia-San Sebastián', price: '24,50 / 42,50 €', hours: '17:00 + 21:00', url: 'https://feverup.com/m/656240', ticketUrl: 'https://feverup.com/m/656240' });
  const kulturklik: ImportedEvent = { id: 'kk-2026102713521140', externalId: '2026102713521140', source: 'kulturklik', category: 'music', startDate: '2027-01-16', endDate: '2027-01-16',
    image: '', eventLanguage: '', translations: { es: text('CANDLELIGHT Donostia/San Sebastián: "La ley innata"'), eu: text('CANDLELIGHT Donostia: "Berezko legea"') } };
  const [fever] = feverEvents(candlelight, ['2027-01-16T17:00:00', '2027-01-16T21:00:00']);
  const merged = mergeImports([kulturklik], [fever]);
  assert.equal(merged.events.length, 1); assert.equal(merged.matched, 1);
  const [event] = merged.events;
  assert.deepEqual([event.id, event.source, event.translations.es.title, event.translations.eu.title], ['kk-2026102713521140', 'fever', 'Candlelight: La ley innata', 'CANDLELIGHT Donostia: "Berezko legea"']);
});
