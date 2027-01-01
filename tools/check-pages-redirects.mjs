// Exercise project Pages redirects in Chrome without contacting GitHub or production.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import puppeteer from 'puppeteer-core';

execFileSync(process.execPath,['tools/build-pages-redirects.mjs']);
const prefix='/open-aus';
const origin='https://ace319.github.io';
const live='https://openausairport.com';
const browser=await puppeteer.launch({channel:'chrome',headless:true});
try {
  const page=await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request',async request=>{
    const url=new URL(request.url());
    if (url.origin===live) return request.respond({contentType:'text/html',body:'<p id="arrived">Destination</p>'});
    if (url.origin!==origin || !request.isNavigationRequest()) return request.abort();
    const root='pages-redirects';
    const path=url.pathname.startsWith(prefix+'/') ? url.pathname.slice(prefix.length) : '/404.html';
    try {
      const body=await readFile(root+path+(path.endsWith('/')?'index.html':''));
      return request.respond({contentType:'text/html',body});
    } catch {
      return request.respond({status:404,contentType:'text/html',body:await readFile(root+'/404.html')});
    }
  });
  for (const suffix of ['/#about','/airport/?gate=14&view=runway#gate','/plane/','/evidence/#kind=Correction','/airport/index.html','/airport/deep?x=a%20b#map']) {
    await page.goto(origin+prefix+suffix,{waitUntil:'domcontentloaded'});
    await page.waitForSelector('#arrived',{timeout:5000});
    assert.equal(page.url(),live+suffix);
  }
  for (const suffix of ['/review/','/evidence/review/','/evidence/review.js']) {
    const res=await page.goto(origin+prefix+suffix);
    assert.equal(res.status(),404);
    assert.equal(page.url(),origin+prefix+suffix);
  }
  for (const path of ['/aus-live/airport/','/another-project/','/open-aus-other/']) {
    await page.goto(origin+path);
    assert.equal(page.url(),origin+path);
  }
  console.log('Project Pages redirects preserve destinations, queries and fragments. Review routes and unrelated projects stay separate.');
} finally { await browser.close(); }
