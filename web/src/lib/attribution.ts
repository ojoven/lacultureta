/**
 * Attribution markers for traffic that crosses the site's boundary:
 * notification opens coming in, and ticket clicks going out to organisers.
 */

export const pushKinds = ['changes', 'reminders', 'weekend', 'week', 'new'] as const;
export type PushKind = typeof pushKinds[number];

/** Adds `ref=push&kind=…` to a same-site notification path, so the open can be counted. */
export function markPushUrl(path: string, kind: PushKind) {
  const [pathname, search = ''] = path.split('?', 2);
  const params = new URLSearchParams(search);
  params.set('ref', 'push');
  params.set('kind', kind);
  return `${pathname}?${params}`;
}

/** Reads a push marker. `search` is the URL without the marker, to put back in the address bar. */
export function readPushOpen(search: string): { kind: PushKind | 'unknown'; search: string } | undefined {
  const params = new URLSearchParams(search);
  if (params.get('ref') !== 'push') return;
  const kind = params.get('kind');
  params.delete('ref');
  params.delete('kind');
  return { kind: pushKinds.find(value => value === kind) || 'unknown', search: params.size ? `?${params}` : '' };
}

/**
 * Tags an organiser's ticket link with `utm_source=lacultureta`, so their own analytics show the sales we bring.
 * The rest of the query string is kept as written: some organisers already set utm_medium and utm_campaign
 * for partners and expect the partner to add only the source.
 */
export function ticketLink(url: string) {
  try { if (!['http:', 'https:'].includes(new URL(url).protocol)) return url; } catch { return url; }
  const hashAt = url.indexOf('#'), hash = hashAt < 0 ? '' : url.slice(hashAt), address = hashAt < 0 ? url : url.slice(0, hashAt);
  const queryAt = address.indexOf('?'), path = queryAt < 0 ? address : address.slice(0, queryAt);
  const parts = (queryAt < 0 ? '' : address.slice(queryAt + 1)).split('&').filter(part => part && !/^utm_source=/i.test(part));
  parts.push('utm_source=lacultureta');
  if (!parts.some(part => /^utm_medium=/i.test(part))) parts.push('utm_medium=referral');
  return `${path}?${parts.join('&')}${hash}`;
}
