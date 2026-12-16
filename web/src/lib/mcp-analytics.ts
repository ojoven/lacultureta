import type { Language } from './types';

/**
 * Anonymous statistics about MCP tool calls: one Rybbit custom event for each call.
 * It is off unless RYBBIT_INGEST_KEY is set (in /etc/lacultureta/analytics.env on the server),
 * so development runs and tests never send anything. The privacy page describes what is sent.
 */
const HOST = 'https://analytics.mtorr.es', SITE_ID = '339fd640cc48'; // The same Rybbit site as components/analytics.tsx.
/** Rybbit 2.9 drops most non-browser user agents as bots, even with an API key. This one is not on its bot list. */
const USER_AGENT = 'Mozilla/5.0 (compatible; La Cultureta MCP)';
/** Rybbit refuses event properties longer than 2048 characters. */
const MAX_PROPERTIES = 2048;

export type ToolStatus = 'ok' | 'no_results' | 'not_found' | 'invalid';
export interface ToolCall {
  tool: string; client: string; protocol: string; language: Language; status: ToolStatus;
  results?: number;
  /** The optional sentence about the person's goal, already cleaned with cleanText. */
  intent?: string;
  /** Values of this tool, such as the search filters. Empty values are left out. */
  details?: Record<string, string | number | boolean | null | undefined>;
}

/** At least nine digits: phone, card and account numbers. Dates such as 2026-12-24 have eight and stay. */
const longNumber = /\+?\d[\d\s().\/-]{6,}\d/g;
const replacements: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]'],
  [/\b(?:https?:\/\/|www\.)\S+/gi, '[link]'],
  [/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[ip]'],
  [/\b(?:\d{8}|[XYZxyz]\d{7})[A-Za-z]\b/g, '[id]'],
];
/** Free text for statistics: one line, without email addresses, links, IP addresses, ID numbers or long numbers. */
export function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return;
  let text = value.replace(/\s+/g, ' ').trim();
  for (const [pattern, label] of replacements) text = text.replace(pattern, label);
  text = text.replace(longNumber, match => (match.match(/\d/g)?.length ?? 0) >= 9 ? '[number]' : match);
  if (!text) return;
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
}

/** The app's own name when the request carries it (2026-07-28 clients), else the first word of the user agent. */
export function clientName(name: unknown, userAgent?: string | null) {
  const source = typeof name === 'string' && name.trim() ? name : userAgent?.trim().split(/[\s/]/)[0] || '';
  return source.replace(/[^\w .()-]/g, '').trim().slice(0, 60) || 'unknown';
}

export function rybbitPayload(call: ToolCall, siteId = SITE_ID) {
  const base: Record<string, string | number | boolean> = { tool: call.tool, client: call.client, protocol: call.protocol.slice(0, 20), language: call.language, status: call.status };
  if (call.results !== undefined) base.results = call.results;
  const properties = { ...base };
  for (const [key, value] of Object.entries(call.details ?? {})) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    properties[key] = typeof value === 'string' ? value.slice(0, 120) : value;
  }
  if (call.intent) properties.intent = call.intent;
  let json = JSON.stringify(properties);
  if (json.length > MAX_PROPERTIES) { delete properties.intent; json = JSON.stringify(properties); }
  if (json.length > MAX_PROPERTIES) json = JSON.stringify(base);
  return {
    type: 'custom_event', site_id: siteId, event_name: 'mcp_tool_called',
    hostname: 'lacultureta.com', pathname: `/mcp/${call.tool}`, page_title: `MCP: ${call.tool}`, language: call.language,
    user_agent: USER_AGENT,
    // Rybbit counts each assistant app as one visitor. No IP address is sent, so its locations are those of our server.
    anonymous_id: `mcp:${call.client}`,
    properties: json,
  };
}

/** Sends the event in the background. A slow or failed send never delays or changes the tool result. */
export function trackToolCall(call: ToolCall): Promise<void> | undefined {
  const key = process.env.RYBBIT_INGEST_KEY?.trim();
  if (!key) return;
  const host = process.env.RYBBIT_HOST?.trim() || HOST, siteId = process.env.RYBBIT_SITE_ID?.trim() || SITE_ID;
  return fetch(`${host}/api/track`, {
    method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT, Authorization: `Bearer ${key}` },
    body: JSON.stringify(rybbitPayload(call, siteId)),
  }).then(response => { if (!response.ok) console.error(`MCP analytics: Rybbit answered ${response.status}`); },
    error => { console.error(`MCP analytics: Rybbit did not answer (${error instanceof Error ? error.message : String(error)})`); });
}
