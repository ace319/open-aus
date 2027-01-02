// The Flights panel of the public airport: the list, a flight with and without its plane, a gate, the search and Back.
//   node tools/check-flights.mjs http://127.0.0.1:8787 [desk|phone]   (a built site that shows the recorded day; both by default)
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const site = new URL(process.argv[2] || 'http://127.0.0.1:8787'), only = process.argv[3];
if (!['localhost', '127.0.0.1'].includes(site.hostname)) throw Error('Use a local preview');
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const wait = ms => new Promise(r => setTimeout(r, ms)), errors = [];
const VIEWS = { desk: { width: 1440, height: 900 }, phone: { width: 390, height: 844, isMobile: true, hasTouch: true } };
const BUSY = Date.parse('2026-12-29T15:46:07Z');   // 09:46 in Austin

/* Inside, the same box in the same place lists what is near, and its search walks to a shop, a gate or baggage claim. */
async function nearby(page, press, text, phone, leaving) {
  const at = name => page.waitForFunction(name => document.querySelector('.walk [data-where]').textContent === name && !document.querySelector('.walk-fade.on'), { timeout: 8000 }, name);
  const find = async q => { if (!await page.$('.in-open')) await press('.ui-field'); await page.focus('.ui-search input'); await page.keyboard.type(q); await page.waitForSelector('.in-list .active'); await page.keyboard.press('Enter'); };
  const level = () => page.$$eval('.in-level, .walk-level', all => all.filter(e => e.checkVisibility({ visibilityProperty: true })).map(e => e.textContent).join());
  assert.equal(await page.$$eval('.walk-map, .walk-go', all => all.filter(e => e.offsetHeight).length), 0, 'no second map or menu');
  assert.equal(await level(), 'Gate desk');
  await press('.walk-desk');
  await page.waitForFunction(() => document.querySelector('.walk-desk').textContent === 'Window view' && !document.querySelector('.walk-fade.on'));
  await press('.walk-desk');
  await page.waitForFunction(() => document.querySelector('.walk-desk').textContent === 'Gate desk' && !document.querySelector('.walk-fade.on'));
  assert.equal(await page.$('.in-open'), null);
  await press('.ui-field');
  assert.equal(await page.$eval('.gate-strip b', e => e.offsetHeight ? e.textContent : ''), leaving.gate);
  await page.waitForFunction(name => document.querySelector('.in-open .in-list')?.innerText.includes(name), {}, leaving.name);
  await press('[data-tab="shops"]');
  assert.ok((await page.$$('.in-list .ui-row')).length > 40);
  await press('[data-tab="near"]');
  await find("jo's coffee"); await at("Jo's Coffee");
  await find('gate 13'); await at('Gate 13');
  assert.equal(await level(), 'Walk down');
  await find('pickup'); await at('Passenger pickup');
  await find('baggage'); await at('Upper arrivals hall');
  assert.equal(await level(), 'Back to terminal');
  await page.$$eval('.in-level, .walk-level', all => all.find(e => e.checkVisibility({ visibilityProperty: true })).click());
  await page.waitForFunction(() => !__debug.walk.baggage && !document.querySelector('.walk-fade.on'));
}
// Pages of a check show the recorded day, whatever PUBLIC_TRAFFIC in live.js says.
const recorded = async r => r.respond({ contentType: 'text/javascript', body: (await (await fetch(r.url())).text()).replace(/const PUBLIC_TRAFFIC='\w+'/, "const PUBLIC_TRAFFIC='replay'") });
async function check(name, view) {
  const page = await browser.newPage(), phone = !!view.hasTouch;
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport(view);
  await page.evaluateOnNewDocument(at => { const real = Date.now, ahead = at - real(); Date.now = () => real() + ahead; }, BUSY);
  await page.goto('about:blank');
  await page.setRequestInterception(true);
  page.on('request', r => new URL(r.url()).pathname.endsWith('/live.js') ? recorded(r) : r.continue());
  await page.goto(new URL('/airport/?welcome=0&arrival=0' + (phone ? '&quality=lite' : ''), site).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__ready?.ui && __debug.ui.items.length && document.querySelector('.one-panel .now [data-plane]'), { timeout: 60000 });
  const state = () => page.evaluate(() => ({ list: document.querySelector('.ui-feed').classList.contains('open'), card: document.body.classList.contains('has-card') && document.querySelector('.ui-card h2').textContent,
    inside: !!__debug.walk?.on, cockpit: !!__debug.cockpit?.on }));
  const is = async (want, why) => { for (let i = 0; i < 50; i++) { const s = await state(); if (Object.entries(want).every(([k, v]) => s[k] === v)) return; await wait(100); } assert.deepEqual(await state(), want, why); };
  const press = selector => page.click(selector), back = () => page.evaluate(() => { setTimeout(() => history.back()); });
  const text = selector => page.$eval(selector, e => e.textContent);
  const list = { list: true, card: false, inside: false, cockpit: false };

  await is({ list: false, card: false });
  // Closed, it is one slim bar that floats: search, three views, the camera and the dots.
  const bar = await page.$eval('.ui-shell', e => { const r = e.getBoundingClientRect(); return { h: r.height, left: r.left, right: innerWidth - r.right, under: innerHeight - r.bottom }; });
  assert.ok(bar.h <= 60 && bar.left >= 10 && bar.right >= 10 && bar.under >= 10, JSON.stringify(bar));
  const seen = s => page.$$eval(s, all => all.filter(e => e.checkVisibility({ visibilityProperty: true })).map(e => e.textContent.trim()));
  assert.equal((await seen('.box-views button')).length, 3);
  assert.deepEqual(await seen('.ui-tools button, .gate-strip'), []);
  assert.deepEqual(await seen('.ui-place'), [], 'place labels are opt-in on every screen');
  await press('.box-dots');
  assert.deepEqual((await seen('.box-menu [data-do]')).filter(Boolean), ['Place labels', 'How to get around']);
  await press('[data-do="labels"]');
  await page.waitForFunction(() => __debug.ui && document.querySelector('[data-do="labels"]').getAttribute('aria-pressed') === 'true');
  await press('[data-do="labels"]');
  await page.keyboard.press('Escape');
  assert.deepEqual(await seen('.box-menu'), []);
  // The camera shares a photo from the bar, and nothing in the bar is squeezed or cut off.
  assert.ok(await page.$$eval('.ui-field, .box-views, .box-photo, .box-dots', all => all.every((e, i) => { const r = e.getBoundingClientRect(), next = all[i + 1]?.getBoundingClientRect(); return r.width >= 34 && (!next || r.right <= next.left + 0.5); })));
  assert.ok(await page.$eval('.ui-field input', i => { const c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(i).font; return c.measureText(i.placeholder).width <= i.clientWidth; }), 'the search word fits');
  await press('.box-photo');
  await page.waitForSelector('#photo-dialog[open]');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#photo-dialog[open]'));
  // Airport brings someone who has wandered off back to the start.
  const from = await page.evaluate(() => { const { camera, controls } = __debug, p = camera.position.toArray(); camera.position.x += 900; controls.target.x += 900; controls.update(); return p; });
  await press('.box-views [data-to="air"]');
  await page.waitForFunction(p => Math.hypot(...__debug.camera.position.toArray().map((v, i) => v - p[i])) < 60, { timeout: 8000 }, from);
  if (!phone) await press('.ui-field');
  if (phone) {
    const touch = await page.createCDPSession(), box = await page.$eval('.ui-field', e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + 20]; });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box[0], y: box[1] }] });
    for (let i = 1; i <= 5; i++) { await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box[0], y: box[1] - i * 14 }] }); await wait(16); }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await is(list, 'the list is open');

  // The search is the first line of the box. Matches take the place of the list, and clearing it brings the list back.
  assert.ok(await page.evaluate(() => document.querySelectorAll('.ui-search').length === 1 && !!document.querySelector('.ui-shell .ui-search input')));
  await page.focus('.ui-search input');
  await page.keyboard.type('denver');
  await page.waitForFunction(() => /Denver/.test(document.querySelector('.ui-results').innerText) && !document.querySelector('.now').offsetHeight);
  await press('.ui-clear');
  await page.waitForFunction(() => document.querySelector('.now').offsetHeight && !document.querySelector('.ui-results').offsetHeight);
  assert.equal(await page.$('[data-places]'),null);
  const count=()=>page.$$eval('.now [data-key]',rows=>rows.length);
  const upcoming=await count();
  await press('[data-period="all"]');
  assert.ok(await count()>upcoming);
  await press('[data-period="recent"]');
  assert.ok(await count()>0);
  await press('[data-period="next"]');
  // Moving holds only planes on the move, each with the flight it is on now.
  await press('[data-filter="moving"]');
  const moving = await page.$$eval('.now [data-key]', all => all.map(e => [!!e.dataset.plane, e.innerText]));
  assert.ok(moving.length && moving.every(([plane, text]) => plane && !/At the gate|On the ground|Expected|Scheduled/.test(text)), JSON.stringify(moving));
  await press('[data-filter="arrival"]');
  // The whole list scrolls in a short window, with part of the next flight showing.
  const scroll = await page.$eval('.ui-feed .scroll', e => ({ tall: e.clientHeight, all: e.scrollHeight, more: !!document.querySelector('[data-all]') }));
  assert.ok(scroll.tall <= 300 && scroll.all > scroll.tall * 2 && !scroll.more, JSON.stringify(scroll));
  // A plane's tag that drifts across the panel goes behind it.
  const over = await page.evaluate(() => {
    const r = document.querySelector('.ui-shell').getBoundingClientRect(), tag = document.createElement('button'), x = r.x + r.width / 2, y = r.y + r.height / 2;
    tag.className = 'runway-tag'; tag.textContent = 'TEST1'; tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    document.querySelector('.ui-labels').append(tag);
    const top = document.elementFromPoint(x, y), hit = tag.getBoundingClientRect();
    const out = { placed: hit.x < x && hit.right > x && hit.y < y && hit.bottom > y, top: top.className, panel: !!top.closest('.ui-shell') };
    tag.remove(); return out;
  });
  assert.ok(over.placed && over.panel, 'a tag shows over the panel: ' + JSON.stringify(over));
  // Each row opens a card headed by that very flight, with or without its plane in view.
  const rows = await page.$$eval('.now [data-key]', all => all.map(e => ({ tag: e.tagName, key: e.dataset.key, name: e.querySelector('b').textContent, plane: !!e.dataset.plane, air: /In the air/.test(e.textContent) })));
  assert.ok(rows.length >= 12 && rows.every(r => r.tag === 'BUTTON'));
  const [flying, absent] = [rows.find(r => r.air), rows.find(r => !r.plane)];   // one in the air stays on the list for the whole check
  for (const r of [flying, absent]) {
    await press(`.now [data-key="${r.key}"]`);
    await is({ list: false, card: r.name });
    const gate = await seen('.ui-card [data-fact="gate"]');
    if (r.air) {
      assert.deepEqual(gate, []);
      assert.deepEqual(await seen('.ui-card [data-act="walk"]'), []);
    } else if (gate.length) assert.match(gate[0], /^\d+$/);
    assert.doesNotMatch(await text('.ui-card .facts'), /Not listed/i);
    assert.match(await text('.ui-card [data-fact="at"]'), /^\d+:\d\d [AP]M$/);
    assert.equal(!!await page.$('.ui-card [data-act="cockpit"]'), r.plane);
    if (r.air) {
      await page.waitForSelector('.ui-card .readings .ui-speed', {visible:true, timeout:5000});
      assert.match(await text('.ui-card .readings'), /[\d,]+ ft/);
    }
    const box = await page.evaluate(() => { const s = document.querySelector('.ui-shell').getBoundingClientRect(), b = (document.querySelector('.ui-card .next button') || document.querySelector('.ui-card h2')).getBoundingClientRect(); return { left: s.left, right: s.right, bottom: s.bottom, button: b.bottom, w: innerWidth, h: innerHeight, sideways: document.documentElement.scrollWidth > innerWidth }; });
    assert.ok(box.left >= 0 && box.right <= box.w && box.bottom <= box.h && box.button <= box.bottom && !box.sideways, JSON.stringify(box));
    assert.equal(await page.$('.ui-card [data-act="meet"]'), null);
    await back();
    await is(list);
  }

  // The search reaches flights whose plane is not in view, and the picked flight heads the card.
  await page.evaluate(q => { const i = document.querySelector('.ui-search input'); i.focus(); i.value = q; i.dispatchEvent(new Event('input')); }, absent.name.toLowerCase());
  await page.keyboard.press('Enter');
  await is({ list: false, card: absent.name });
  await page.keyboard.press('Escape');
  await is(list);

  // A departure leads to its gate inside the terminal, and coming out puts its card back.
  await press('[data-filter="departure"]');
  const leaving = await page.$$eval('.now [data-plane]', all => { const e = all.find(e => /At the gate/.test(e.textContent)); return { key: e.dataset.key, name: e.querySelector('b').textContent, gate: /Gate (\d+)/.exec(e.textContent)[1] }; });
  await press(`.now [data-key="${leaving.key}"]`);
  await is({ list: false, card: leaving.name });
  assert.equal(await page.$eval('.gate-strip', e => e.offsetHeight), 0, 'no map on a card');
  const facts = await page.$$eval('.ui-card .facts > div', all => all.map(e => e.innerText.replace(/\s+/g, ' ')));
  assert.equal(facts.length, 3); assert.match(facts.join(), /^GATE \d+,(BOARDS|BOARDING|BOARDED) ~\d+:\d\d [AP]M,(DEPARTS|DEPARTED) \d+:\d\d [AP]M$/i);
  if (!phone) { const h = await page.$eval('.ui-shell', e => e.offsetHeight); assert.ok(h <= 260, 'the card stays short: ' + h); }
  assert.equal(await text('.ui-card [data-act="walk"] span'), 'Walk to Gate ' + leaving.gate);
  await press('.ui-card [data-more]');
  await page.waitForSelector('.ui-card .model',{ visible:true, timeout:5000 });
  await press('.ui-card [data-more]');
  assert.deepEqual(await seen('.ui-search, .box-views'), [], 'a card has the box to itself');
  const corner = await page.$$eval('.ui-card .photo-camera, .ui-card .x', all => all.map(e => { const r = e.getBoundingClientRect(), s = document.querySelector('.ui-shell').getBoundingClientRect(); return [s.right - r.right, r.top - s.top]; }));
  assert.ok(corner.length === 2 && corner.every(([x, y]) => x < 70 && y < 24), JSON.stringify(corner));
  await press('.ui-card [data-act="walk"]');
  await page.waitForFunction(() => __debug.walk?.on, { timeout: 30000 });
  assert.equal(await text('.walk-map [aria-current="location"]'), leaving.gate);
  await back();
  await is({ inside: false, card: leaving.name });
  await press('.ui-card .x');   // leaves the flights, and Inside then opens at that gate
  await is({ list: false, card: false });
  await press('.box-views [data-to="in"]');
  await page.waitForFunction(() => __debug.walk?.on, { timeout: 30000 });
  assert.equal(await text('.walk-map [aria-current="location"]'), leaving.gate);
  await nearby(page, press, text, phone, leaving);
  await back();
  await is({ inside: false, card: false });
  assert.match((await seen('[data-to="in"]'))[0], /^Inside/);
  await press('.ui-field');
  await is(list);
  await press(`.now [data-key="${leaving.key}"]`);
  await is({ list: false, card: leaving.name });
  await press('.ui-card [data-act="cockpit"]');
  await page.waitForFunction(() => __debug.cockpit?.on, { timeout: 30000 });
  await back();
  await is({ cockpit: false, card: leaving.name });
  await back();
  await is(list);

  // Runways looks down on both strips, from outside or inside the terminal, and Aerial comes back.
  const rise = up => page.waitForFunction(up => (__debug.camera.position.y > 3500) === up, { timeout: 20000 }, up);
  const pressed = to => page.waitForSelector(`.box-views [data-to="${to}"][aria-pressed="true"]`);
  await press('.ui-feed-btn');
  await press('[data-to="field"]'); await rise(true); await pressed('field');
  await press('[data-to="air"]'); await rise(false); await pressed('air');
  await press('[data-to="in"]'); await page.waitForFunction(() => __debug.walk?.on); await pressed('in');
  await press('[data-to="field"]'); await page.waitForFunction(() => !__debug.walk.on); await rise(true); await pressed('field');
  // Enter from Runways, then go straight home without pressing Airport twice.
  await press('[data-to="in"]'); await page.waitForFunction(() => __debug.walk?.on); await pressed('in');
  await press('.box-photo'); await page.waitForSelector('#photo-dialog[open]');
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('#photo-dialog[open]'));
  await press('[data-to="air"]'); await pressed('air');
  await page.waitForFunction(p => Math.hypot(...__debug.camera.position.toArray().map((v, i) => v - p[i])) < 60, { timeout: 10000 }, from);
  await press('[data-to="in"]'); await page.waitForFunction(() => __debug.walk?.on);
  await press('.ui-field'); await page.focus('.ui-search input'); await page.keyboard.type(leaving.name);
  await page.waitForFunction(() => document.querySelector('.in-list')?.textContent.includes('View aircraft from above'));
  await page.keyboard.press('Enter');
  await is({ inside: false, card: leaving.name });
  await press('.ui-card .x');
  await press('.ui-field');
  await is(list);

  // A gate from the large map shows what is there and what is next.
  await press('.gate-strip .whole');
  await press('.gate-dialog[open] .gate-back');
  await page.waitForSelector('.gate-dialog[open]', {hidden:true});
  await is(list);
  await press('.gate-strip .whole');
  await press('.gate-dialog[open] [aria-label="Close map"]');
  await is({list:false, card:false});
  await press('.ui-field');
  await is(list);
  await press('.gate-strip .whole');
  await page.waitForSelector('.gate-dialog[open]');
  const map = await page.$eval('.gate-dialog[open]', dialog => {
    const gates = [...dialog.querySelectorAll('.gate-stop')];
    const list = dialog.querySelector('.gate-list');
    return {count:new Set(gates.map(g => g.dataset.ref)).size,
      fits:list.scrollHeight <= list.clientHeight + 1 && list.scrollWidth <= list.clientWidth + 1,
      horizontal:gates[0].offsetLeft < gates.at(-1).offsetLeft && gates[0].offsetTop > gates.at(-1).offsetTop};
  });
  assert.equal(map.count, 37);
  if (!phone) assert.ok(map.fits && map.horizontal, JSON.stringify(map));
  if (process.env.MAP_SHOTS) await page.screenshot({path:process.env.MAP_SHOTS + '-' + name + '.png'});
  await page.$eval(`.gate-dialog [data-ref="${leaving.gate}"]`, e => e.click());
  await is({ list: false, card: 'Gate ' + leaving.gate });
  assert.ok(await page.$$eval('.gate-flights .row', rows => rows.filter(r => r.offsetHeight).length <= 2));
  if (await page.$('.gate-flights summary')) {
    await press('.gate-flights summary');
    await page.waitForSelector('.gate-flights details[open] .row', {visible:true});
    await press('.gate-flights summary');
  }
  assert.ok((await page.$eval('.gate-flights', e => e.textContent)).includes(leaving.name));
  await back();
  await is(list);
  if (phone) { await back(); await is({ list: false, card: false }); } else await press('.ui-feed-btn');
  assert.equal(new URL(page.url()).pathname, '/airport/');
  await back();
  await wait(600);
  assert.equal(page.url(), 'about:blank', 'one more press leaves');
  await page.close();
  console.log(name, 'passed ·', rows.length, 'arrivals,', flying.name + ',', absent.name + ',', leaving.name, 'and Gate', leaving.gate);
}
try {
  for (const [name, view] of Object.entries(VIEWS)) if (!only || only === name) await check(name, view);
  assert.deepEqual(errors, []);
} finally { await Promise.race([browser.close(), wait(3000)]); browser.process()?.kill('SIGKILL'); }
