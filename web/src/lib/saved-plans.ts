import { EVENT_ID_PATTERN } from './types';

/** The plans that this browser saved, newest first. */
export const savedPlansKey = 'lacultureta.saved.v2';
export function readSavedPlans(stored: string | null): string[] {
  try {
    const ids = JSON.parse(stored || '[]');
    return Array.isArray(ids) ? ids.filter((id: unknown) => typeof id === 'string' && EVENT_ID_PATTERN.test(id)).slice(0, 100) : [];
  } catch { return []; }
}
export const togglePlan = (ids: string[], id: string) => ids.includes(id) ? ids.filter(item => item !== id) : [id, ...ids].slice(0, 100);
