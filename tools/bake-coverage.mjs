// Run after npm run build. Capture the original rasterizer on the full field,
// including the road and parking geometry that arrives with scenery.js.
import {createServer} from 'node:http';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve, sep, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gzipSync, gunzipSync} from 'node:zlib';
import {coverageKey, sha256} from '../worker/coverage.mjs';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
const key = await coverageKey(join(dist, 'airport'));
if (key !== await coverageKey(join(root, 'airport'))) throw Error('Run npm run build first');
const mime = {'.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json'};
const server = createServer(async (req, res) => {
  try {
    const path = resolve(dist, '.' + new URL(req.url, 'http://localhost').pathname);
    if (!path.startsWith(dist + sep)) throw Error('Outside build');
    const data = await readFile(path);
    res.writeHead(200, {'Content-Type': mime[extname(path)] || 'application/octet-stream'});
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  const origin = 'http://127.0.0.1:' + server.address().port;
  const chrome = process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel:'chrome'};
  browser = await puppeteer.launch({...chrome, headless:true, pipe:true});
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', req => req.url().startsWith(origin + '/') ? req.continue() : req.abort());
  await page.evaluateOnNewDocument(() => {
    const parts = [];
    window.AUS = {recordCoverage: (...arrays) => parts.push(...arrays)};
    window.packCoverage = async () => {
      const stream = new Blob(parts).stream().pipeThrough(new CompressionStream('gzip'));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      let binary = '';
      for (let i=0; i<bytes.length; i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
      return btoa(binary);
    };
  });
  await page.goto(origin + '/airport/index.html?flights=explore&welcome=0&traffic=0&quality=full&arrival=0&coverage=0&geometry=main');
  await page.waitForFunction(() => window.__ready?.detailAfterMs, {timeout:90000});
  const encoded = await page.evaluate(() => {
    if (__ready.pieces.ground !== 'ok') throw Error('Ground failed');
    return packCoverage();
  });
  const raw = gunzipSync(Buffer.from(encoded,'base64'));
  let offset = 0;
  for (let i=0; i<72; i++) {
    if (raw[offset++]) for (let layer=0; layer<3; layer++) if (raw[offset++]) offset += 2*321*321;
    offset += 2*41*41;
  }
  if (offset !== raw.length) throw Error('Incomplete field coverage');
  const manifest = {key, hash:sha256(raw)};
  const packed = gzipSync(raw,{level:9});
  await writeFile(join(root,'airport/coverage.bin'),packed);
  await writeFile(join(root,'worker/coverage.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log('Coverage:',packed.length,'bytes',manifest);
} finally {
  await browser?.close();
  server.close();
}
