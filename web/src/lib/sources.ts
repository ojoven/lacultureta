import type { Source } from './types';

/**
 * The names of the event sources. This module has no 'use client' line, so server pages can read the names:
 * a value exported from a client module reaches a server component only as a reference, not as the object.
 */
export const sourceNames: Record<Source, string> = { 'donostia-kultura': 'Donostia Kultura', tabakalera: 'Tabakalera', kulturklik: 'Kulturklik', fever: 'Fever' };
