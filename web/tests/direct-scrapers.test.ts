import { test, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseDonostiaAgenda, parseTabakaleraAgenda, fetchDonostiaEvents, fetchTabakaleraEvents, tabakaleraPageUrl, type DirectEvent } from '../src/lib/scrapers/direct';
import { SourceFetcher, allowedUrl } from '../src/lib/scrapers/http';
import { mergeImports } from '../src/lib/scrapers/merge';
import { persistSnapshot } from '../src/lib/scrapers/import-store';
import { db, storeEvents, storedUpcomingEvents } from '../src/lib/db';
import { getEvent } from '../src/lib/events';
import { GET as downloadCalendar } from '../src/app/api/events/[id]/calendar/route';
import type { ImportedEvent } from '../src/lib/types';
import type { SkippedRecord } from '../src/lib/scrapers/skipped';

const directory=mkdtempSync(join(tmpdir(),'cultureta-direct-test-'));
process.env.DATABASE_PATH=join(directory,'test.sqlite');
mock.timers.enable({apis:['Date'],now:new Date('2026-11-24T12:00:00Z')});
after(()=>{db().close();rmSync(directory,{recursive:true,force:true});mock.timers.reset()});
const html=(lang:string)=>readFileSync(new URL(`./fixtures/direct/dk-${lang}.html`,import.meta.url),'utf8');
const tab=(lang:string)=>JSON.parse(readFileSync(new URL(`./fixtures/direct/tab-${lang}.json`,import.meta.url),'utf8'));
const today='2026-11-24';
const fixtureClient={get:async(url:string)=>({body:url.includes('donostiakultura')?html(url.includes('/eu/')?'eu':'es'):JSON.stringify(tab(url.includes('/eu/')?'eu':'es'))})} as unknown as SourceFetcher;

async function events(){return [...await fetchDonostiaEvents(fixtureClient),...await fetchTabakaleraEvents(fixtureClient)]}

