import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { db } from '../src/lib/db';
import { nextImport, scraperStatus } from '../src/lib/scraper-status';
import { GET, POST } from '../src/app/status/route';

const folder = mkdtempSync(join(tmpdir(), 'lacultureta-status-test-'));
process.env.DATABASE_PATH = join(folder, 'test.sqlite');
process.env.STATUS_KEY = 'test-key';
after(() => { db().close(); rmSync(folder, { recursive: true, force: true }); });

const now = new Date('2026-12-10T13:51:00Z');
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3600000).toISOString();
function run(source: string, hours: number, status: string, events = 0, error: string | null = null, skipped: unknown[] | null = null) {
  db().prepare('INSERT INTO scraper_runs(source,started_at,finished_at,status,event_count,error,skipped) VALUES (?,?,?,?,?,?,?)')
    .run(source, hoursAgo(hours + .05), status === 'running' ? null : hoursAgo(hours), status, events, error, skipped ? JSON.stringify(skipped) : null);
}
const typo = { record: '14357-428076', title: 'Función de noche', reason: 'End date 2026-12-13 is before start date 2027-03-13', url: 'https://www.tabakalera.eus/es/funcion-de-noche' };
run('donostia-kultura', 2, 'success', 196);
run('tabakalera', 14 * 24, 'success', 80);
for (const hours of [13 * 24, 30, 2]) run('tabakalera', hours, 'failed', 0, 'Tabakalera session has a reversed date range <script>alert(1)</script>');
run('kulturklik', 1, 'success', 536, null, [typo]);

test('importer states show failures, their start and skipped records', () => {
  const status = scraperStatus(now), [dk, tab, kk] = status.importers;
  assert.equal(status.state, 'failing');
  assert.equal(dk.state, 'ok'); assert.equal(dk.lastSuccess?.events, 196);
  assert.equal(tab.state, 'failing'); assert.equal(tab.failedRuns, 3); assert.equal(tab.failingSince, hoursAgo(13 * 24 + .05));
  assert.equal(tab.lastSuccess?.finishedAt, hoursAgo(14 * 24)); assert.equal(tab.runs.length, 4);
  assert.equal(kk.state, 'warning'); assert.deepEqual(kk.lastRun?.skipped, [typo]);
  // Without a successful import for a day and a half, a source is stale even if nothing failed.
  assert.equal(scraperStatus(new Date(now.getTime() + 40 * 3600000)).importers[0].state, 'stale');
});

test('a run still marked as running after its time limit is shown as not finished', () => {
  run('donostia-kultura', 1, 'running');
  const [dk] = scraperStatus(now).importers;
  assert.equal(dk.runs[0].status, 'interrupted'); assert.equal(dk.state, 'failing');
  db().prepare("DELETE FROM scraper_runs WHERE status='running'").run();
});

test('the next import follows the six-hour UTC schedule', () => {
  assert.equal(nextImport(now), '2026-12-10T18:15:00.000Z');
  assert.equal(nextImport(new Date('2026-12-10T19:00:00Z')), '2026-12-11T00:15:00.000Z');
  assert.equal(nextImport(new Date('2026-12-10T00:15:00Z')), '2026-12-10T06:15:00.000Z');
});

test('the status page needs the key, keeps it out of the address bar and escapes source text', async () => {
  const form = await GET(new NextRequest('https://lacultureta.com/status'));
  assert.equal(form.status, 401); assert.match(await form.text(), /Enter the status key/);
  assert.equal(form.headers.get('Cache-Control'), 'no-store'); assert.equal(form.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.match(await (await GET(new NextRequest('https://lacultureta.com/status?key=wrong'))).text(), /This key is not correct/);

  const signedIn = await GET(new NextRequest('https://lacultureta.com/status?key=test-key'));
  assert.equal(signedIn.status, 303); assert.equal(signedIn.headers.get('Location'), '/status');
  const cookie = signedIn.headers.get('Set-Cookie')!;
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.match(cookie, /Path=\/status/); assert.match(cookie, /Secure/);
  assert.doesNotMatch(cookie, /test-key/);

  const page = await GET(new NextRequest('https://lacultureta.com/status', { headers: { cookie: cookie.split(';')[0] } }));
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /1 of 3 importers is failing/); assert.match(html, /Función de noche/); assert.match(html, /14357-428076/);
  assert.doesNotMatch(html, /<script>alert/); assert.match(html, /&#60;script&#62;alert/);

  const posted = await POST(new NextRequest('https://lacultureta.com/status', { method: 'POST', body: new URLSearchParams({ key: 'test-key' }) }));
  assert.equal(posted.status, 303);
  assert.equal((await POST(new NextRequest('https://lacultureta.com/status', { method: 'POST', body: new URLSearchParams({ key: 'nope' }) }))).status, 401);
});

test('without a configured key the status page does not exist', async () => {
  const key = process.env.STATUS_KEY;
  delete process.env.STATUS_KEY;
  try { assert.equal((await GET(new NextRequest('https://lacultureta.com/status?key='))).status, 404); }
  finally { process.env.STATUS_KEY = key; }
});
