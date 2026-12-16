import { createMcpHandler } from '@modelcontextprotocol/server';
import { createCulturetaServer } from '@/lib/mcp';

export const dynamic = 'force-dynamic';
/**
 * Public MCP endpoint (Streamable HTTP) for the 2026-07-28 protocol and, without sessions, for 2025 clients.
 * Any Origin is accepted on purpose: the data is public and read-only, and there are no cookies, accounts or private hosts to protect.
 * The CORS headers are in next.config.ts. Tools never change while the server runs, so there are no subscription streams.
 */
const { fetch: handle } = createMcpHandler(createCulturetaServer, { maxRequestBodySize: 16_384, maxSubscriptions: 0 });
const serve = (request: Request) => handle(request);
export { serve as GET, serve as POST, serve as DELETE };
