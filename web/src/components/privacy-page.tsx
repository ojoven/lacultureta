import type { Metadata } from 'next';
import { Fragment } from 'react';
import { Header } from './header';
import { Footer } from './footer';
import { privacyPaths, privacyPolicies, privacyUpdated, type PrivacyBlock, type PrivacyLanguage } from '@/lib/privacy';
import './privacy.css';

const names: Record<PrivacyLanguage, string> = { es: 'Español', eu: 'Euskara', en: 'English' };
const order: PrivacyLanguage[] = ['es', 'eu', 'en'];

export function privacyMetadata(language: PrivacyLanguage): Metadata {
  const policy = privacyPolicies[language];
  return { title: policy.title, description: policy.description, alternates: { canonical: privacyPaths[language], languages: { ...privacyPaths } } };
}

/** Text with [links](https://…) and `code`. Links to other websites open in a new tab. */
function Rich({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`/g)) {
    parts.push(text.slice(last, match.index));
    const [, label, href, code] = match, key = match.index;
    parts.push(code ? <code key={key}>{code}</code> : /^(\/|mailto:)/.test(href) ? <a key={key} href={href}>{label}</a> : <a key={key} href={href} target="_blank" rel="noreferrer">{label}</a>);
    last = match.index + match[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts.map((part, index) => <Fragment key={index}>{part}</Fragment>)}</>;
}
const Block = ({ block }: { block: PrivacyBlock }) => typeof block === 'string' ? <p><Rich text={block} /></p> : <ul>{block.map(item => <li key={item}><Rich text={item} /></li>)}</ul>;

/** The English page has no Spanish or Basque navigation: only the brand and the three languages of this page. */
function EnglishHeader() {
  return <header className="site-header"><div className="header-inner">
    <a href="/es" className="brand" aria-label="La Cultureta"><img className="brand-illustration" src="/branding/icon-v2-192.png" width={34} height={34} alt="" draggable={false} /><span>la cultureta<span className="brand-dot">.</span></span></a>
    <div className="language-switch" aria-label="Language">{order.map(code => <a key={code} href={privacyPaths[code]} hrefLang={code} className={code === 'en' ? 'selected' : ''} aria-current={code === 'en' ? 'page' : undefined}>{code.toUpperCase()}</a>)}</div>
  </div></header>;
}

export function PrivacyPage({ language }: { language: PrivacyLanguage }) {
  const policy = privacyPolicies[language];
  return <>
    {language === 'en' ? <EnglishHeader /> : <Header language={language} languageSuffix="/privacidad" />}
    <main id="main" className="privacy-page" data-analytics-page="privacy">
      <nav className="privacy-languages" aria-label={language === 'eu' ? 'Hizkuntza' : language === 'en' ? 'Language' : 'Idioma'}>
        {order.map(code => code === language ? <strong key={code} aria-current="page">{names[code]}</strong> : <a key={code} href={privacyPaths[code]} hrefLang={code} lang={code}>{names[code]}</a>)}
      </nav>
      <h1>{policy.title}</h1>
      <p className="privacy-updated"><time dateTime={privacyUpdated}>{policy.updated}</time></p>
      <p className="privacy-intro">{policy.intro}</p>
      <nav className="privacy-contents" aria-labelledby="privacy-contents"><h2 id="privacy-contents">{policy.contents}</h2>
        <ol>{policy.sections.map(section => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol>
      </nav>
      {policy.sections.map(section => <section key={section.id} id={section.id} aria-labelledby={`${section.id}-title`}>
        <h2 id={`${section.id}-title`}>{section.title}</h2>
        {section.blocks.map((block, index) => <Block key={index} block={block} />)}
      </section>)}
    </main>
    {language !== 'en' && <Footer language={language} />}
  </>;
}
