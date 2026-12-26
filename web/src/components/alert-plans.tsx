'use client';

import { Heart } from 'lucide-react';
import { alertDate } from '@/lib/alerts';
import { madridToday, addDays } from '@/lib/dates';
import { displayHours } from '@/lib/event-timing';
import { dictionary } from '@/lib/i18n';
import type { CultureEvent, Language } from '@/lib/types';
import { EventImage } from './event-card';
import { useMadridToday } from './event-when';

/** The plans of one notification, by day. Events that started before today go last, with their final day. */
export function AlertPlans({events,saved,language,title,onDetails,onSave}:{events:CultureEvent[];saved:string[];language:Language;title:string;onDetails:(event:CultureEvent)=>void;onSave:(id:string)=>void}) {
  const t=dictionary(language),eu=language==='eu',today=useMadridToday()||madridToday();
  const days=new Map<string,CultureEvent[]>();
  for(const event of [...events].sort((a,b)=>a.startDate.localeCompare(b.startDate))) {
    const day=event.startDate<today?'':event.startDate;
    days.set(day,[...(days.get(day)||[]),event]);
  }
  const groups=[...days].sort(([a],[b])=>a===b?0:!a?1:!b?-1:a.localeCompare(b));
  const heading=(day:string)=>!day?(eu?'Dagoeneko abian':'Ya en marcha'):`${day===today?t.today+', ':day===addDays(today,1)?t.tomorrow+', ':''}${alertDate(day,day,today,language)}`;
  return <section className="alert-plans" aria-label={title}>{groups.map(([day,plans])=><div key={day||'ongoing'}><h2>{heading(day)}</h2><ul>{plans.map(event=>{
    const isSaved=saved.includes(event.id),when=[event.endDate>event.startDate&&alertDate('',event.endDate,today,language),displayHours(event.hours)].filter(Boolean).join(' · ');
    return <li key={event.id}><button className="alert-plan" onClick={()=>onDetails(event)}><EventImage event={event} className="alert-plan-image"/>
      <span><small>{t.categories[event.category]}{event.isFree&&` · ${t.free}`}</small><strong>{event.title}</strong><small>{[when,event.place].filter(Boolean).join(' · ')}</small></span></button>
      <button className="alert-plan-save" aria-pressed={isSaved} aria-label={`${isSaved?t.remove:t.save}: ${event.title}`} onClick={()=>onSave(event.id)}><Heart size={21} fill={isSaved?'currentColor':'none'}/></button></li>;})}</ul></div>)}</section>;
}