test('the real DK agenda JSON-LD yields dates, prices and descriptions despite raw newlines',()=>{
  const parsed=parseDonostiaAgenda(html('es'),'es',today);
  assert.equal(parsed.length,3);assert.equal(parsed[0].startDate,'2026-11-24');
  assert.match(parsed[0].translation.description,/Visita guiada/);
  assert.equal(parsed[0].translation.hours,'');assert.equal(parsed[1].translation.hours,'17:30');
  assert.equal(parsed[1].translation.price,'0 €');
  assert.throws(()=>parseDonostiaAgenda('<html>Just a moment...</html>','es',today));
});
test('language matching uses source identity rather than array position',async()=>{
  const es=parseDonostiaAgenda(html('es'),'es',today),eu=parseDonostiaAgenda(html('eu'),'eu',today);
  assert.equal(es[0].matchKey,eu[0].matchKey);
  const direct=await fetchDonostiaEvents(fixtureClient);
  assert.match(direct[0].translations.es.description,/Visita guiada/);
  assert.match(direct[0].translations.eu.description,/bisita gidatua/i);
  assert.deepEqual(direct[0].translatedLanguages,['es','eu']);
});
test('Tabakalera page data produces future occurrences with stable bilingual session IDs',async()=>{
  const records=parseTabakaleraAgenda(tab('es'),'es',today);
  const workshop=records.find(record=>record.translation.title.startsWith('Atlas'))!;
  assert.equal(workshop.key,'14164-427091');assert.equal(workshop.category,'workshops');
  assert.equal(workshop.translation.place,'Medialab');assert.equal(workshop.translation.hours,'18:00–20:00');assert.equal(workshop.translation.price,'0 €');
  const direct=await fetchTabakaleraEvents(fixtureClient);
  assert.ok(direct.every(event=>event.translatedLanguages.includes('eu')));
  assert.ok(direct.every(event=>event.endDate>=today));
});
test('explicit cancellations are parsed and expired rather than published',async()=>{
  const document=tab('es');document.result.data.agendas.nodes.find((node:any)=>node.nid===14164).relationships.convocatorias[0].estado='Cancelado';
  assert.equal(parseTabakaleraAgenda(document,'es',today).find(record=>record.key==='14164-427091')?.cancelled,true);
  const event=(await events())[0];
  persistSnapshot(mergeImports([], [{...event,cancelled:true}]),[{source:event.source,status:'success',count:1}],new Date().toISOString(),today);
  assert.ok(getEvent(event.id,'es')!.endDate<today);
});
test('direct time corrections preserve the existing favourite ID and do not add a duplicate',async()=>{
  const event=(await events())[1];
  const fallback:ImportedEvent={...event,id:'kk-123456',externalId:'123456',translations:{es:{...event.translations.es,hours:'16:30'},eu:{...event.translations.eu,hours:'16:30'}}};
  const merged=mergeImports([fallback],[event],[fallback]);
  assert.equal(merged.events.length,1);assert.equal(merged.events[0].id,'kk-123456');
  assert.equal(merged.events[0].translations.es.hours,event.translations.es.hours);
});
test('a later fallback outage cannot replace verified direct information or retire its events',async()=>{
  const event=(await events())[2];
  const started=new Date().toISOString();
  const first=mergeImports([],[event]);persistSnapshot(first,[{source:event.source,status:'success',count:1}],started,today);
  const oldFallback={...event,id:'kk-8888',externalId:'8888',translations:{es:{...event.translations.es,hours:'08:00'},eu:{...event.translations.eu,hours:'08:00'}}};
  const origins=db().prepare('SELECT source,origin_key,event_id FROM event_origins').all() as any[];
  const second=mergeImports([oldFallback],[],storedUpcomingEvents(today),origins);
  assert.equal(second.events[0].id,event.id);assert.equal(second.events[0].translations.es.hours,event.translations.es.hours);
  persistSnapshot(second,[{source:event.source,status:'failed',count:0},{source:'kulturklik',status:'success',count:1}],new Date().toISOString(),today);
  assert.equal(getEvent(event.id,'es')?.endDate,event.endDate);
});
test('new direct-source IDs work in calendar downloads',async()=>{
  const event=(await events()).find(event=>event.source==='tabakalera')!;
  persistSnapshot(mergeImports([],[event]),[{source:event.source,status:'success',count:1}],new Date().toISOString(),today);
  const response=await downloadCalendar(new Request(`https://lacultureta.com/api/events/${event.id}/calendar`),{params:Promise.resolve({id:event.id})});
  assert.equal(response.status,200);assert.match(await response.text(),/BEGIN:VCALENDAR/);
});
test('joint DK and Tabakalera screenings keep one existing ID and both source origins',async()=>{
  const event=(await events())[1];
  const fallback:ImportedEvent={...event,id:'kk-777777',externalId:'777777',translations:{es:{...event.translations.es,place:'Tabakalera'},eu:{...event.translations.eu,place:'Tabakalera'}}};
  const tabEvent:DirectEvent={...event,id:'tb-1-2',externalId:'tb-1-2',originKey:'1-2',source:'tabakalera',translations:{es:{...event.translations.es,url:'https://www.tabakalera.eus/es/shared-film'},eu:{...event.translations.eu,url:'https://www.tabakalera.eus/eu/shared-film'}}};
  const merged=mergeImports([fallback],[event,tabEvent],[fallback]);
  assert.equal(merged.events.length,1);assert.equal(merged.events[0].id,fallback.id);
  assert.ok(merged.origins.some(origin=>origin.source==='donostia-kultura'));assert.ok(merged.origins.some(origin=>origin.source==='tabakalera'));
});
test('a withdrawn direct event cannot remain active through the stale fallback feed',async()=>{
  const original=(await events())[1];
  const event:DirectEvent={...original,id:'dk-'+ 'b'.repeat(24),externalId:'dk-'+ 'b'.repeat(24),originKey:'withdrawal-fixture',translations:{es:{...original.translations.es,url:'https://www.donostiakultura.eus/es/agenda/withdrawal-fixture'},eu:{...original.translations.eu,url:'https://www.donostiakultura.eus/eu/agenda/withdrawal-fixture'}}};
  const fallback={...event,id:'kk-999999',externalId:'999999'};
  const first=mergeImports([fallback],[event]);persistSnapshot(first,[{source:'donostia-kultura',status:'success',count:1},{source:'kulturklik',status:'success',count:1}],new Date().toISOString(),today);
  const old='2020-01-01T00:00:00Z';db().prepare("UPDATE event_origins SET last_seen_at=? WHERE source='donostia-kultura' AND origin_key=?").run(old,event.originKey);
  persistSnapshot(mergeImports([fallback],[]),[{source:'donostia-kultura',status:'success',count:50},{source:'kulturklik',status:'success',count:1}],new Date().toISOString(),today);
  assert.ok(getEvent(fallback.id,'es')!.endDate<today);
});
test('robots exclusions and a rate-limit cooldown apply to every alternate transport',async()=>{
  const nativeFetch=globalThis.fetch;let requests=0;
  const cacheDirectory=join(directory,'http-cache');
  globalThis.fetch=async(input)=>{requests++;return new Response(String(input).endsWith('/robots.txt')?'User-agent: *\nAllow: /\nDisallow: /private':'slow down',{status:String(input).endsWith('/robots.txt')?200:429,headers:{'Retry-After':'3600'}})};
  const first=new SourceFetcher({cacheDirectory,intervalMs:1000});
  try{
    await assert.rejects(first.get('https://www.tabakalera.eus/private'),/robots.txt disallows/);
    assert.equal(requests,1);
    await assert.rejects(first.get('https://www.tabakalera.eus/es/agenda-cultural-san-sebastian/'),/no alternate transport/);
    assert.equal(first.metrics.methods['chrome-http'],0);assert.equal(first.metrics.methods.chromium,0);
    const restarted=new SourceFetcher({cacheDirectory,intervalMs:1000});
    await assert.rejects(restarted.get('https://www.tabakalera.eus/es/another-page'),/cooling down/);
    assert.equal(requests,2);await restarted.close();
    assert.throws(()=>allowedUrl('https://127.0.0.1/private'),/allowlist/);
  }finally{globalThis.fetch=nativeFetch;await first.close()}
});
test('a Tabakalera session with reversed dates is skipped and reported, and the rest of the agenda is imported',()=>{
  const document=tab('es'),node=document.result.data.agendas.nodes.find((node:any)=>node.nid===14164),session=node.relationships.convocatorias[0];
  const expected=parseTabakaleraAgenda(tab('es'),'es',today).map(record=>record.key);
  // Both live typos: a future start with an end in the coming weeks, and a future start with an end already in the past.
  node.relationships.convocatorias.push({...session,pid:1,fecha:'2027-03-13',fechaFin:'2026-12-13'},{...session,pid:2,fecha:'2027-01-09',fechaFin:'2026-01-09'});
  // A session that is entirely in the past is ignored, as before.
  node.relationships.convocatorias.push({...session,pid:3,fecha:'2026-01-10',fechaFin:'2026-01-09'});
  const skipped:SkippedRecord[]=[];
  assert.deepEqual(parseTabakaleraAgenda(document,'es',today,skipped).map(record=>record.key),expected);
  assert.deepEqual(skipped.map(item=>[item.record,item.reason]),[['14164-1','End date 2026-12-13 is before start date 2027-03-13'],['14164-2','End date 2026-01-09 is before start date 2027-01-09']]);
  assert.match(skipped[0].url!,/^https:\/\/www\.tabakalera\.eus\/es\//);assert.ok(skipped[0].title);
});
test('many invalid Tabakalera records stop the import, because the format has probably changed',()=>{
  const document=tab('es'),node=document.result.data.agendas.nodes.find((node:any)=>node.nid===14164),session=node.relationships.convocatorias[0];
  for(let pid=1;pid<=4;pid++)node.relationships.convocatorias.push({...session,pid,fecha:'2027-03-13',fechaFin:'2026-12-13'});
  const skipped:SkippedRecord[]=[];
  assert.throws(()=>parseTabakaleraAgenda(document,'es',today,skipped),/Tabakalera has 4 invalid records/);
  assert.equal(skipped.length,4);
});
test('a Donostia Kultura event with reversed dates is skipped and the others are imported',()=>{
  const page=html('es'),first=page.indexOf('"startDate"'),value=page.slice(first).match(/"startDate"\s*:\s*"([^"]+)"/)![1];
  const broken=page.slice(0,first)+page.slice(first).replace(value,'2099-01-02T10:00:00');
  const skipped:SkippedRecord[]=[];
  assert.equal(parseDonostiaAgenda(broken,'es',today,skipped).length,parseDonostiaAgenda(page,'es',today).length-1);
  assert.equal(skipped.length,1);assert.match(skipped[0].reason,/is before start date 2099-01-02/);assert.match(skipped[0].record,/^https:\/\//);assert.equal(skipped[0].url,skipped[0].record);
});
test('Tabakalera links open a page that exists: its own page with a final slash, or the external page it links to',()=>{
  assert.equal(tabakaleraPageUrl('es','/funcion-de-noche'),'https://www.tabakalera.eus/es/funcion-de-noche/');
  assert.equal(tabakaleraPageUrl('eu','aulkiak/'),'https://www.tabakalera.eus/eu/aulkiak/');
  // With an external link, Tabakalera has no page of its own: /es/aulkiak returns 404.
  assert.equal(tabakaleraPageUrl('es','/aulkiak','https://www.eai.eus/agenda/aulkiak/'),'https://www.eai.eus/agenda/aulkiak/');
  // An internal reference cannot be resolved from the agenda data, so the agenda page is used.
  assert.equal(tabakaleraPageUrl('es','/kooperatiba-0','entity:node/13742'),'https://www.tabakalera.eus/es/agenda-cultural-san-sebastian/');
  assert.equal(tabakaleraPageUrl('eu','/kooperatiba-0','entity:node/13742'),'https://www.tabakalera.eus/eu/agenda-kulturala-donostia/');
  const document=tab('es'),node=document.result.data.agendas.nodes.find((node:any)=>node.nid===14164);
  node.enlaceExterno={uri:'https://kutxafundazioa.eus/es/agenda/concierto-amanda',title:''};
  const records=parseTabakaleraAgenda(document,'es',today);
  assert.equal(records.find(record=>record.key==='14164-427091')!.translation.url,'https://kutxafundazioa.eus/es/agenda/concierto-amanda');
  assert.equal(records.find(record=>record.key.startsWith('9328-'))!.translation.url,'https://www.tabakalera.eus/es/conoce-tabakalera-visita-guiada-es/');
});
test('source audience labels mark children’s events, also on other agenda pages and other Donostia Kultura sites',async()=>{
  const card=(id:number,path:string,label:string)=>`<li class="tarjeta" data-iditem="${id}"><h3 class="tarjeta__titulo"><a href="${path}">Card title</a></h3><p class="tarjeta__tipologia">${label}</p></li>`;
  const item=(name:string,url:string)=>({item:{'@type':'Event',name,url,startDate:'2026-12-31T17:00',endDate:'2026-12-31T17:00'}});
  const structured=`<script type="application/ld+json">${JSON.stringify({itemListElement:[item('Frozen','https://www.donostiakultura.eus/es/agenda/frozen'),
    item('Ene kantak','https://www.victoriaeugenia.eus/es/agenda-entradas/3-ene-kantak?ide=43453'),item('Noces','https://www.donostiakultura.eus/es/agenda/noces'),item('Taller de cómic','https://www.donostiakultura.eus/es/agenda/comic'),item('Sin etiqueta','https://www.donostiakultura.eus/es/agenda/sin'),
    ...Array.from({length:45},(_,index)=>item('Otro '+index,'https://www.donostiakultura.eus/es/agenda/otro-'+index))]})}</script>`;
  const pages:Record<string,string>={'':card(1,'/es/agenda/frozen','Infantil')+structured,'24':card(43453,'/es/agenda/ene-kantak-2027','Infantil')+card(3,'/es/agenda/noces','Danza')+card(4,'/es/agenda/comic','Infantil'),'48':card(5,'/es/agenda/otro-44','Música')};
  const requested:string[]=[];
  const client=(fail=false)=>({get:async(url:string)=>{const start=new URL(url).searchParams.get('paglimitstart')||'';requested.push(start);if(fail&&start)throw new Error('HTTP 500');return {body:pages[start]};}} as unknown as SourceFetcher);
  const found=await fetchDonostiaEvents(client());
  assert.deepEqual(found.slice(0,5).map(event=>event.family),[true,true,false,true,undefined]);
  assert.equal(found[2].category,'theatre');assert.equal(found[3].category,'workshops');
  // Titles come from the structured data unless the event is on the first page, as before.
  assert.equal(found[1].translations.es.title,'Ene kantak');
  // 50 events are on three pages. The site answers with an error after the last one.
  assert.deepEqual(requested,['','','24','48']);assert.equal(found.length,50);

  // A failed extra page loses no events, and a stored label survives it.
  const log=mock.method(console,'error',()=>{});
  const partial=await fetchDonostiaEvents(client(true));log.mock.restore();
  assert.equal(partial.length,50);assert.deepEqual(partial.slice(0,5).map(event=>event.family),[true,undefined,undefined,undefined,undefined]);
  const label=()=>db().prepare('SELECT family FROM event_family_labels WHERE event_id=?').get(found[1].id) as {family:number}|undefined;
  storeEvents([found[1]]);assert.equal(label()?.family,1);
  storeEvents([partial[1]]);assert.equal(label()?.family,1);
  storeEvents([{...found[1],family:false}]);assert.equal(label()?.family,0);

  const document=tab('es');document.result.data.agendas.nodes.find((node:any)=>node.nid===14164).relationships.publicoActividad=[{name:'Público general'},{name:'Infantil y familias'}];
  const records=parseTabakaleraAgenda(document,'es',today);
  assert.equal(records.find(record=>record.key==='14164-427091')?.family,true);
  assert.ok(records.some(record=>record.family===false));
});
test('one source that labels an event as being for children is enough',async()=>{
  const event=(await events())[1],fallback:ImportedEvent={...event,id:'kk-777',externalId:'777',family:true};
  assert.equal(mergeImports([fallback],[{...event,family:false}]).events[0].family,true);
  assert.equal(mergeImports([{...fallback,family:undefined}],[{...event,family:false}]).events[0].family,false);
  assert.equal(mergeImports([{...fallback,family:undefined}],[{...event,family:undefined}]).events[0].family,undefined);
});
