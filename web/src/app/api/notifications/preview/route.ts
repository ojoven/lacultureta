import { z } from 'zod';
import { alertSchema } from '@/lib/alerts';
import { previewAlert } from '@/lib/push-planner';
import { languages } from '@/lib/types';
export const dynamic='force-dynamic';
const previewSchema=z.object({language:z.enum(languages),alert:alertSchema});
/** Counts what an alert finds today. It is a POST only to keep the choices out of the server's request log; it stores nothing. */
export async function POST(request:Request){
  const text=await request.text(),headers={'Cache-Control':'no-store'};
  let body:unknown;
  try{body=text.length>8000?undefined:JSON.parse(text);}catch{}
  const parsed=previewSchema.safeParse(body);
  if(!parsed.success)return Response.json({error:'Invalid alert'},{status:400,headers});
  return Response.json(previewAlert(parsed.data.alert,parsed.data.language),{headers});
}
