import { encode } from 'uqr';
import type { Language } from '@/lib/types';
import './phone-stage.css';

/** A QR code as one SVG path. The white border is part of the code: a camera needs it to find the edges. */
function QrCode({url,label}:{url:string;label:string}) {
  const {data,size}=encode(url,{ecc:'M',border:3});
  const path=data.flatMap((row,y)=>row.flatMap((dark,x)=>dark?[`M${x} ${y}h1v1h-1z`]:[])).join('');
  return <svg className="phone-note-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges"><path d={path}/></svg>;
}
/**
 * On a computer, the app appears inside a phone, next to a QR code that opens the same page on a real one.
 * On a phone or tablet, these elements have no effect. `path` is the page on lacultureta.com.
 */
export function PhoneStage({language,path=`/${language}`,children}:{language:Language;path?:string;children:React.ReactNode}) {
  const eu=language==='eu';
  return <div className="phone-stage">
    <div className="phone-frame"><div className="phone-screen">{children}</div></div>
    <aside className="phone-note"><p>La Cultureta, <span>{eu?'hobeto mugikorrean':'mejor en tu móvil'}</span></p>
      <svg className="phone-note-arrow" viewBox="0 0 120 104" aria-hidden="true"><path d="M14 7c30-4 63 7 66 31 2 21-25 27-31 13-5-13 15-22 27-9 11 12 8 34-3 54"/><path d="M57 81c5 6 10 11 15 17 8-5 14-8 22-11"/></svg>
      <QrCode url={'https://lacultureta.com'+path} label={eu?'QR kodea: ireki orri hau mugikorrean':'Código QR: abre esta página en tu móvil'}/>
      <small>{eu?'Eskaneatu kodea kamerarekin':'Escanea el código con la cámara'}</small></aside>
  </div>;
}
