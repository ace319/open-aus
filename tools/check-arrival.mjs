// Smoke test against a locally served npm run build, including the inert preload.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const origin = new URL(process.argv[2] || 'http://127.0.0.1:8787');
assert.ok(['localhost', '127.0.0.1'].includes(origin.hostname));
const chrome = process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'};
const browser = await puppeteer.launch({...chrome, headless:true, pipe:true, defaultViewport:{width:1120,height:660}});
try {
  for (const mode of ['home', 'direct', 'interrupt', 'reduced', 'fallback']) {
    if(process.argv.includes('--motion') && !['home','direct'].includes(mode)) continue;
    const page = await browser.newPage();
    const errors = [];
    // Measure actual viewer submissions, including the move into the final pose.
    // The hook lives only in the test browser, never in the production frame loop.
    const observe = () => {
      if (window.submissions) return;
      window.submissions = [];
      requestAnimationFrame(function attach() {
        const debug = window.__debug;
        if (!debug) return requestAnimationFrame(attach);
        const render = debug.renderer.render;
        debug.renderer.render = function(scene, ...args) {
          const result = render.call(this, scene, ...args);
          if (scene === debug.scene) window.submissions.push(performance.now());
          return result;
        };
      });
    };
    if (mode !== 'home') await page.evaluateOnNewDocument(observe);
    page.on('pageerror', e => errors.push(e.message));
    // Block the test endpoints in Chrome. Pausing every request in Puppeteer
    // can stall simultaneous importScripts calls from the two geometry workers.
    const session=await page.createCDPSession();
    await session.send('Network.enable');
    await session.send('Network.setBlockedURLs',{urls:['*://*/api/*','https://*']});
    if (mode === 'fallback') {
      // Dedicated worker scripts are requested in their own network targets.
      await page.setRequestInterception(true);
      page.on('request', req => {
        const url = new URL(req.url());
        const block = url.origin !== origin.origin || url.pathname.startsWith('/api/') ||
          /\/(coverage\.bin|terminal-worker\.js|sky\.js|approach\.js)$/.test(url.pathname);
        return block ? req.abort() : req.continue();
      });
    }
    if (mode === 'reduced') await page.emulateMediaFeatures([{name:'prefers-reduced-motion', value:'reduce'}]);
    const path = mode === 'home' ? '/' : '/airport/?flights=explore&quality=full&welcome=0&traffic=0';
    await page.goto(origin.origin + path, {waitUntil:'domcontentloaded'});
    let frame = page.mainFrame();
    if (mode === 'home') {
      assert.equal(await page.$('#viewer'), null);
      await page.click('#airport');
      const iframe = await page.waitForSelector('#viewer');
      frame = await iframe.contentFrame();
      await frame.waitForFunction(() => performance.getEntriesByName('arrival-preloaded').length);
      await frame.evaluate(observe);
    }
    if (mode === 'interrupt') {
      await frame.waitForFunction(() => performance.getEntriesByName('arrival-motion').length);
      await page.mouse.move(510,310);
      await page.mouse.down();
      await page.mouse.move(645,340,{steps:5});
      await page.mouse.up();
    }
    await frame.waitForFunction(() => window.__ready?.detailAfterMs, {timeout:90000});
    const state = await frame.evaluate(() => ({
      marks: Object.fromEntries(performance.getEntriesByType('mark').map(m => [m.name, m.startTime])),
      draws: window.submissions, mapFrames: __debug.approachFrames, pieces: __ready.pieces, ready: __ready.detailAfterMs,
      doors: AUS.terminal.doors.length, bridges: AUS.bridgePlan.length,
      hidden: document.body.classList.contains('approaching')
    }));
    const {marks} = state;
    assert.deepEqual(errors, []);
    assert.equal(state.hidden,false);
    assert.equal(state.doors,36);
    assert.equal(state.bridges,36);
    for (const layer of ['terminal','bridges','ground','markings']) assert.equal(state.pieces[layer],'ok');
    if (mode === 'reduced') assert.ok(!marks['arrival-start']);
    else if (mode === 'interrupt') assert.ok(marks['arrival-interrupted'] && !marks['arrival-settled']);
    else assert.ok(marks['arrival-settled'] > marks['arrival-start']);
    if (mode === 'home' || mode === 'direct') {
      const {draws, mapFrames} = state;
      const settled = marks['arrival-settled'];
      const end = draws.findIndex(t => t >= settled);
      assert.ok(end > 0);
      let times;
      if (mapFrames) {
        assert.ok(mapFrames.length > 1 && marks['arrival-layer-ground'] <= marks['arrival-detail']);
        assert.ok(marks['arrival-detail'] <= marks['arrival-turn'] && marks['arrival-turn'] < settled);
        assert.ok(marks['arrival-shaders'] <= marks['arrival-detail']);
        assert.ok(marks['arrival-maps'] <= marks['arrival-detail']);
        times = [marks['arrival-motion'], ...mapFrames,
          ...draws.slice(0, end + 1).filter(t => t >= marks['arrival-turn'])];
      } else {
        const start = draws.findIndex(t => t >= marks['arrival-motion']);
        assert.ok(start > 0 && end > start);
        times = draws.slice(start - 1, end + 1);
      }
      const gaps = times.slice(1).map((t,i) => t - times[i]);
      const worst = Math.max(...gaps);
      const startGap = times[gaps.indexOf(worst)];
      const previous = Object.entries(marks).filter(([key,t])=>key.startsWith('arrival-') && t<=startGap)
        .sort((a,b)=>b[1]-a[1])[0];
      console.log(mode,'layer completion relative to gap start (ms)',Object.fromEntries(
        Object.entries(marks).filter(([key])=>key.startsWith('arrival-layer-')).map(([key,t])=>[key,Math.round(t-startGap)])));
      console.log(mode,'slowest frame followed',previous?.[0], 'by',Math.round(startGap-previous?.[1]),'ms',
        'and ended', Math.round(startGap+worst-marks['arrival-detail']),'ms relative to detail');
      console.log(mode, gaps.length, 'descent frames, largest gap', worst.toFixed(1), 'ms');
      if (process.env.MAX_DESCENT_MS) assert.ok(worst < Number(process.env.MAX_DESCENT_MS));
    }
    if (mode !== 'home') {
      assert.equal(!!marks['aus-sky-worker'], mode !== 'fallback');
      assert.equal(!!marks['aus-terminal-worker'], mode !== 'fallback');
      assert.equal(!!marks['aus-coverage'], mode !== 'fallback');
    }
    console.log(mode, 'passed', state.ready, 'ms to detail');
    await page.close();
  }
} finally {
  await browser.close();
}
