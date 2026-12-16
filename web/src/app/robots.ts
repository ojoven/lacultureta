import type { MetadataRoute } from 'next';
/** The event routes are open because /llms.txt sends agents to them. next.config.ts keeps them out of search results. */
export default function robots():MetadataRoute.Robots{return {rules:{userAgent:'*',allow:['/','/api/events'],disallow:['/api/','/*?']},sitemap:'https://lacultureta.com/sitemap.xml'}}
