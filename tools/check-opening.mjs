// The homepage: one scroll per stop, the flight board, and every way into the airport.
//   node tools/check-opening.mjs http://127.0.0.1:8787 [stops|board|network|places|return]   (a built site; everything by default)
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const site = new URL(process.argv[2] || 'http://127.0.0.1:8787'), only = process.argv[3];
if (!['localhost', '127.0.0.1'].includes(site.hostname)) throw Error('Use a local preview');
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--ignore-gpu-blocklist'] });
const wait = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
const desk = { width: 1440, height: 900 }, phone = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, side = { ...phone, width: 844, height: 390 };
// A busy moment of the recorded day, so the board is never empty: 09:46 in Austin.
const BUSY = Date.parse('2026-12-29T15:46:07Z');

// Pages of a check show the recorded day, whatever PUBLIC_TRAFFIC in live.js says.
const recorded = async r => r.respond({ contentType: 'text/javascript', body: (await (await fetch(r.url())).text()).replace(/const PUBLIC_TRAFFIC='\w+'/, "const PUBLIC_TRAFFIC='replay'") });

async function home(view, { calm, together, block = () => false, path = '/' } = {}) {
  const page = await browser.newPage(), files = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport(view);
  if (calm) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument(at => { const real = Date.now, ahead = at - real(); Date.now = () => real() + ahead; }, BUSY);
  if (together) await page.evaluateOnNewDocument(() => {
    if (window !== top) return;
    const Real = window.IntersectionObserver;
    window.IntersectionObserver = class {
      constructor(tell) {
        let entries = [], timer;
        const real = new Real(more => { entries.push(...more); clearTimeout(timer); timer = setTimeout(() => { const all = entries; entries = []; tell(all, real); }, 1800); });
        return real;
      }
    };
  });
  await page.setRequestInterception(true);
  page.on('request', r => {
    const url = new URL(r.url());
    if (['blob:', 'data:'].includes(url.protocol)) return r.continue();
    files.push(url.pathname);
    if (url.pathname.startsWith('/api/')) return r.respond({ status: 503, body: '{}' });
    if (url.pathname.endsWith('/live.js') && !block(url.pathname)) return recorded(r);
    return block(url.pathname) ? r.abort() : r.continue();
  });
  await page.goto(new URL(path, site).href, { waitUntil: 'load' });
  return { page, files };
}
const shown = page => page.evaluate(() => ({ cue: document.querySelector('#next').innerText.trim(), sideways: document.documentElement.scrollWidth > innerWidth }));
const at = (page, place) => page.waitForFunction(place => (document.querySelector('.stop.on')?.dataset.place || '') === place &&
  !document.querySelector('#next').classList.contains('away'), { timeout: 12000 }, place);
async function onward(page, view, way = 1) {
  if (!view.hasTouch) return page.mouse.wheel({ deltaY: 120 * way });
  const touch = await page.createCDPSession(), x = view.width / 3, from = view.height * (way > 0 ? .75 : .3), to = view.height * (way > 0 ? .3 : .75);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
  for (let i = 1; i <= 6; i++) { await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from + (to - from) * i / 6 }] }); await wait(16); }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
}

async function checkStops(name, view) {
  const { page } = await home(view);
  await wait(1500);
  assert.ok(await page.evaluate(() => !document.querySelector('dialog, video')), 'the page has no film');
  assert.match((await shown(page)).cue, view.hasTouch ? /^Swipe up/ : /^Scroll/);
  if (!view.hasTouch) await page.mouse.move(700, 300);
  // One push of the wheel, or one swipe, is one stop.
  for (const [place, cue] of [['flight', 'Next: your plane'], ['ramp', 'Next: your gate'], ['inside', 'Next: the whole airport'], ['field', 'Explore the airport']]) {
    await onward(page, view);
    await at(page, place);
    const s = await shown(page);
    assert.equal(s.cue, cue);
    assert.ok(!s.sideways, name + ' ' + place + ' scrolls sideways');
    await wait(700);
  }
  await onward(page, view);
  await page.waitForFunction(() => document.querySelector('#about').getBoundingClientRect().top < 60);
  await wait(900);
  await onward(page, view, -1);
  await at(page, 'field');
  await wait(900);
  await onward(page, view, -1);
  await at(page, 'inside');
  await page.close();
  console.log('Stops', name, 'passed');
}

