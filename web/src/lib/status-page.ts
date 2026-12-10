import type { ImporterState, ImportRunSummary, ImporterStatus, ScraperStatus } from './scraper-status';

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
const link = (url: string | undefined, text: string) => url && /^https?:\/\//.test(url) ? `<a href="${escape(url)}" target="_blank" rel="noreferrer noopener">${escape(text)}</a>` : escape(text);
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function relative(iso: string, now: number) {
  const minutes = Math.round((Date.parse(iso) - now) / 60000), size = Math.abs(minutes);
  const amount = size < 1 ? 'now' : size < 60 ? `${size} min` : size < 48 * 60 ? `${Math.round(size / 60)} h` : `${Math.round(size / 1440)} days`;
  return amount === 'now' ? 'just now' : minutes < 0 ? `${amount} ago` : `in ${amount}`;
}
const when = (iso: string | null | undefined, now: number) => iso ? `<time datetime="${escape(iso)}">${escape(clock.format(new Date(iso)))}</time> <span class="quiet">(${escape(relative(iso, now))})</span>` : '<span class="quiet">never</span>';

const labels: Record<ImporterState, string> = { ok: 'Working', warning: 'Working, records skipped', stale: 'No recent import', failing: 'Failing', never: 'No imports yet' };
const runLabels: Record<ImportRunSummary['status'], string> = { success: 'Success', failed: 'Failed', running: 'Running', interrupted: 'Did not finish' };

function headline(status: ScraperStatus) {
  const count = (states: ImporterState[]) => status.importers.filter(item => states.includes(item.state)).length;
  const failing = count(['failing', 'never']), stale = count(['stale']), warning = count(['warning']);
  if (failing) return `${failing} of ${status.importers.length} importers ${failing === 1 ? 'is' : 'are'} failing.`;
  if (stale) return `${stale === 1 ? 'One importer has' : `${stale} importers have`} not run successfully in the last day and a half.`;
  if (warning) return 'All importers are working. Some records were skipped because their data is invalid.';
  return 'All importers are working.';
}

function skippedList(run: ImportRunSummary) {
  if (!run.skipped.length) return '';
  return `<div class="skipped"><h3>Skipped records (${run.skipped.length})</h3>
    <p>The source has invalid data for these records, so they are not in the agenda. The rest of the source was imported. Ask the organiser to correct them.</p>
    <ul>${run.skipped.map(item => `<li><strong>${link(item.url, item.title || item.record)}</strong> <span class="quiet">· ${escape(item.record)}</span><br>${escape(item.reason)}</li>`).join('')}</ul></div>`;
}

function importerCard(item: ImporterStatus, now: number) {
  const failing = item.state === 'failing' && item.lastRun;
  const notice = failing ? `<div class="notice"><p><strong>Failing${item.failingSince ? ` since ${when(item.failingSince, now)}` : ''}</strong>${item.failedRuns ? ` · ${item.failedRuns} failed ${item.failedRuns === 1 ? 'import' : 'imports in a row'}` : ''}.
      The previous events from this source stay in the agenda, but they are not updated.</p><pre>${escape(item.lastRun!.error || 'No error message was recorded.')}</pre></div>`
    : item.state === 'stale' ? '<div class="notice"><p><strong>No successful import in the last day and a half.</strong> Check the import timer on the server.</p></div>' : '';
  const history = item.runs.map(run => `<tr class="run-${run.status}"><td>${escape(clock.format(new Date(run.startedAt)))}</td><td><span class="dot" aria-hidden="true"></span>${escape(runLabels[run.status])}</td>
    <td class="number">${run.status === 'success' ? run.events : '–'}</td><td class="note">${escape(run.error || (run.skipped.length ? `${run.skipped.length} skipped` : ''))}</td></tr>`).join('');
  return `<section class="importer state-${item.state}" aria-labelledby="importer-${escape(item.source)}">
    <div class="importer-heading"><h2 id="importer-${escape(item.source)}">${link(item.url, item.name)}</h2><span class="badge">${escape(labels[item.state])}</span></div>
    <dl>
      <div><dt>Last import</dt><dd>${item.lastRun ? `${when(item.lastRun.finishedAt || item.lastRun.startedAt, now)} · ${escape(runLabels[item.lastRun.status])}` : '<span class="quiet">never</span>'}</dd></div>
      <div><dt>Last success</dt><dd>${when(item.lastSuccess?.finishedAt, now)}${item.lastSuccess ? ` · ${item.lastSuccess.events} events` : ''}</dd></div>
      <div><dt>Upcoming events from this source</dt><dd>${item.upcomingEvents}</dd></div>
    </dl>
    ${notice}
    ${item.lastRun ? skippedList(item.lastRun) : ''}
    ${history ? `<details${failing ? ' open' : ''}><summary>Recent imports</summary><table><thead><tr><th>Started</th><th>Result</th><th class="number">Events</th><th class="note">Note</th></tr></thead><tbody>${history}</tbody></table></details>` : ''}
  </section>`;
}

