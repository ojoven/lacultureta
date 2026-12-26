'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Pencil, Plus, Trash2, X } from 'lucide-react';
import { alertLabel, alertTimings, maxAlerts, maxAlertVenues, type Alert, type AlertTiming } from '@/lib/alerts';
import { dictionary } from '@/lib/i18n';
import { categories, type Language } from '@/lib/types';

const es={
  mine:'Mis avisos de planes',everything:'Todos los planes',add:'Añadir un aviso',edit:'Editar',remove:'Eliminar',empty:'No tienes avisos de planes. Añade uno para saber qué hay de nuevo.',full:`Puedes tener ${maxAlerts} avisos como máximo.`,
  newAlert:'Nuevo aviso',editAlert:'Editar aviso',ideas:'Empieza con una idea',ideaKids:'Infantil, fin de semana',ideaMusic:'Conciertos nuevos',ideaWeek:'La próxima semana',
  who:'¿Qué planes?',whoAll:'Todos',whoFamily:'Infantiles',what:'Categorías',whatAll:'Todas',where:'Lugares',whereAdd:'Añadir un lugar…',whereAll:'Todos los lugares',removeVenue:'Quitar',
  days:'¿Qué días?',daysAny:'Cualquier día',daysWeekend:'De viernes a domingo',when:'¿Cuándo te avisamos?',
  timing:{instant:['Al añadir planes nuevos','Poco después de encontrarlos, entre las 9:00 y las 21:00.'],daily:['Un resumen al día','Los planes nuevos, a partir de las 18:00.'],weekend:['Cada viernes','Los planes de este fin de semana, a partir de las 17:00.'],week:['Cada domingo','Los planes de la semana siguiente, a partir de las 17:00.']} as Record<AlertTiming,[string,string]>,
  found:(count:number)=>count===1?'Ahora hay 1 plan así:':`Ahora hay ${count} planes así:`,none:'Ahora no hay planes así. Te avisaremos cuando los haya.',save:'Guardar aviso',cancel:'Cancelar',
};
const eu:typeof es={
  mine:'Nire planen abisuak',everything:'Plan guztiak',add:'Gehitu abisu bat',edit:'Aldatu',remove:'Ezabatu',empty:'Ez duzu planen abisurik. Gehitu bat zer berri dagoen jakiteko.',full:`Gehienez ${maxAlerts} abisu izan ditzakezu.`,
  newAlert:'Abisu berria',editAlert:'Aldatu abisua',ideas:'Hasi ideia batekin',ideaKids:'Haurrentzat, asteburuan',ideaMusic:'Kontzertu berriak',ideaWeek:'Hurrengo astea',
  who:'Zein plan?',whoAll:'Guztiak',whoFamily:'Haurrentzat',what:'Kategoriak',whatAll:'Guztiak',where:'Lekuak',whereAdd:'Gehitu leku bat…',whereAll:'Leku guztiak',removeVenue:'Kendu',
  days:'Zein egunetan?',daysAny:'Edozein egunetan',daysWeekend:'Ostiraletik igandera',when:'Noiz abisatuko dizugu?',
  timing:{instant:['Plan berriak gehitzean','Aurkitu eta gutxira, 9:00etatik 21:00etara.'],daily:['Laburpen bat egunean','Plan berriak, 18:00etatik aurrera.'],weekend:['Ostiralero','Asteburu honetako planak, 17:00etatik aurrera.'],week:['Igandero','Hurrengo asteko planak, 17:00etatik aurrera.']},
  found:count=>count===1?'Orain horrelako plan 1 dago:':`Orain horrelako ${count} plan daude:`,none:'Orain ez dago horrelako planik. Daudenean abisatuko dizugu.',save:'Gorde abisua',cancel:'Utzi',
};
const copy=(language:Language)=>language==='eu'?eu:es;
export const alertTimingLabel=(timing:AlertTiming,language:Language)=>copy(language).timing[timing][0];
export const alertName=(alert:Alert,language:Language,venues:ReadonlyMap<string,string>)=>alertLabel(alert,language,venues)||copy(language).everything;
const blank=():Alert=>({id:'a-'+Array.from(crypto.getRandomValues(new Uint8Array(6)),byte=>byte.toString(16).padStart(2,'0')).join(''),audience:'all',categories:[],venues:[],days:'any',timing:'instant'});

/** The venues to choose from. They load when `wanted` first becomes true. */
export function useVenues(language:Language,wanted:boolean) {
  const [venues,setVenues]=useState<{id:string;name:string}[]>([]);
  useEffect(()=>{
    if(!wanted||venues.length)return;
    const controller=new AbortController();
    fetch('/api/venues?lang='+language,{signal:controller.signal}).then(response=>response.ok?response.json():{venues:[]}).then(body=>setVenues(body.venues)).catch(()=>{});
    return()=>controller.abort();
  },[language,wanted,venues.length]);
  return venues;
}

