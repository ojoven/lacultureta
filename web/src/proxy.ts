import { NextRequest, NextResponse } from 'next/server';
export function proxy(request:NextRequest) {
  const requestHeaders=new Headers(request.headers);
  const segment=request.nextUrl.pathname.split('/')[1];
  requestHeaders.set('x-cultureta-language',segment==='eu'?'eu':segment==='privacy'?'en':'es');
  return NextResponse.next({request:{headers:requestHeaders}});
}
export const config={matcher:['/((?!api|_next/static|_next/image|fonts|icon.svg|robots.txt|sitemap.xml|llms.txt|mcp).*)']};
