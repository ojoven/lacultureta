import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { privacyPaths, privacyPolicies, type PrivacyBlock } from '../src/lib/privacy';

const shape = (blocks: PrivacyBlock[]) => blocks.map(block => typeof block === 'string' ? 'p' : `list:${block.length}`);
const texts = (blocks: PrivacyBlock[]) => blocks.flat();
const sourceFiles = (folder: string): string[] => readdirSync(folder).flatMap(name => {
  const path = join(folder, name);
  return statSync(path).isDirectory() ? sourceFiles(path) : /\.tsx?$/.test(name) ? [path] : [];
});

test('the three languages have the same sections, paragraphs and lists', () => {
  const [reference, ...others] = Object.values(privacyPolicies);
  for (const policy of others) {
    assert.deepEqual(policy.sections.map(section => section.id), reference.sections.map(section => section.id));
    policy.sections.forEach((section, index) => assert.deepEqual(shape(section.blocks), shape(reference.sections[index].blocks), section.id));
  }
});

test('every language has the same links and code', () => {
  const marks = (text: string) => [...text.matchAll(/\]\(([^)]+)\)|`([^`]+)`/g)].map(match => match[1] || match[2]);
  const reference = privacyPolicies.en.sections.map(section => texts(section.blocks).flatMap(marks));
  for (const policy of Object.values(privacyPolicies)) {
    assert.deepEqual(policy.sections.map(section => texts(section.blocks).flatMap(marks)), reference);
    for (const text of policy.sections.flatMap(section => texts(section.blocks))) {
      for (const [, href] of text.matchAll(/\]\(([^)]+)\)/g)) assert.match(href, /^(https:\/\/|\/|mailto:)/, href);
      assert.doesNotMatch(text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/`[^`]+`/g, ''), /[[\]`]/, text);
    }
  }
});

test('the policy names every key that the website keeps in the browser', () => {
  const keys = new Set(sourceFiles(new URL('../src', import.meta.url).pathname)
    .flatMap(path => [...readFileSync(path, 'utf8').matchAll(/['"`](lacultureta\.[a-z-]+\.v\d+)['"`]/g)].map(match => match[1])));
  assert.ok(keys.size >= 7);
  for (const policy of Object.values(privacyPolicies)) {
    const browser = texts(policy.sections.find(section => section.id === 'browser')!.blocks).join('\n');
    for (const key of keys) assert.ok(browser.includes('`' + key + '`'), key);
  }
});

test('the privacy pages exist at the paths that the links use', () => {
  assert.deepEqual(privacyPaths, { es: '/es/privacidad', eu: '/eu/privacidad', en: '/privacy' });
  const app = new URL('../src/app/', import.meta.url);
  assert.ok(statSync(new URL('[lang]/privacidad/page.tsx', app)).isFile()); assert.ok(statSync(new URL('privacy/page.tsx', app)).isFile());
  const llms = readFileSync(new URL('../public/llms.txt', import.meta.url), 'utf8');
  assert.ok(llms.includes('](privacy)') && llms.includes('https://lacultureta.com/privacy'));
});
