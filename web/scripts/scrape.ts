import { db, storedUpcomingEvents } from '../src/lib/db';
import { fetchEvents } from '../src/lib/scrapers/kulturklik';
import { fetchDonostiaEvents, fetchTabakaleraEvents, type DirectEvent } from '../src/lib/scrapers/direct';
import { feverCredentials, fetchFeverEvents } from '../src/lib/scrapers/fever';
import { mergeImports, type ExistingOrigin } from '../src/lib/scrapers/merge';
import { SourceFetcher } from '../src/lib/scrapers/http';
import { madridToday } from '../src/lib/dates';
import { persistSnapshot, type ImportRun } from '../src/lib/scrapers/import-store';
import { deduplicateStoredEvents } from '../src/lib/scrapers/dedupe';
import { uniqueSkipped, type SkippedRecord } from '../src/lib/scrapers/skipped';
import { venueCoverage } from '../src/lib/venues';
import type { ImportedEvent } from '../src/lib/types';

async function main() {
  const database = db(), started = new Date().toISOString(), today=madridToday();
  const client=new SourceFetcher();
  const dryRun=process.argv.includes('--dry-run'),directOnly=process.argv.includes('--direct-only');
  const selected=process.argv.find(argument=>argument.startsWith('--source='))?.split('=')[1];
  const results: ImportRun[]=[];
  const direct:DirectEvent[]=[];
  let fallback:ImportedEvent[]=[];
  try {
    // Fever needs credentials (see src/lib/scrapers/fever.ts). Without them it is skipped, and the status page does not list it.
    const fetchers:[string,(client:SourceFetcher,found:SkippedRecord[])=>Promise<DirectEvent[]>][]=[['donostia-kultura',fetchDonostiaEvents],['tabakalera',fetchTabakaleraEvents]];
    if(feverCredentials())fetchers.push(['fever',(_client,found)=>fetchFeverEvents(found)]);
    for(const [source,fetcher] of fetchers) {
      if(selected&&selected!==source)continue;
      const runId=dryRun?undefined:database.prepare("INSERT INTO scraper_runs(source,started_at,status) VALUES (?,?,'running')").run(source,started).lastInsertRowid;
      const found:SkippedRecord[]=[];
      try {
        const events=await fetcher(client,found),skipped=uniqueSkipped(found);
        if(!events.length)throw new Error('Empty direct agenda; keeping previous records');
        const previous=database.prepare("SELECT event_count AS count FROM scraper_runs WHERE source=? AND status='success' ORDER BY id DESC LIMIT 1").get(source) as {count:number}|undefined;
        if(previous&&previous.count>20&&events.length<previous.count/2)throw new Error('Unexpected loss of over half the direct agenda; keeping previous records');
        direct.push(...events);
        results.push({source,status:'success',count:events.length,skipped,runId});
        console.log(JSON.stringify({source,status:'fetched',events:events.length,cancelled:events.filter(e=>e.cancelled).length,skipped}));
      } catch(error) {
        const message=error instanceof Error?error.message:String(error);
        results.push({source,status:'failed',count:0,error:message,skipped:uniqueSkipped(found),runId});
        console.error(JSON.stringify({source,status:'failed',error:message}));
      }
    }
    if(!directOnly&&!selected) {
      const runId=dryRun?undefined:database.prepare("INSERT INTO scraper_runs(source,started_at,status) VALUES ('kulturklik',?,'running')").run(started).lastInsertRowid;
      const skipped:SkippedRecord[]=[];
      try { fallback=await fetchEvents(skipped);results.push({source:'kulturklik',status:'success',count:fallback.length,skipped,runId}); }
      catch(error){results.push({source:'kulturklik',status:'failed',count:0,error:(error as Error).message,skipped,runId});}
    }
    const stored=storedUpcomingEvents(today);
    const origins=database.prepare('SELECT source,origin_key,event_id FROM event_origins').all() as ExistingOrigin[];
    const merged=mergeImports(fallback,direct,stored,origins);
    // A dry run stores nothing, so it shows the duplicates among the events stored now.
    const duplicates=dryRun?deduplicateStoredEvents(database,today,false):persistSnapshot(merged,results,started,today);
    console.log(JSON.stringify({status:results.every(r=>r.status==='success')?'success':'partial',dryRun,venues:dryRun?undefined:venueCoverage(database),events:merged.events.length,directEvents:direct.length,matchedExisting:merged.matched,newDirect:merged.newDirect,duplicates,fetching:client.metrics,sources:results.map(({runId,...result})=>result)}));
    if(!results.some(result=>result.status==='success'))process.exitCode=1;
  } finally {await client.close();database.close();}
}
main().catch(error=>{console.error(error instanceof Error?error.message:String(error));process.exitCode=1});
