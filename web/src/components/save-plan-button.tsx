'use client';

import { useEffect, useState } from 'react';
import { Heart } from 'lucide-react';
import { eventProperties, track } from '@/lib/analytics';
import { dictionary } from '@/lib/i18n';
import { readSavedPlans, savedPlansKey, togglePlan } from '@/lib/saved-plans';
import type { CultureEvent, Language } from '@/lib/types';
import { sendSavedPlans } from './use-notifications';

/** Saves a plan from its own page, where a notification about one event leads. */
export function SavePlanButton({event,language}:{event:Pick<CultureEvent,'id'|'category'|'source'>;language:Language}) {
  const t=dictionary(language),[saved,setSaved]=useState(false);
  useEffect(()=>{
    const read=()=>{try{setSaved(readSavedPlans(localStorage.getItem(savedPlansKey)).includes(event.id));}catch{}};
    read();window.addEventListener('storage',read);
    return()=>window.removeEventListener('storage',read);
  },[event.id]);
  const toggle=()=>{
    try {
      const ids=togglePlan(readSavedPlans(localStorage.getItem(savedPlansKey)),event.id),now=ids.includes(event.id);
      localStorage.setItem(savedPlansKey,JSON.stringify(ids));setSaved(now);
      track(now?'event_saved':'event_removed',{...eventProperties(event),method:'page'});
      sendSavedPlans(ids);
    }catch{}
  };
  return <button className={`primary-button ${saved?'saved-button':''}`} aria-pressed={saved} onClick={toggle}><Heart size={18} fill={saved?'currentColor':'none'}/>{saved?t.remove:t.save}</button>;
}
