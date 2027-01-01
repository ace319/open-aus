// Local Explore only. Sits in several flight decks and checks the view out, the controls and the way back.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

// Use daylight so the windshield brightness check works after sunset.
const url = new URL('/airport/?flights=explore&look=b&traffic=0&welcome=0&arrival=0', process.argv[2] || 'http://127.0.0.1:8787');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw Error('Local preview only');
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, pipe: true });
const button = '.ui-card [data-act="cockpit"]';
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', r => r.url().startsWith(url.origin + '/') && !r.url().includes('/api/')
    ? r.continue() : r.respond({status: 503, body: ''}));
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    await page.setViewport({width, height});
    await page.goto(url.href, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => window.__ready && window.__debug?.ui && __debug.groups.terminal, {timeout: 60000});
    // one parked aircraft of every type on the field
    const ids = await page.evaluate(() => Object.values(Object.fromEntries(__debug.ui.items.filter(it => !it.motion).map(it => [it.type, it.id]))));
    assert.ok(ids.length > 6);
    for (const id of width < 600 ? ids.slice(0, 3) : ids) {
      await page.evaluate(id => __debug.ui.select(id, {snap: true}), id);
      await page.waitForSelector(button, {visible: true});
      const before = await page.evaluate(() => ({fov: __debug.camera.fov, near: __debug.camera.near}));
      await page.$eval(button, e => e.click());
      await page.waitForFunction(() => __debug.cockpit?.on, {timeout: 20000});
      const view = await page.evaluate(async () => {
        const {THREE, renderer, cockpit, camera} = __debug, frame = () => new Promise(requestAnimationFrame);
        cockpit.aimAt(0.12, 0.02);
        for (let i = 0; i < 6; i++) await frame();
        // how bright the windshield is, read from the picture itself: the aircraft's own dark nose must not fill it
        const shot = document.createElement('canvas'); shot.width = 160; shot.height = 90;
        const g = shot.getContext('2d');
        const wait = new Promise(done => { const draw = renderer.render; renderer.render = function (...a) { draw.apply(this, a); if (a[0] !== __debug.scene) { renderer.render = draw; g.drawImage(renderer.domElement, 0, 0, 160, 90); done(); } }; });
        cockpit.aimAt(0.12, 0.021); await wait;
        const px = g.getImageData(50, 25, 50, 20).data; let light = 0;
        for (let i = 0; i < px.length; i += 4) light += (px[i] + px[i + 1] + px[i + 2]) / 765 / (px.length / 4);
        const boxes = [...document.querySelectorAll('.cockpit button, .cockpit-title')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect());
        return {type: cockpit.item.type, light, near: camera.near, inside: boxes.every(b => b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight)};
      });
      console.log({width, ...view});
      if (process.env.SHOT) await page.screenshot({path: process.env.SHOT + '-' + width + '-' + view.type + '.jpg', quality: 88});
      assert.ok(view.light > 0.2, view.type + ' has something in the way of the windshield');
      assert.ok(view.inside, 'Controls run off the screen');
      // Looking ahead there is only the title and the way out. "Look ahead" appears once you have looked away.
      const buttons = () => page.evaluate(() => [...document.querySelectorAll('.cockpit button')].filter(e => e.offsetParent).map(e => e.innerText.trim()));
      assert.deepEqual(await buttons(), ['Outside view']);
      await page.evaluate(async () => { __debug.cockpit.aimAt(1.4, 0); for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); });
      assert.deepEqual(await buttons(), ['Outside view', 'Look ahead']);
      await page.keyboard.press('Escape');
      const after = await page.evaluate(() => ({on: __debug.cockpit.on, fov: __debug.camera.fov, near: __debug.camera.near, orbit: __debug.controls.enabled,
        bare: __debug.ui.items.some(it => { let n = 0; it.group.traverse(m => { if (m.isMesh && m.material.colorWrite === false) n++; }); return n; })}));
      assert.equal(after.on, false); assert.equal(after.orbit, true);
      assert.ok(Math.abs(after.fov - before.fov) < 0.5, 'The zoom comes back');
      assert.equal(after.bare, false, 'The aircraft gets its paint back');
    }
  }
  assert.deepEqual(errors, []);
  console.log('Cockpit view checks passed');
} finally { await browser.close(); }
