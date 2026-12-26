import type { Metadata } from 'next';
import { PhoneStage } from '@/components/phone-stage';
import { Discovery } from '@/components/discovery';
import { listEvents, querySchema } from '@/lib/events';
import type { Language } from '@/lib/types';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{lang:Language}>}):Promise<Metadata>{
  const {lang}=await params;
  return {title:lang==='eu'?'Donostiako kultur agenda':'Tu próximo gran plan en Donostia',alternates:{canonical:`/${lang}`,languages:{es:'/es',eu:'/eu'}},description:lang==='eu'?'Donostiako kontzertuak, zinema, antzerkia eta erakusketak. Aurkitu eta gorde zure plan gogokoenak.':undefined};
}
export default async function Page({params,searchParams}:{params:Promise<{lang:Language}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const {lang}=await params;const search=await searchParams;
  const parsed=querySchema.safeParse({...search,lang,source:''});
  const filters=parsed.success?parsed.data:querySchema.parse({lang});
  // The plans of a notification appear together in one list.
  const query={...filters,q:'',venue:'',limit:filters.ids?100:filters.limit};
  return <PhoneStage language={lang}><Discovery language={lang} initial={listEvents(search.saved==='1'?{...query,ids:''}:query)} initialQuery={query} initialSaved={search.saved==='1'} initialMap={search.view==='map'}/></PhoneStage>;
}
