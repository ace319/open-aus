import {entryPages} from './entry-pages.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=file=>readFile(new URL('../'+file,import.meta.url),'utf8');
const root='https://openausairport.com/';
test('Google discovery includes only canonical public pages with useful initial HTML',async()=>{
  const robots=await source('robots.txt');
  assert.ok(robots.includes('Sitemap: '+root+'sitemap.xml'));
  const xml=await source('sitemap.xml');
  const urls=[...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
  assert.deepEqual(urls,['','airport/','terminal-map/','runways/','plane/','evidence/'].map(path=>root+path));
  const pages=entryPages(await source('airport/index.html'));
  for(const url of urls){
    const html=pages.get(new URL(url).pathname.split('/')[1]) ?? await source(url.slice(root.length)+'index.html');
    assert.ok(html.includes('<link rel="canonical" href="'+url+'">'));
    assert.match(html,/<meta name="description" content="[^"]{50,}">/);
    assert.doesNotMatch(html,/name="robots" content="noindex|watch aircraft movements recorded on December/);
    assert.match(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''),/<h1\b/);
  }
});