async function checkBoard(name, view) {
  const { page } = await home(view);
  if (!view.hasTouch) await page.mouse.move(700, 300);
  await wait(800);
  await onward(page, view);
  await at(page, 'flight');
  await page.waitForFunction(() => !document.querySelector('#board').hidden && document.querySelectorAll('#board a').length > 1);
  await wait(700);
  const read = () => page.evaluate(async () => {
    const all = await new Promise((done, fail) => AUS.live.flightsHere(done, fail));
    return { way: document.querySelector('#board [aria-pressed=true]').dataset.way, small: document.querySelector('#board small').textContent, all,
      rows: [...document.querySelectorAll('#board a')].map(a => ({ number: a.dataset.flight, text: a.innerText, href: a.getAttribute('href') })) };
  });
  for (const way of ['arrivals', 'departures']) {
    await page.click('#board [data-way=' + way + ']');
    const b = await read();
    assert.equal(b.way, way);
    assert.deepEqual(b.rows.map(r => r.number), b.all[way].slice(0, 6).map(f => f.number), 'the board shows what the airport has');
    assert.ok(b.rows.every(r => r.href.endsWith('?place=flight&flight=' + r.number) && !/Departed|Canceled/.test(r.text)));
    // A recorded day must never pass for today.
    if (b.all.replay) assert.equal(b.small, 'Replay of December 27 · Gates are simulated');
  }
  const clash = await page.evaluate(() => {
    const box = e => e.getBoundingClientRect(), b = box(document.querySelector('#board'));
    const over = e => { const r = document.createRange(); r.selectNodeContents(e); return [...r.getClientRects()].some(q => q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top); };
    return [...document.querySelectorAll('.stop.on > :is(h2, p, a), #next')].filter(over).map(e => e.tagName).join() || (b.left < 0 || b.top < 0 || b.right > innerWidth ? 'off screen' : '');
  });
  assert.equal(clash, '', name + ' board overlaps');
  await page.close();
  console.log('Board', name, 'passed');
}

async function checkNetwork() {
  const twoStops = async page => { await page.mouse.move(700, 300); for (const place of ['flight', 'ramp']) { await onward(page, desk); await at(page, place); await wait(900); } };
  // Reduced motion: still pictures, and every stop still works.
  let { page, files } = await home(desk, { calm: true });
  await twoStops(page);
  assert.ok(!files.some(f => f.endsWith('.mp4')), 'no clips with reduced motion');
  assert.ok(files.some(f => f.endsWith('stop-ramp.jpg')));
  await page.close();
  // The clips never arrive.
  ({ page, files } = await home(desk, { block: f => f.endsWith('.mp4') }));
  await twoStops(page);
  assert.ok(files.some(f => f.endsWith('stop-ramp.jpg')), 'pictures stand in for the clips');
  await page.close();
  // No flight data: the board stays away and the search is still there.
  ({ page } = await home(desk, { block: f => f.endsWith('.bin') }));
  await page.mouse.move(700, 300);
  await onward(page, desk);
  await at(page, 'flight');
  await wait(1500);
  assert.ok(await page.evaluate(() => document.querySelector('#board').hidden && document.querySelector('.stop.on > a').offsetHeight > 0));
  await page.close();
  console.log('Reduced motion, missing clips and missing flight data passed');
}

