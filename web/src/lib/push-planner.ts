import { createHash } from 'node:crypto';
import { currentEventId, db } from './db';
import { alertDate, alertLabel, announcesNewEvents, matchesAlert, type Alert, type AlertEvent, type AlertTiming } from './alerts';
import { addDays, dateWindow, madridToday } from './dates';
import { familyAudienceSql } from './audience-sql';
import { activeEvent } from './events';
import { currentVenueIds, venueNames } from './venues';
import { notificationPreferencesSchema, type NotificationPreferences } from './notification-preferences';
import type { PushSubscriber } from './push-store';
import { markPushUrl, type PushKind } from './attribution';
import type { CultureEvent, Language } from './types';

export interface PushPayload { title: string; body: string; url: string; tag: string }
export interface PushPlan {
  key: string; kind: PushKind; payload: PushPayload;
  /** Alerts that looked for new events, with the time up to which they are done. */
  checks?: { alertId: string; at: string }[];
  announced?: string[]; savedState?: { id: string; fingerprint: string }[];
}
type SavedEvent = Omit<CultureEvent, 'status'> & { status: 'active' | 'cancelled' | 'withdrawn'; fingerprint: string; esTitle: string; esHours: string; esPlace: string };
const dailyLimit = 2;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const eventSelect = `SELECT ${familyAudienceSql} AS familyAudience,e.id,e.category,e.start_date AS startDate,e.end_date AS endDate,t.title,t.description,t.hours,t.place,
  es.title AS esTitle,es.description AS esDescription,es.hours AS esHours,es.place AS esPlace FROM events e
  JOIN event_translations t ON t.event_id=e.id AND t.language=?
  JOIN event_translations es ON es.event_id=e.id AND es.language='es'`;
