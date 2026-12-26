import { test, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import stored from './fixtures/stored-duplicates.json';
import { findDuplicates, mergeDuplicates, pageKey, type DedupeEvent } from '../src/lib/scrapers/dedupe';
import { mergeImports } from '../src/lib/scrapers/merge';
import { persistSnapshot } from '../src/lib/scrapers/import-store';
import { currentEventId, db, storeEvents, storedUpcomingEvents } from '../src/lib/db';
import { getEvent, listEvents, querySchema } from '../src/lib/events';
import type { DirectEvent } from '../src/lib/scrapers/direct';
import type { ImportedEvent } from '../src/lib/types';

const directory = mkdtempSync(join(tmpdir(), 'cultureta-dedupe-test-'));
process.env.DATABASE_PATH = join(directory, 'test.sqlite');
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-10T12:00:00Z') });
after(() => { db().close(); rmSync(directory, { recursive: true, force: true }); mock.timers.reset(); });
const today = '2026-12-10';

test('stored events: the check merges the 21 duplicates found by review, and nothing else', () => {
  // Stored upcoming events of 10 Dec 2026, reviewed by hand. Besides the duplicates, they hold look-alikes that are separate events:
  // CANDLELIGHT concerts and Xabier Morrás visits at other times, the Spanish and Basque KOOPERATIBA visits, other Kluba 10 años concerts
  // on the same evening, choirs on the same Christmas agenda page, and different films and concerts at the same time and venue.
  // "Kea Vocal Ensemble" and "KEA AHOTS TALDEA" are one concert, but the titles share only one word, so they stay separate.
  const kutxa = 'same page and title';
  assert.deepEqual(findDuplicates(stored as DedupeEvent[]).map(({ id, survivor, reason }) => [id, survivor, reason]), [
    ['dk-55847fd4a8d124f7eb0d0351', 'kk-2026101505053797', 'same title, start time and venue'], // The Fortune Cookie
    ['kk-2026071605044312', 'tb-14213-427282', kutxa], // Erromintxelak
    ['kk-2026082605033387', 'tb-14216-427288', 'same page and start time'], // Bajau
    ['kk-2026091610490350', 'kk-2026100605054409', 'same title, start time and venue'], // Duo Signal
    ['kk-2026092914325551', 'kk-2026111805103310', 'same title, start time and venue'], // Bidutzi
    ['kk-2026100612153122', 'tb-14149-427062', 'same title and long run'], // Martín Domínguez exhibition
    ['kk-2026101914420163', 'kk-2026082008471172', 'same page and title'], // Dinosaur Pile-Up, 20:00 and doors 20:30
    ['kk-2026110605033969', 'tb-14384-428413', kutxa], // Alejandro Cartagena visits
    ['kk-2026110605034406', 'tb-14384-428414', kutxa],
    ['kk-2026110605034722', 'tb-14384-428415', kutxa],
    ['kk-2026110605035068', 'tb-14384-428416', kutxa],
    ['kk-2026110605035416', 'tb-14384-428417', kutxa],
    ['kk-2026110605035762', 'tb-14384-428418', kutxa],
    ['kk-2026111711052951', 'kk-2026111112380504', 'same page and start time'], // Antoñito Molina
    ['kk-2026111805183988', 'tb-14385-428551', kutxa], // Mi gran obra
    ['kk-2026111805185135', 'tb-14322-427655', kutxa], // Kluba 10 años: NODE
    ['kk-2026111805185811', 'tb-14323-427657', kutxa], // Kluba 10 años: Sara Zozaya
    ['kk-2026111805190297', 'tb-14325-427661', kutxa], // Kluba 10 años: SÜNE
    ['kk-2026111805190693', 'tb-14324-427659', kutxa], // Kluba 10 años: LaMia Mari
    ['kk-2026120111592169', 'kk-2026120111563565', 'same title, start time and venue'], // Goiz Eguzki choir
    ['kk-2026120805030997', 'tb-14402-428789', kutxa], // Amanda
  ]);
});

const base: DedupeEvent = { id: 'a', startDate: '2026-12-20', endDate: '2026-12-20', firstSeen: '2026-12-01T00:00:00Z', titles: ['Concierto de Navidad', 'Gabonetako kontzertua'], url: 'https://example.eus/es/agenda/concierto-navidad', hours: '19:00', venues: ['city-1'], directSources: [] };
const pair = (b: Partial<DedupeEvent>, a: Partial<DedupeEvent> = {}) => findDuplicates([{ ...base, ...a }, { ...base, id: 'b', firstSeen: '2026-12-02T00:00:00Z', ...b }]);

test('page keys ignore language markers and tracking, and listing pages name no event', () => {
  assert.equal(pageKey('https://www.dabadabass.com/eu_ES/event/show-42/register?utm_source=x'), pageKey('https://dabadabass.com/event/show-42/register/'));
  assert.equal(pageKey('https://www.kursaal.eus/es/agenda/antonio-molina'), 'kursaal.eus/agenda/antonio-molina');
  assert.equal(pageKey('https://www.tabakalera.eus/es/agenda-cultural-san-sebastian/'), '');
  assert.equal(pageKey('https://www.donostiagabonetakoazoka.eus/index.php/es/agenda'), '');
  assert.equal(pageKey('not a url'), '');
});

test('the check needs agreeing dates, venues and times, and never merges two records of one organiser', () => {
  assert.equal(pair({})[0]?.survivor, 'a');
  assert.deepEqual(pair({ endDate: '2026-12-21' }), [], 'other dates');
  assert.deepEqual(pair({ venues: ['city-2'] }), [], 'other known venue');
  assert.equal(pair({ venues: ['unresolved-1'] }).length, 1, 'an unknown venue is no conflict');
  assert.deepEqual(pair({ hours: '21:00' }), [], 'other start time');
  assert.deepEqual(pair({ directSources: ['tabakalera'] }, { directSources: ['tabakalera'] }), [], 'two sessions of one organiser');
  // The organiser's record is kept, even when the other one is older.
  assert.equal(pair({ directSources: ['donostia-kultura'] })[0]?.survivor, 'b');
  // 30 minutes apart, as when one source gives the door time: only with the same page and title.
  assert.equal(pair({ hours: '19:30' }).length, 1);
  assert.deepEqual(pair({ hours: '19:30', url: 'https://other.eus/concierto' }), []);
  // A page with several events on one day is a listing page.
  const shared = findDuplicates([{ ...base, titles: ['Coro Easo'] }, { ...base, id: 'b', titles: ['Orfeón Donostiarra'] }, { ...base, id: 'c', titles: ['Coro Kantika'], hours: '12:00' }]);
  assert.deepEqual(shared, []);
  // Words in other order and "San Sebastián" for "Donostia" are the same title. A single short word is not enough.
  assert.equal(pair({ url: '', titles: ['Navidad concierto, Donostia'] }, { url: '', titles: ['Concierto de Navidad San Sebastián'] }).length, 1);
  assert.deepEqual(pair({ url: '', titles: ['Cine'] }, { url: '', titles: ['Cine: Vertigo'] }), []);
});

function imported(id: string, source: ImportedEvent['source'], title: string, change: Partial<ImportedEvent['translations']['es']> = {}): ImportedEvent {
  const translation = { title, description: '', place: 'Tabakalera', price: '', hours: '20:00', url: 'https://kutxafundazioa.eus/es/agenda/concierto-amanda', ticketUrl: '', ...change };
  return { id, source, externalId: id.replace(/^\w+-/, ''), category: 'music', startDate: '2026-12-20', endDate: '2026-12-20', image: '', eventLanguage: '', translations: { es: translation, eu: translation } };
}
const direct = (event: ImportedEvent): DirectEvent => ({ ...event, originKey: event.externalId, originUrl: event.translations.es.url, cancelled: false, translatedLanguages: ['es', 'eu'] });
const origins = () => db().prepare('SELECT source,origin_key,event_id FROM event_origins').all() as { source: string; origin_key: string; event_id: string }[];
const results = [{ source: 'tabakalera', status: 'success', count: 1 }, { source: 'kulturklik', status: 'success', count: 2 }];

test('the import merges a duplicate, keeps its ID as an alias, and keeps the two merged at the next import', () => {
  const fallback = imported('kk-100', 'kulturklik', 'Amanda', { hours: '20:00 (puertas 19:30)', ticketUrl: 'https://tickets.example/amanda' });
  const tabakalera = direct(imported('tb-14402-428789', 'tabakalera', 'Amanda', { hours: '20:00–23:59' }));
  persistSnapshot(mergeImports([fallback], [], [], []), results, new Date().toISOString(), today);
  // An earlier merge left an alias to the Kulturklik event.
  db().prepare("INSERT INTO event_aliases VALUES ('kk-old','kk-100','same page and title','2026-12-01T00:00:00Z')").run();
  // Earlier imports stored the two records as separate events, as with the Kutxa Fundazioa events at Tabakalera.
  const separate = { events: [fallback, tabakalera], matched: 0, newDirect: 1, origins: [
    { source: 'kulturklik', originKey: '100', eventId: 'kk-100', url: fallback.translations.es.url, cancelled: false },
    { source: 'tabakalera', originKey: '14402-428789', eventId: 'tb-14402-428789', url: tabakalera.originUrl, cancelled: false }] };
  assert.deepEqual(persistSnapshot(separate, results, new Date().toISOString(), today), [{ id: 'kk-100', survivor: 'tb-14402-428789', reason: 'same page and title' }]);
  assert.equal(getEvent('kk-100', 'es'), undefined);
  assert.equal(currentEventId('kk-100'), 'tb-14402-428789');
  assert.equal(currentEventId('kk-old'), 'tb-14402-428789', 'an older alias follows the merge');
  assert.equal(currentEventId('tb-14402-428789'), 'tb-14402-428789');
  assert.equal(getEvent('tb-14402-428789', 'es')?.ticketUrl, 'https://tickets.example/amanda', 'empty fields are filled from the duplicate');
  assert.deepEqual(origins().filter(origin => ['100', '14402-428789'].includes(origin.origin_key)).map(origin => origin.event_id), ['tb-14402-428789', 'tb-14402-428789']);
  // A device that saved an old ID gets the event, and the ID to save instead.
  const saved = listEvents(querySchema.parse({ ids: 'kk-100,kk-old', profile: 'all' }));
  assert.deepEqual(saved.events.map(event => event.id), ['tb-14402-428789']);
  assert.deepEqual(saved.aliases, { 'kk-100': 'tb-14402-428789', 'kk-old': 'tb-14402-428789' });
  // The next import keeps one event with both records, and finds nothing new to merge.
  const next = mergeImports([fallback], [tabakalera], storedUpcomingEvents(today), origins());
  assert.deepEqual(next.events.map(event => event.id), ['tb-14402-428789']);
  assert.deepEqual(persistSnapshot(next, results, new Date().toISOString(), today), []);
});

test('Kulturklik duplicates stay merged, and the kept event\'s own record gives the content', () => {
  const own = imported('kk-200', 'kulturklik', 'Bidutzi', { url: 'https://example.eus/bidutzi', hours: '17:30', place: 'Lugaritz' });
  const copy = imported('kk-201', 'kulturklik', '"Bidutzi"', { url: 'https://example.eus/es/bidutzi', hours: '17:30', place: 'Lugaritz' });
  persistSnapshot(mergeImports([own, copy], [], storedUpcomingEvents(today), origins()), results, new Date().toISOString(), today);
  assert.equal(currentEventId('kk-201'), 'kk-200');
  for (const order of [[own, copy], [copy, own]]) {
    const next = mergeImports(order, [], storedUpcomingEvents(today), origins());
    const event = next.events.find(item => item.id === 'kk-200');
    assert.equal(event?.translations.es.title, 'Bidutzi');
    assert.equal(next.events.some(item => item.id === 'kk-201'), false);
  }
});

test('a merged duplicate passes its children’s label to the event that stays', () => {
  const text = { title: 'Magia', description: '', place: '', price: '', hours: '', url: '', ticketUrl: '' };
  const event = (id: string, family?: boolean): ImportedEvent => ({ id, externalId: id, source: 'kulturklik', category: 'other', startDate: '2027-06-01', endDate: '2027-06-01', image: '', eventLanguage: '', translations: { es: text, eu: text }, family });
  storeEvents([event('kk-9001', false), event('kk-9002', true), event('kk-9003'), event('kk-9004', true)]);
  mergeDuplicates(db(), [{ id: 'kk-9002', survivor: 'kk-9001', reason: 'same page and title' }, { id: 'kk-9004', survivor: 'kk-9003', reason: 'same page and title' }]);
  assert.deepEqual(db().prepare("SELECT event_id AS id,family FROM event_family_labels WHERE event_id LIKE 'kk-900%' ORDER BY event_id").all(), [{ id: 'kk-9001', family: 1 }, { id: 'kk-9003', family: 1 }]);
});
