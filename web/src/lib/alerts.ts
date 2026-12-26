import { z } from 'zod';
import { addDays } from './dates';
import { dictionary, eventDate } from './i18n';
import { profiles, type ProfileId } from './profiles';
import { categories, type Category, type Language } from './types';

/**
 * An alert is one answer to "which plans, and when do you want to know?". A device has up to `maxAlerts`.
 * instant: soon after an import finds a new event. daily: one summary of the new events, from 18:00.
 * weekend: on Friday, what is on this weekend. week: on Sunday, what is on from Monday to Sunday.
 */
export const alertTimings = ['instant', 'daily', 'weekend', 'week'] as const;
export type AlertTiming = typeof alertTimings[number];
export const maxAlerts = 10, maxAlertVenues = 20;
type AlertCategory = Exclude<Category, 'all'>;
const isCategory = (value: Category): value is AlertCategory => value !== 'all';
export const alertSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  audience: z.enum(['all', 'family']).default('all'),
  categories: z.array(z.enum(categories)).max(categories.length).transform(values => [...new Set(values.filter(isCategory))]).default([]),
  venues: z.array(z.string().regex(/^(?:city|venue|unresolved)-[a-z0-9-]{1,80}$/)).max(maxAlertVenues).transform(values => [...new Set(values)]).default([]),
  days: z.enum(['any', 'weekend']).default('any'),
  timing: z.enum(alertTimings),
});
export type Alert = z.infer<typeof alertSchema>;
export const announcesNewEvents = (alert: Pick<Alert, 'timing'>) => alert.timing === 'instant' || alert.timing === 'daily';

/** The alerts that a cultural profile starts with, and the ones that preferences saved before alerts existed turn into. */
export function profileAlerts(profile: ProfileId, chosen: readonly Category[] = [], kinds = { newEvents: true, weekend: true }): Alert[] {
  const own = profiles[profile].categories.filter(isCategory), kept = chosen.filter(isCategory).filter(category => !own.length || own.includes(category));
  const base = { audience: profile === 'family' ? 'family' as const : 'all' as const, categories: [...(kept.length ? kept : own)], venues: [], days: 'any' as const };
  return [...(kinds.newEvents ? [{ ...base, id: 'new', timing: 'daily' as const }] : []), ...(kinds.weekend ? [{ ...base, id: 'weekend', timing: 'weekend' as const }] : [])];
}

const weekday = (day: string) => new Date(day + 'T12:00:00Z').getUTCDay();
/** Whether an event is still on during a Friday, Saturday or Sunday: the same days as the "this weekend" filter. */
export function isOnWeekend(start: string, end: string, today: string) {
  for (let day = start > today ? start : today, checked = 0; day <= end && checked < 7; day = addDays(day, 1), checked++) if ([0, 5, 6].includes(weekday(day))) return true;
  return false;
}
export interface AlertEvent { category: Category; familyAudience: number | boolean; venueIds: string[]; startDate: string; endDate: string }
export function matchesAlert(event: AlertEvent, alert: Omit<Alert, 'id' | 'timing'>, today: string) {
  return (alert.audience === 'all' || !!event.familyAudience) &&
    (!alert.categories.length || alert.categories.some(category => category === event.category)) &&
    (!alert.venues.length || alert.venues.some(venue => event.venueIds.includes(venue))) &&
    (alert.days === 'any' || isOnWeekend(event.startDate, event.endDate, today));
}

/** A short name for an alert, such as "Infantil · Fin de semana". Empty when it covers the whole agenda. */
export function alertLabel(alert: Omit<Alert, 'id'>, language: Language, venueNames: ReadonlyMap<string, string>) {
  const eu = language === 'eu', names = alert.venues.map(id => venueNames.get(id)).filter(name => !!name);
  const places = !alert.venues.length ? '' : names.length && alert.venues.length <= 2 ? names.join(', ') : eu ? `${alert.venues.length} leku` : `${alert.venues.length} ${alert.venues.length === 1 ? 'lugar' : 'lugares'}`;
  return [alert.audience === 'family' && (eu ? 'Haurrentzat' : 'Infantil'), alert.categories.map(category => dictionary(language).categories[category]).join(', '), places,
    alert.days === 'weekend' && alert.timing !== 'weekend' && (eu ? 'Asteburua' : 'Fin de semana')].filter(Boolean).join(' · ');
}
/** The day of an event in a notification: "sáb 2 ene", or its last day when it has already started. */
export function alertDate(start: string, end: string, today: string, language: Language) {
  if (start < today) return language === 'eu' ? `${eventDate(end, end, language)} arte` : `hasta ${eventDate(end, end, language)}`;
  return `${(language === 'eu' ? ['ig', 'al', 'ar', 'az', 'og', 'or', 'lr'] : ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'])[weekday(start)]} ${eventDate(start, start, language)}`;
}
