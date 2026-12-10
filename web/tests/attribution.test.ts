import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markPushUrl, readPushOpen, ticketLink } from '../src/lib/attribution';
import { filterProperties, safeAnalyticsProperties } from '../src/lib/analytics';

test('push URLs carry a marker that the app reads once and removes', () => {
  assert.equal(markPushUrl('/es/eventos/kk-100', 'changes'), '/es/eventos/kk-100?ref=push&kind=changes');
  assert.equal(markPushUrl('/eu?profile=music&period=weekend', 'weekend'), '/eu?profile=music&period=weekend&ref=push&kind=weekend');
  assert.deepEqual(readPushOpen('?saved=1&ref=push&kind=reminders'), { kind: 'reminders', search: '?saved=1' });
  assert.deepEqual(readPushOpen('?ref=push&kind=changes'), { kind: 'changes', search: '' });
  assert.deepEqual(readPushOpen('?ref=push&kind=<script>'), { kind: 'unknown', search: '' });
  assert.equal(readPushOpen('?profile=music'), undefined);
  assert.equal(readPushOpen('?ref=newsletter&kind=new'), undefined);
});

test('ticket links add the La Cultureta source and keep the organiser’s own parameters', () => {
  assert.equal(ticketLink('https://feverup.com/m/406750'), 'https://feverup.com/m/406750?utm_source=lacultureta&utm_medium=referral');
  assert.equal(ticketLink('https://shop.kursaal.eus/selection/event/date?productId=1022'), 'https://shop.kursaal.eus/selection/event/date?productId=1022&utm_source=lacultureta&utm_medium=referral');
  // Organisers that set utm_medium and utm_campaign for partners keep them; only the source is added.
  assert.equal(ticketLink('https://sarrerak.bideanprodukzioak.com/web/?menu=1162&item=62400&siteID=bidean&utm_medium=colaboradores&utm_campaign=maruxak'),
    'https://sarrerak.bideanprodukzioak.com/web/?menu=1162&item=62400&siteID=bidean&utm_medium=colaboradores&utm_campaign=maruxak&utm_source=lacultureta');
  // Single-page ticket shops route in the fragment, so the query goes before it.
  assert.equal(ticketLink('https://tickets.kutxabank.es/#/es/detalle/CLOWN2027@Janto_KB/HOTCATA'), 'https://tickets.kutxabank.es/?utm_source=lacultureta&utm_medium=referral#/es/detalle/CLOWN2027@Janto_KB/HOTCATA');
  assert.equal(ticketLink('https://example.eus/a?b=1#close'), 'https://example.eus/a?b=1&utm_source=lacultureta&utm_medium=referral#close');
  // Another source is replaced, because the click came from La Cultureta. Encoded values stay as written.
  assert.equal(ticketLink('https://example.eus/?q=a%20b&utm_source=other'), 'https://example.eus/?q=a%20b&utm_source=lacultureta&utm_medium=referral');
  assert.equal(ticketLink('mailto:taquilla@example.eus'), 'mailto:taquilla@example.eus');
  assert.equal(ticketLink('not a url'), 'not a url');
});

test('empty-result reports describe the filters without naming a chosen venue', () => {
  const base = { profile: 'family', category: 'all', period: 'weekend', from: '', to: '', neighbourhood: '', place: 'Teatro Victoria Eugenia', free: '1' } as const;
  assert.deepEqual(safeAnalyticsProperties({ ...filterProperties(base), view: 'discover', status: 'no_events' }),
    { profile: 'family', category: 'all', period: 'weekend', neighbourhood: 'all', place: 'selected', free: true, view: 'discover', status: 'no_events' });
  assert.deepEqual(filterProperties({ ...base, period: 'custom', from: '2026-12-24', to: '2026-12-26', neighbourhood: 'gros', place: '' }),
    { profile: 'family', category: 'all', period: 'custom', date_from: '2026-12-24', date_to: '2026-12-26', neighbourhood: 'gros', place: 'all', free: true });
  assert.deepEqual(safeAnalyticsProperties({ kind: 'reminders', event_id: 'kk-1' }), { kind: 'reminders', event_id: 'kk-1' });
});
