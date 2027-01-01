// Run against a local build. No live API calls or provider keys.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const url = new URL('/airport/?flights=explore&traffic=0&welcome=0&only=terminal,bridges&view=home',
  process.argv[2] || 'http://127.0.0.1:8787/');
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw Error('Use a local preview');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, pipe: true, defaultViewport: {width: 1366, height: 768, deviceScaleFactor: 2}
});
try {
  const page = (await browser.pages())[0], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', r => r.url().startsWith(url.origin + '/') && !r.url().includes('/api/')
    ? r.continue() : r.respond({status: 503, body: '{}'}));
  await page.goto(url.href, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__ready?.ui, {timeout: 60000});
  assert.equal(await page.evaluate(() => __ready.lite), false);
  for (const [width,height] of [[1620,900],[1200,720],[1366,768]]) {
    await page.setViewport({width,height,deviceScaleFactor:2});
    await page.waitForFunction((w,h) => {
      const { renderer, camera } = __debug;
      const ratio = Math.min(2,2880 / w);
      return renderer.domElement.width === Math.floor(w*ratio) &&
        renderer.domElement.height === Math.floor(h*ratio) &&
        Math.abs(camera.aspect-w/h)<1e-6 && renderer.info.render.calls>0;
    }, {timeout:10000}, width,height);
  }
  console.log('Full WebGL resize and resolution recovery passed');
  const navigation = page.waitForNavigation({waitUntil:'domcontentloaded'});
  await page.evaluate(() => __debug.renderer.getContext().getExtension('WEBGL_lose_context').loseContext());
  await navigation;
  await page.waitForFunction(() => window.__ready?.ui, {timeout:60000});
  assert.deepEqual(await page.evaluate(() => [__ready.lite, __ready.software, __ready.calls>0]), [true,false,true]);
  assert.deepEqual(errors, []);
  console.log('WebGL context loss recovered to lightweight 3D');
} finally {
  await browser.close();
}
