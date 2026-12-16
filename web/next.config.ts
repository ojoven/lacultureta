import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  serverExternalPackages: ['better-sqlite3'],
  turbopack: { root: process.cwd() },
  async headers() {
    return [{ source: '/(.*)', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ] },{source:'/api/:path*',headers:[{key:'X-Robots-Tag',value:'noindex'}]},{source:'/mcp',headers:[
      // Browser-based MCP clients run on other origins.
      {key:'Access-Control-Allow-Origin',value:'*'},{key:'Access-Control-Allow-Methods',value:'POST, OPTIONS'},
      {key:'Access-Control-Allow-Headers',value:'Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID'},
      {key:'Access-Control-Max-Age',value:'86400'},{key:'Cache-Control',value:'no-store'},
    ]},{source:'/sw.js',headers:[{key:'Cache-Control',value:'no-cache, no-store, must-revalidate'},{key:'Service-Worker-Allowed',value:'/'}]},
      // The public key that proves to the MCP Registry that we own lacultureta.com (see docs/reference.md).
      {source:'/.well-known/mcp-registry-auth',headers:[{key:'Content-Type',value:'text/plain; charset=utf-8'}]}];
  },
};
export default config;
