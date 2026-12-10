import { db } from '../src/lib/db';
import { madridToday } from '../src/lib/dates';
import { findDuplicates, storedDedupeEvents } from '../src/lib/scrapers/dedupe';

// Lists the stored upcoming events that the import would merge as duplicates. It changes nothing.
const database = db();
try {
  const events = storedDedupeEvents(database, madridToday()), byId = new Map(events.map(event => [event.id, event]));
  const duplicates = findDuplicates(events);
  const describe = (id: string) => {
    const event = byId.get(id)!;
    return { id, title: event.titles[0], hours: event.hours, url: event.url, venues: event.venues, organisers: event.directSources };
  };
  for (const duplicate of duplicates) console.log(JSON.stringify({ reason: duplicate.reason, dates: byId.get(duplicate.id)!.startDate + '..' + byId.get(duplicate.id)!.endDate, merge: describe(duplicate.id), into: describe(duplicate.survivor) }, null, 1));
  console.log(JSON.stringify({ upcoming: events.length, duplicates: duplicates.length }));
} finally { database.close(); }