export function AlertList({alerts,venues,language,onEdit,onRemove}:{alerts:Alert[];venues:ReadonlyMap<string,string>;language:Language;onEdit:(alert:Alert,isNew:boolean)=>void;onRemove:(id:string)=>void}) {
  const t=copy(language);
  return <section className="alert-section" aria-labelledby="alerts-title"><h3 id="alerts-title">{t.mine}</h3>
    {alerts.length?<ul className="alert-list">{alerts.map(alert=>{const name=alertName(alert,language,venues);return <li key={alert.id}>
      <button className="alert-summary" onClick={()=>onEdit(alert,false)}><span><strong>{name}</strong><small>{t.timing[alert.timing][0]}</small></span><Pencil size={16} aria-label={t.edit}/></button>
      <button className="icon-button alert-remove" aria-label={`${t.remove}: ${name}, ${t.timing[alert.timing][0]}`} onClick={()=>onRemove(alert.id)}><Trash2 size={17}/></button>
    </li>;})}</ul>:<p className="alert-empty">{t.empty}</p>}
    {alerts.length<maxAlerts?<button className="alert-add" onClick={()=>onEdit(blank(),true)}><Plus size={17}/>{t.add}</button>:<p className="notification-limits">{t.full}</p>}
  </section>;
}

export function AlertEditor({initial,isNew,venues,language,onSave,onCancel}:{initial:Alert;isNew:boolean;venues:{id:string;name:string}[];language:Language;onSave:(alert:Alert)=>void;onCancel:()=>void}) {
  const t=copy(language),d=dictionary(language),names=new Map(venues.map(venue=>[venue.id,venue.name]));
  const [alert,setAlert]=useState(initial),heading=useRef<HTMLHeadingElement>(null);
  const [preview,setPreview]=useState<{total:number;examples:{id:string;title:string;date:string}[]}|null>(null);
  const set=(patch:Partial<Alert>)=>setAlert(previous=>({...previous,...patch}));
  const idea=(patch:Partial<Alert>)=>set({audience:'all',categories:[],venues:[],days:'any',...patch});
  useEffect(()=>{heading.current?.focus();},[]);
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>{fetch('/api/notifications/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({language,alert}),signal:controller.signal})
      .then(response=>response.ok?response.json():null).then(setPreview).catch(()=>{});},250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[alert,language]);
  const choice=(name:string,label:string,checked:boolean,choose:()=>void)=><label key={label}><input type="radio" name={name} checked={checked} onChange={choose}/>{label}</label>;
  return <div className="alert-editor">
    <h3 ref={heading} tabIndex={-1}>{isNew?t.newAlert:t.editAlert}</h3>
    {isNew&&<div className="alert-ideas"><span>{t.ideas}</span>
      <button onClick={()=>idea({audience:'family',days:'weekend',timing:'instant'})}>{t.ideaKids}</button>
      <button onClick={()=>idea({categories:['music'],timing:'instant'})}>{t.ideaMusic}</button>
      <button onClick={()=>idea({timing:'week'})}>{t.ideaWeek}</button></div>}
    <fieldset className="notification-categories"><legend>{t.who}</legend>
      {choice('audience',t.whoAll,alert.audience==='all',()=>set({audience:'all'}))}{choice('audience',t.whoFamily,alert.audience==='family',()=>set({audience:'family'}))}</fieldset>
    <fieldset className="notification-categories"><legend>{t.what}</legend>
      <label><input type="checkbox" checked={!alert.categories.length} onChange={()=>set({categories:[]})}/>{t.whatAll}</label>
      {categories.filter(category=>category!=='all').map(category=><label key={category}><input type="checkbox" checked={alert.categories.includes(category)} onChange={event=>set({categories:event.target.checked?[...alert.categories,category]:alert.categories.filter(value=>value!==category)})}/>{d.categories[category]}</label>)}</fieldset>
    <div className="alert-venues"><label htmlFor="alert-venue">{t.where}</label>
      {alert.venues.length>0&&<ul>{alert.venues.map(id=><li key={id}>{names.get(id)||'…'}<button aria-label={`${t.removeVenue}: ${names.get(id)||''}`} onClick={()=>set({venues:alert.venues.filter(value=>value!==id)})}><X size={14}/></button></li>)}</ul>}
      <span className="select-wrapper"><select id="alert-venue" value="" disabled={alert.venues.length>=maxAlertVenues} onChange={event=>event.target.value&&set({venues:[...alert.venues,event.target.value]})}><option value="">{alert.venues.length?t.whereAdd:t.whereAll}</option>{venues.filter(venue=>!alert.venues.includes(venue.id)).map(venue=><option key={venue.id} value={venue.id}>{venue.name}</option>)}</select><ChevronDown size={17}/></span></div>
    <fieldset className="alert-timings notification-choices"><legend>{t.when}</legend>{alertTimings.map(timing=><label key={timing}><input type="radio" name="timing" checked={alert.timing===timing} onChange={()=>set({timing})}/><span><strong>{t.timing[timing][0]}</strong><small>{t.timing[timing][1]}</small></span></label>)}</fieldset>
    {alert.timing!=='weekend'&&<fieldset className="notification-categories"><legend>{t.days}</legend>{choice('days',t.daysAny,alert.days==='any',()=>set({days:'any'}))}{choice('days',t.daysWeekend,alert.days==='weekend',()=>set({days:'weekend'}))}</fieldset>}
    <div className="alert-preview" role="status">{preview&&(preview.total?<><strong>{t.found(preview.total)}</strong><ul>{preview.examples.map(event=><li key={event.id}>{event.title} <small>{event.date}</small></li>)}</ul></>:<p>{t.none}</p>)}</div>
    <div className="notification-buttons"><button className="primary-button" onClick={()=>onSave(alert.timing==='weekend'?{...alert,days:'any'}:alert)}>{t.save}</button><button className="text-button" onClick={onCancel}>{t.cancel}</button></div>
  </div>;
}