function mergesCard(merges: ScraperStatus['merges'], now: number) {
  const rows = merges.recent.map(item => `<tr><td>${escape(clock.format(new Date(item.mergedAt)))}</td>
    <td><a href="/es/eventos/${encodeURIComponent(item.eventId)}">${escape(item.title || item.eventId)}</a></td><td>${escape(item.reason)}</td><td class="note">${escape(item.id)}</td></tr>`).join('');
  return `<section class="importer" aria-labelledby="merges">
    <div class="importer-heading"><h2 id="merges">Merged duplicates</h2><span class="badge">${merges.lastWeek} in the last 7 days</span></div>
    <p class="quiet merges-intro">When two sources list the same event, the import keeps one event. The other ID still leads to it, so saved plans and shared links work.
      Run <code>npm run duplicates</code> to see what the next import would merge.</p>
    ${rows ? `<details><summary>Latest merges${merges.recent[0] ? ` · ${when(merges.recent[0].mergedAt, now)}` : ''}</summary><table><thead><tr><th>Merged</th><th>Kept event</th><th>Evidence</th><th class="note">Removed ID</th></tr></thead><tbody>${rows}</tbody></table></details>`
      : '<p class="quiet merges-intro">No duplicates merged yet.</p>'}
  </section>`;
}

const styles = `
@font-face{font-family:'DM Sans';font-weight:400;font-display:swap;src:url('/fonts/dm-sans-400.ttf') format('truetype')}
@font-face{font-family:'DM Sans';font-weight:700;font-display:swap;src:url('/fonts/dm-sans-700.ttf') format('truetype')}
@font-face{font-family:'Space Grotesk';font-weight:700;font-display:swap;src:url('/fonts/space-grotesk-700.ttf') format('truetype')}
:root{--paper:#f8f9f6;--ink:#19211f;--muted:#5f6862;--line:#dfe3da;--coral:#ff674f;--lime:#def590;--ok:#2f6b3a;--ok-bg:#e3f2d4;--warn:#7a5200;--warn-bg:#fdefc8;--bad:#a12c1b;--bad-bg:#ffe1da}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 'DM Sans',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:920px;margin:0 auto;padding:40px 24px 60px}a{color:inherit;text-underline-offset:3px}a:focus-visible,summary:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid var(--coral);outline-offset:3px}
h1,h2,h3{font-family:'Space Grotesk',sans-serif;margin:0;letter-spacing:-.02em}h1{font-size:34px;line-height:1.1}h2{font-size:22px}h3{font-size:16px;margin-bottom:6px}p{margin:0}
.eyebrow{font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}.quiet{color:var(--muted)}
.overview{display:flex;flex-direction:column;gap:12px;padding-bottom:28px;border-bottom:1px solid var(--line)}.headline{font-size:19px;font-weight:700}
.facts{display:flex;flex-wrap:wrap;gap:8px 28px;font-size:14px;color:var(--muted)}.facts strong{color:var(--ink)}
.importer{background:#fff;border:1px solid var(--line);border-left:6px solid var(--line);border-radius:12px;padding:22px 24px;margin-top:20px}
.importer-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.importer-heading a{text-decoration:none}.importer-heading a:hover{text-decoration:underline}
.badge{font-size:13px;font-weight:700;padding:5px 12px;border-radius:20px;background:var(--line)}
.state-ok{border-left-color:var(--ok)}.state-ok .badge{background:var(--ok-bg);color:var(--ok)}
.state-warning,.state-stale{border-left-color:#e0a800}.state-warning .badge,.state-stale .badge{background:var(--warn-bg);color:var(--warn)}
.state-failing,.state-never{border-left-color:var(--coral)}.state-failing .badge,.state-never .badge{background:var(--bad-bg);color:var(--bad)}
dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin:18px 0 0}dt{font-size:13px;color:var(--muted)}dd{margin:2px 0 0;font-size:15px;font-weight:700}dd .quiet{font-weight:400}
.notice{margin-top:18px;padding:14px 16px;border-radius:9px;background:var(--bad-bg);color:#5c1a10;font-size:15px}.state-stale .notice{background:var(--warn-bg);color:#4d3400}
pre{margin:10px 0 0;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
.skipped{margin-top:18px;padding:14px 16px;border-radius:9px;background:var(--warn-bg);color:#4d3400;font-size:15px}.skipped ul{margin:10px 0 0;padding-left:20px}.skipped li+li{margin-top:8px}.skipped .quiet{color:#7a6230}
details{margin-top:18px}summary{cursor:pointer;font-weight:700;font-size:14px}table{width:100%;border-collapse:collapse;margin-top:10px;font-size:14px}
th{text-align:left;font-size:12px;color:var(--muted);font-weight:700;padding:6px 8px;border-bottom:1px solid var(--line)}td{padding:7px 8px;border-bottom:1px solid #eef0ea;vertical-align:top}
.number{text-align:right}.note{color:var(--muted);overflow-wrap:anywhere}.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:7px;background:var(--muted)}
.run-success .dot{background:var(--ok)}.run-failed .dot,.run-interrupted .dot{background:var(--coral)}.run-running .dot{background:#e0a800}
code{font:13px ui-monospace,SFMono-Regular,Menlo,monospace}.merges-intro{margin-top:10px;font-size:15px}
footer{margin-top:32px;font-size:14px;color:var(--muted)}footer p+p{margin-top:6px}
.key-form{max-width:380px;margin:12vh auto 0;display:flex;flex-direction:column;gap:14px}.key-form label{font-weight:700;font-size:14px}
.key-form input{font:inherit;padding:12px 14px;border:1px solid var(--line);border-radius:8px;background:#fff}.key-form button{font:inherit;font-weight:700;padding:12px 18px;border:0;border-radius:8px;background:var(--coral);color:#fff;cursor:pointer}
.error{color:var(--bad);font-weight:700}
@media(max-width:640px){main{padding:28px 18px 48px}h1{font-size:28px}dl{grid-template-columns:1fr}.importer{padding:18px}.note{display:none}}
`;
const page = (title: string, body: string) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${escape(title)} · La Cultureta</title><link rel="icon" href="/branding/favicon-v2.ico"><style>${styles}</style></head><body>${body}</body></html>`;

export function renderStatusPage(status: ScraperStatus) {
  const now = Date.parse(status.checkedAt);
  return page('Importer status', `<main>
  <div class="overview">
    <p class="eyebrow">La Cultureta · Importer status</p>
    <h1>${escape(headline(status))}</h1>
    <div class="facts"><span><strong>${status.upcomingEvents}</strong> upcoming events in the agenda</span><span>Checked ${when(status.checkedAt, now)}</span><span>Next import ${when(status.nextImport, now)}</span><a href="/status">Refresh</a></div>
  </div>
  ${status.importers.map(item => importerCard(item, now)).join('')}
  ${mergesCard(status.merges, now)}
  <footer><p>Times are Madrid time. Imports run every six hours. When a source fails, its previous events stay in the agenda until a later import succeeds.</p>
  <p>A record with invalid data, such as an end date before its start date, is skipped. The rest of its source is still imported. If many records are invalid at once, the source probably changed its format, so the whole import stops.</p></footer>
</main>`);
}

export function renderKeyForm(wrongKey = false) {
  return page('Importer status', `<main><form class="key-form" method="post" action="/status">
    <p class="eyebrow">La Cultureta · Importer status</p><h1>Enter the status key</h1>
    ${wrongKey ? '<p class="error" role="alert">This key is not correct.</p>' : ''}
    <label for="key">Key</label><input id="key" name="key" type="password" autocomplete="current-password" required autofocus>
    <button type="submit">Show status</button></form></main>`);
}
