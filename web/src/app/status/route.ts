import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { scraperStatus } from '@/lib/scraper-status';
import { renderKeyForm, renderStatusPage } from '@/lib/status-page';

// A route handler, not a page: the site layout and its analytics script are not loaded, so the key never reaches Rybbit.
export const dynamic = 'force-dynamic';
const cookieName = 'lacultureta_status';
const headers = {
  'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow',
  // next.config.ts sets Referrer-Policy for every route. Outbound links also use rel="noreferrer".
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const digest = (value: string) => createHash('sha256').update(value).digest();
const token = (key: string) => digest('lacultureta-status:' + key).toString('hex');
/** STATUS_KEY comes from /etc/lacultureta/status.env on the server. Without it the page is off. */
const configuredKey = () => process.env.STATUS_KEY?.trim() || '';
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

function signIn(request: NextRequest, key: string | null) {
  const expected = configuredKey();
  if (!key || !same(key, expected)) return new Response(renderKeyForm(true), { status: 401, headers });
  const secure = request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
  // The cookie holds a hash, and the redirect removes the key from the address bar and the browser history.
  return new Response(null, { status: 303, headers: { ...headers, Location: '/status',
    'Set-Cookie': `${cookieName}=${token(expected)}; Path=/status; Max-Age=${30 * 86400}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}` } });
}

export function GET(request: NextRequest) {
  const expected = configuredKey();
  if (!expected) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  if (request.nextUrl.searchParams.has('key')) return signIn(request, request.nextUrl.searchParams.get('key'));
  const cookie = request.cookies.get(cookieName)?.value;
  if (!cookie || !same(cookie, token(expected))) return new Response(renderKeyForm(), { status: 401, headers });
  return new Response(renderStatusPage(scraperStatus()), { headers });
}

export async function POST(request: NextRequest) {
  if (!configuredKey()) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const form = await request.formData().catch(() => null), key = form?.get('key');
  return signIn(request, typeof key === 'string' ? key : null);
}
