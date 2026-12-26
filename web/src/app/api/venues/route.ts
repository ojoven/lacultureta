import { db } from '@/lib/db';
import { alertVenues } from '@/lib/venues';
export const dynamic='force-dynamic';
/** The venues that a notification alert can follow. */
export function GET(request:Request){
  const language=new URL(request.url).searchParams.get('lang')==='eu'?'eu':'es';
  return Response.json({venues:alertVenues(db(),language)},{headers:{'Cache-Control':'public, max-age=300'}});
}
