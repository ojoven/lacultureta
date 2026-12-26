export const languages = ['es', 'eu'] as const;
export type Language = typeof languages[number];
export const EVENT_ID_PATTERN = /^(?:kk-\d{1,30}|dk-[a-f0-9]{24}|tb-\d+-\d+|fv-\d{1,20}(?:-\d{8})?)$/;
export const categories = ['all', 'music', 'cinema', 'theatre', 'art', 'literature', 'talks', 'workshops', 'other'] as const;
export type Category = typeof categories[number];
export type Source = 'donostia-kultura' | 'tabakalera' | 'kulturklik' | 'fever';
/** Sources whose events carry a visible label with the source's name, on cards and event pages. */
export const labelledSources: readonly Source[] = ['fever'];
export interface EventTranslation { title: string; description: string; place: string; price: string; hours: string; url: string; ticketUrl: string }
export interface ImportedEvent {
  id: string; source: Source; externalId: string; category: Category;
  startDate: string; endDate: string; image: string; eventLanguage: string;
  translations: Record<Language, EventTranslation>;
  /** Whether the source labels the event as being for children. Undefined when the source does not say. */
  family?: boolean;
}
export interface CultureEvent extends EventTranslation {
  id: string; source: Source; category: Category; startDate: string;
  endDate: string; image: string; eventLanguage: string; isFree: boolean;
  status?: 'cancelled' | 'withdrawn';
}
export interface EventPage {
  events: CultureEvent[]; total: number; page: number; pages: number; places: string[]; neighbourhoods: string[]; updatedAt: string | null;
  /** Requested IDs of merged duplicates, with the ID of the event each one was merged into. */
  aliases?: Record<string, string>;
}

export type MapEvent=Pick<CultureEvent,'id'|'source'|'category'|'title'|'startDate'|'endDate'|'hours'|'image'|'price'|'isFree'>;
export interface Venue { name: string; address: string | null; neighbourhood: string | null; latitude: number | null; longitude: number | null }
export interface MapVenue {
  id:string; name:string; address:string; neighbourhood:string|null;
  latitude:number; longitude:number; events:MapEvent[];
}
export interface EventMapPage {
  venues:MapVenue[]; total:number; mapped:number; missingLocations:number;
  places:string[]; neighbourhoods:string[]; updatedAt:string|null;
  tiles:{url:string;attribution:string;maxZoom:number};
}