type Suggestion = Pick<CultureEvent,'id'|'title'|'startDate'|'endDate'> & AlertEvent & { firstSeen: string };
/** Active events with both translations, in the same order as the event cards: long exhibitions go last. */
function suggestions(language: Language, day: string, where: string, ...values: string[]): Suggestion[] {
  const rows=db().prepare(`SELECT e.id,e.category,e.start_date AS startDate,e.end_date AS endDate,f.first_seen_at AS firstSeen,t.title,${familyAudienceSql} AS familyAudience,
    (SELECT GROUP_CONCAT(ev.venue_id) FROM event_venues ev WHERE ev.event_id=e.id) AS venueIds
    FROM events e JOIN event_translations t ON t.event_id=e.id AND t.language=? JOIN event_first_seen f ON f.event_id=e.id
    WHERE e.end_date>=? AND ${activeEvent} AND ${where}
    ORDER BY CASE WHEN julianday(e.end_date)-julianday(e.start_date)>14 THEN 1 ELSE 0 END,MAX(e.start_date,?),t.hours,e.id`)
    .all(language,day,...values,day) as (Omit<Suggestion,'venueIds'>&{venueIds:string|null})[];
  return rows.map(row=>({...row,venueIds:row.venueIds?.split(',')||[]}));
}
const matching = (events: Suggestion[], alert: Alert, day: string) => {
  const current={...alert,venues:currentVenueIds(db(),alert.venues)};
  return events.filter(event=>matchesAlert(event,current,day));
};
/** The days that a summary covers. An alert for new events has no last day. */
function alertWindow(timing: AlertTiming, day: string): [string, string | null] {
  if(timing==='weekend')return dateWindow('weekend',day);
  if(timing==='week'){const monday=addDays(day,(8-new Date(day+'T12:00:00Z').getUTCDay())%7||7);return [monday,addDays(monday,6)];}
  return [day,null];
}
function eventsInWindow(language: Language, timing: AlertTiming, day: string) {
  const [from,to]=alertWindow(timing,day);
  return suggestions(language,day,'e.end_date>=? AND e.start_date<=?',from,to||'9999-12-31');
}
/** What an alert would find in today's agenda, to show while someone is editing it. */
export function previewAlert(alert: Alert, language: Language, now = new Date()) {
  const day=madridToday(now),events=matching(eventsInWindow(language,alert.timing,day),alert,day);
  return {total:events.length,examples:events.slice(0,3).map(({id,title,startDate,endDate})=>({id,title,date:alertDate(startDate,endDate,day,language)}))};
}
/** Push services accept messages of about 4 KB, so a longer list opens the agenda instead. */
const maxLinkedEvents = 80;
function suggestionPlan(key: string, timing: AlertTiming, alerts: Alert[], events: Suggestion[], language: Language, day: string): PushPlan {
  const eu=language==='eu',kind:PushKind=announcesNewEvents({timing})?'new':timing as 'weekend'|'week',total=events.length;
  const label=alerts.length===1?alertLabel(alerts[0],language,alerts[0].venues.length?venueNames(db(),language):new Map()):'';
  const heading={new:eu?'Plan berriak zuretzat':'Nuevos planes para ti',weekend:eu?'Zure asteburuko kultura':'Tu fin de semana cultural',week:eu?'Zure hurrengo astea':'Tu próxima semana'}[kind];
  const count=kind==='new'?`${total} ${eu?'plan berri':total===1?'plan nuevo':'planes nuevos'}`:`${total} ${eu||total===1?'plan':'planes'}`;
  const [from,to]=alertWindow(timing,day),link=new URLSearchParams();
  if(total<=maxLinkedEvents)link.set('ids',events.map(event=>event.id).join(','));
  else {
    if(kind==='weekend')link.set('period','weekend');
    if(kind==='week'){link.set('period','custom');link.set('from',from);link.set('to',to!);}
    if(alerts.length===1&&alerts[0].categories.length===1)link.set('category',alerts[0].categories[0]);
  }
  const url=total===1?`/${language}/eventos/${events[0].id}`:`/${language}${link.size?'?'+link:''}`;
  return {...message(key,kind,label?`${heading}: ${label}`:heading,`${count}: ${events.slice(0,3).map(event=>`${event.title} (${alertDate(event.startDate,event.endDate,day,language)})`).join(' / ')}`,url),announced:events.map(event=>event.id)};
}
function message(key: string, kind: PushKind, title: string, body: string, url: string): PushPlan {
  return {key,kind,payload:{title:title.slice(0,110),body:body.length>230?body.slice(0,229)+'…':body,url:markPushUrl(url,kind),tag:hash(key).slice(0,24)}};
}
/** The message of one alert as if every event it finds were due now. For local tests: it ignores the clock, the limits and earlier deliveries. */
export function samplePlan(alert: Alert, language: Language, now = new Date()): PushPlan | undefined {
  const day=madridToday(now),events=matching(eventsInWindow(language,alert.timing,day),alert,day);
  if(events.length)return suggestionPlan(`sample:${alert.id}:${now.toISOString()}`,alert.timing,[alert],events,language,day);
}
/** Called when a device saves its alerts. A new alert starts now, so it never announces the events that are already in the agenda. */
export function startAlertChecks(subscriber: {id:string;preferences?:string;last_new_check?:string}, alerts: Alert[], now: Date) {
  const database=db(),news=alerts.filter(announcesNewEvents);
  const before=subscriber.preferences?notificationPreferencesSchema.safeParse(JSON.parse(subscriber.preferences)).data?.alerts.filter(announcesNewEvents).map(alert=>alert.id)||[]:[];
  database.prepare(`DELETE FROM push_alert_checks WHERE subscription_id=? AND alert_id NOT IN (${news.map(()=>'?').join(',')})`).run(subscriber.id,...news.map(alert=>alert.id));
  for(const alert of news)database.prepare('INSERT OR IGNORE INTO push_alert_checks VALUES (?,?,?)')
    .run(subscriber.id,alert.id,before.includes(alert.id)&&subscriber.last_new_check||now.toISOString());
}
function saveChecks(subscriberId: string, checks: PushPlan['checks'] = []) {
  for(const check of checks)db().prepare('INSERT INTO push_alert_checks VALUES (?,?,?) ON CONFLICT(subscription_id,alert_id) DO UPDATE SET checked_at=excluded.checked_at').run(subscriberId,check.alertId,check.at);
}
export function madridClock(now: Date) {
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',hour:'2-digit',hourCycle:'h23'}).formatToParts(now);
  return {day:madridToday(now),hour:Number(parts.find(part=>part.type==='hour')?.value)};
}
export function notificationTtl(now = new Date()) {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now);
  const value=(kind:string)=>Number(parts.find(part=>part.type===kind)?.value);
  const hour=value('hour');
  return hour<9||hour>=21?0:Math.min(7200,Math.max(0,(21-hour)*3600-value('minute')*60-value('second')));
}
export function savedSnapshot(subscriber: Pick<PushSubscriber, 'id'>, preferences: NotificationPreferences): SavedEvent[] {
  const database=db();
  // A device can still hold the ID of a merged duplicate.
  const savedIds=[...new Set(preferences.savedIds.map(currentEventId))];
  if(!savedIds.length) { database.prepare('DELETE FROM push_saved_state WHERE subscription_id=?').run(subscriber.id);return []; }
  const marks=savedIds.map(()=>'?').join(',');
  database.prepare(`DELETE FROM push_saved_state WHERE subscription_id=? AND event_id NOT IN (${marks})`).run(subscriber.id,...savedIds);
  const rows=database.prepare(`${eventSelect} WHERE e.id IN (${marks})`).all(preferences.language,...savedIds) as SavedEvent[];
  for(const event of rows) {
    const origins=database.prepare("SELECT active,cancelled FROM event_origins WHERE event_id=? AND source<>'kulturklik'").all(event.id) as {active:number;cancelled:number}[];
    event.status=origins.some(origin=>origin.cancelled)?'cancelled':origins.length&&!origins.some(origin=>origin.active)?'withdrawn':'active';
    const previous=database.prepare('SELECT fingerprint FROM push_saved_state WHERE subscription_id=? AND event_id=?').get(subscriber.id,event.id) as {fingerprint:string}|undefined;
    const previousEnd=previous?.fingerprint.match(/^(\d{4}-\d{2}-\d{2})\|/)?.[1];
    const expectedEnd=event.status==='active'?event.endDate:previousEnd||event.endDate;
    // Keep the last scheduled end date when a source expires a cancelled or withdrawn record.
    event.fingerprint=expectedEnd+'|'+hash(JSON.stringify([event.esTitle,event.startDate,event.status==='active'?event.endDate:event.status,event.esHours,event.esPlace,event.status]));
    database.prepare('INSERT OR IGNORE INTO push_saved_state VALUES (?,?,?)').run(subscriber.id,event.id,event.fingerprint);
  }
  return rows;
}
export function commitPlan(subscriberId: string, plan: PushPlan, now: Date) {
  const database=db();
  database.transaction(()=>{
    database.prepare('INSERT OR IGNORE INTO push_deliveries VALUES (?,?,?,?)').run(subscriberId,plan.key,plan.kind,now.toISOString());
    saveChecks(subscriberId,plan.checks);
    // An event can disappear between the plan and the delivery, when an import merges it with a duplicate.
    for(const id of plan.announced||[])database.prepare('INSERT OR IGNORE INTO push_announced SELECT ?,id,? FROM events WHERE id=?').run(subscriberId,now.toISOString(),id);
    for(const event of plan.savedState||[])database.prepare('UPDATE push_saved_state SET fingerprint=? WHERE subscription_id=? AND event_id=?').run(event.fingerprint,subscriberId,event.id);
  })();
}
export function planForSubscriber(subscriber: PushSubscriber, now = new Date()): PushPlan | undefined {
  const preferences=notificationPreferencesSchema.parse(JSON.parse(subscriber.preferences)), database=db();
  const {day,hour}=madridClock(now);
  const saved=savedSnapshot(subscriber,preferences);
  const changes=saved.filter(event=>{
    const previous=database.prepare('SELECT fingerprint FROM push_saved_state WHERE subscription_id=? AND event_id=?').get(subscriber.id,event.id) as {fingerprint:string};
    // An organiser removing an event after its scheduled end is normal expiry, not a change alert.
    if(event.fingerprint.slice(0,10)<day&&event.startDate<day) {
      database.prepare('UPDATE push_saved_state SET fingerprint=? WHERE subscription_id=? AND event_id=?').run(event.fingerprint,subscriber.id,event.id);return false;
    }
    if(/^[a-f0-9]{64}$/.test(previous.fingerprint)&&event.fingerprint.endsWith(previous.fingerprint)) {
      database.prepare('UPDATE push_saved_state SET fingerprint=? WHERE subscription_id=? AND event_id=?').run(event.fingerprint,subscriber.id,event.id);return false;
    }
    return previous.fingerprint!==event.fingerprint;
  });
  if(!preferences.changes)for(const event of changes)database.prepare('UPDATE push_saved_state SET fingerprint=? WHERE subscription_id=? AND event_id=?').run(event.fingerprint,subscriber.id,event.id);
  if(hour<9||hour>=21)return;
  const dayStart = new Date(now); // Compare days in Madrid, including both DST transitions.
  dayStart.setTime(now.getTime()-26*3600000);
  const delivered=database.prepare('SELECT delivery_key,sent_at FROM push_deliveries WHERE subscription_id=? AND sent_at>=? ORDER BY sent_at DESC').all(subscriber.id,dayStart.toISOString()) as {delivery_key:string;sent_at:string}[];
  const sentToday=delivered.filter(row=>madridToday(new Date(row.sent_at))===day).length;
  if(sentToday>=dailyLimit)return;
  if(delivered[0]&&now.getTime()-Date.parse(delivered[0].sent_at)<30*60000)return;
  const seen=(key:string)=>!!database.prepare('SELECT 1 FROM push_deliveries WHERE subscription_id=? AND delivery_key=?').get(subscriber.id,key);
  const language=preferences.language,eu=language==='eu';
  const base=`/${language}`;
  if(preferences.changes&&changes.length) {
    const key='changes:'+hash(changes.map(event=>event.id+event.fingerprint).sort().join('|'));
    if(!seen(key))return {...message(key,'changes',eu?'Zure planen aldaketak':'Cambios en tus planes',`${changes[0].title}. ${eu?'Ikusi eguneratutako data, ordutegia eta egoera.':'Consulta la fecha, el horario y el estado actualizados.'}`,`${base}/eventos/${changes[0].id}`),savedState:changes.map(event=>({id:event.id,fingerprint:event.fingerprint}))};
  }
  // Messages with a fixed hour. While one is still due today, news about new events leaves room for it within the daily limit.
  let stillDue=0;
  const tomorrow=addDays(day,1),reminderKey='reminders:'+tomorrow;
  const plans=preferences.reminders?saved.filter(event=>event.startDate===tomorrow&&event.endDate>=tomorrow&&event.status==='active'):[];
  if(plans.length&&!seen(reminderKey)) {
    if(hour<18)stillDue++;
    else return message(reminderKey,'reminders',eu?'Bihar plan bat duzu':'Mañana tienes un plan',plans.map(event=>event.title+(event.hours?' · '+event.hours:'')).slice(0,2).join(' / '),base+'?saved=1');
  }
  const weekday=new Date(day+'T12:00:00Z').getUTCDay();
  for(const timing of ['weekend','week'] as const) {
    const alerts=preferences.alerts.filter(alert=>alert.timing===timing),key=timing+':'+day;
    if(!alerts.length||weekday!==(timing==='weekend'?5:0)||seen(key))continue;
    const found=collect(alerts,eventsInWindow(language,timing,day),day);
    if(!found.events.length)continue;
    if(hour<17)stillDue++;
    else return suggestionPlan(key,timing,found.alerts,found.events,language,day);
  }
  if(sentToday+stillDue>=dailyLimit)return;
  const dailyKey='new:'+day,dailyDue=hour>=18&&!seen(dailyKey);
  const due=preferences.alerts.filter(alert=>alert.timing==='instant'||alert.timing==='daily'&&dailyDue);
  if(!due.length)return;
  const announced=new Set((database.prepare('SELECT event_id AS id FROM push_announced WHERE subscription_id=?').all(subscriber.id) as {id:string}[]).map(row=>row.id));
  // An import can still be saving events that it first saw a moment ago, so the next check starts a little earlier.
  const checkedAt=new Date(now.getTime()-10*60000).toISOString();
  const since=new Map(due.map(alert=>[alert.id,(database.prepare('SELECT checked_at AS at FROM push_alert_checks WHERE subscription_id=? AND alert_id=?').get(subscriber.id,alert.id) as {at:string}|undefined)?.at||subscriber.last_new_check]));
  const checks=due.map(alert=>({alertId:alert.id,at:since.get(alert.id)!>checkedAt?since.get(alert.id)!:checkedAt}));
  const fresh=suggestions(language,day,'f.first_seen_at>? AND f.first_seen_at<=?',[...since.values()].sort()[0],now.toISOString()).filter(event=>!announced.has(event.id));
  const found=collect(due,fresh,day,(event,alert)=>event.firstSeen>since.get(alert.id)!);
  if(!found.events.length){saveChecks(subscriber.id,checks);return;}
  const key=found.alerts.some(alert=>alert.timing==='daily')?dailyKey:'instant:'+hash(found.events.map(event=>event.id).sort().join());
  return {...suggestionPlan(key,'instant',found.alerts,found.events,language,day),checks};
}
/** The events of several alerts together, once each and in agenda order, and the alerts that found something. */
function collect(alerts: Alert[], events: Suggestion[], day: string, due: (event: Suggestion, alert: Alert) => boolean = () => true) {
  const found=alerts.map(alert=>({alert,events:matching(events,alert,day).filter(event=>due(event,alert))})).filter(result=>result.events.length);
  return {alerts:found.map(result=>result.alert),events:events.filter(event=>found.some(result=>result.events.includes(event)))};
}