const spots = { field: [420, 430, 900], tower: [-318, 74, 642], ramp: [-300, 3.6, 104] };
// Each test runs in the page, against the airport's window: inside the homepage, or the page itself.
const inAirport = (page, test, ...args) => page.waitForFunction((test, args) => {
  const w = document.querySelector('#viewer')?.contentWindow || window;
  return !!w.__debug && !!(0, eval)('(' + test + ')')(w, ...args);
}, { timeout: 45000 }, String(test), args);
const near = (w, x, y, z) => { const p = w.__debug.camera.position; return Math.hypot(p.x - x, p.y - y, p.z - z) < 8; };
const searching = (w, text) => { const e = w.document.querySelector('.ui-search input'); return w.document.activeElement === e && e.value === text; };
const card = (w, number) => w.document.body.classList.contains('has-card') && w.document.querySelector('.ui-card h2').innerText.endsWith(' ' + number.replace(/^[A-Z]{3}/, ''));   // DAL2749 is Delta 2749
const walking = w => w.__debug.walk?.on;
async function checkPlaces() {
  const { page } = await home(desk);
  const back = async place => { await wait(1200); await page.goBack(); await page.waitForFunction(() => !document.body.classList.contains('exploring')); await at(page, place); await wait(700); };
  await page.click('#find');
  await inAirport(page, searching, '');
  await back('');
  await page.mouse.move(700, 300);
  await onward(page, desk);
  await at(page, 'flight');
  await page.waitForSelector('#board a', { visible: true });
  await page.click('#board [data-way=departures]');
  await wait(700);
  const number = await page.$eval('#board li:nth-child(2) a', a => a.dataset.flight);
  await page.click('#board li:nth-child(2) a');
  await inAirport(page, card, number);
  assert.equal(new URL(page.url()).search, '?place=flight&flight=' + number);
  await back('flight');
  await page.mouse.move(700, 300);
  await onward(page, desk);
  await at(page, 'ramp');
  await wait(700);
  await page.click('.stop.on > a');
  await inAirport(page, near, ...spots.ramp);
  await back('ramp');
  await page.evaluate(() => goTo(4));
  await at(page, 'field');
  await wait(700);
  await page.click('#next');
  await inAirport(page, near, ...spots.field);
  await back('field');
  await page.close();
  console.log('Search, flight ' + number + ', the ramp and Explore from the homepage passed');
}
// A busy browser reports "out of sight" and "back in sight" together. Coming back must still leave the picture moving.
async function checkReturn() {
  const { page } = await home(desk, { together: true });
  await page.click('#find');
  await page.waitForFunction(() => document.body.classList.contains('inside'), { timeout: 45000 });
  await wait(600);
  await page.goBack();
  await page.waitForFunction(() => !document.body.classList.contains('exploring'));
  await wait(2200);
  await page.mouse.move(700, 300);
  await onward(page, desk);
  await at(page, 'flight');
  await page.close();
  console.log('Scrolling on after coming back passed');
}
async function checkAddresses() {
  for (const [path, test, ...args] of [['tower', near, ...spots.tower], ['inside', walking], ['flight&flight=ZZZ1', searching, 'ZZZ1']]) {
    const { page } = await home(desk, { path: '/airport/?welcome=0&place=' + path });
    await inAirport(page, test, ...args);
    await page.close();
  }
  console.log('Shared addresses passed');
}
try {
  if (!only || only === 'stops') for (const [name, view] of Object.entries({ desk, phone, side })) await checkStops(name, view);
  if (!only || only === 'board') for (const [name, view] of Object.entries({ desk, phone, side })) await checkBoard(name, view);
  if (!only || only === 'network') await checkNetwork();
  if (!only || only === 'places') { await checkPlaces(); await checkAddresses(); }
  if (!only || only === 'return') await checkReturn();
  assert.deepEqual(errors, []);
} finally {
  // Chrome can take minutes to close after building the airport several times.
  await Promise.race([browser.close(), wait(3000)]);
  browser.process()?.kill('SIGKILL');
}
