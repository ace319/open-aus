// The weather callback and initial lighting share the same equirectangular sky.
function paintAirportSky({ lite, LOOK, SUN, report, cloudsOnly = false }) {
  const canvas = () => typeof document === 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
  const W = cloudsOnly ? (lite ? 1024 : 2048) : lite ? 2048 : 4096, H = W / 2, c = canvas(), g = c.getContext('2d');   // a quarter of the work on a phone
  c.width = W; c.height = H;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const ramp = (stops) => { const s = stops.map(([d, h]) => [d, rgb(h)]); return (deg) => { for (let i = 1; i < s.length; i++) if (deg >= s[i][0]) { const [d0, a] = s[i - 1], [d1, b] = s[i], t = (d0 - deg) / (d0 - d1); return a.map((v, k) => v + (b[k] - v) * t); } return s.at(-1)[1]; }; };
  const near = ramp(LOOK.sky), away = ramp(LOOK.skyAway), sunAz = Math.atan2(SUN.z, SUN.x);
  const toSun = (u) => { const t = 0.5 + 0.5 * Math.cos((u - 0.5) * 2 * Math.PI - sunAz); return t * t; };
  if (!cloudsOnly) { // the clear sky, small and smooth, then enlarged
    const w = 512, h = 1024, s = canvas(), k = s.getContext('2d'), im = k.createImageData(w, h);
    s.width = w; s.height = h;
    const warm = Array.from({ length: w }, (_, i) => toSun((i + 0.5) / w));
    let sd = 7;
    for (let j = 0, o = 0; j < h; j++) { const deg = 90 - ((j + 0.5) / h) * 180, a = near(deg), b = away(deg); for (let i = 0; i < w; i++, o += 4) { sd = (sd * 16807) % 2147483647; const n = sd / 2147483647 - 0.5; for (let q = 0; q < 3; q++) im.data[o + q] = b[q] + (a[q] - b[q]) * warm[i] + n; im.data[o + 3] = 255; } }
    k.putImageData(im, 0, 0);
    g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, W, H);
  }
  const sx = (sunAz / (2 * Math.PI) + 0.5) * W, sy = H * (0.5 - Math.asin(SUN.y) * (180 / Math.PI) / 180);
  const glow = (list) => { g.globalCompositeOperation = 'lighter'; for (const [r0, rgba] of list) { const r = r0 * W / 2048; for (const dx of [-W, 0, W]) { const gr = g.createRadialGradient(sx + dx, sy, 0, sx + dx, sy, r); gr.addColorStop(0, `rgba(${rgba})`); gr.addColorStop(1, 'rgba(255,160,100,0)'); g.fillStyle = gr; g.fillRect(sx + dx - r, sy - r, r * 2, r * 2); } } g.globalCompositeOperation = 'source-over'; };
  { // clouds, from the horizon to 50 degrees
    const TOP = 50, rows = Math.round(H * TOP / 180), w = W / 2, h = Math.round(rows * 0.75), s = canvas(), k = s.getContext('2d'), im = k.createImageData(w, h), d = im.data;
    s.width = w; s.height = h;
    const N = 256, nt = new Float32Array(N * N); { let sd = 41; for (let i = 0; i < nt.length; i++) nt[i] = (sd = (sd * 16807) % 2147483647) / 2147483647; }
    const vn = (x, y, p) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), x0 = ((xi % p) + p) % p, x1 = (x0 + 1) % p, y0 = (yi & 255) * N, y1 = ((yi + 1) & 255) * N, a = nt[y0 + (x0 & 255)], b = nt[y0 + (x1 & 255)], e = nt[y1 + (x0 & 255)], f = nt[y1 + (x1 & 255)]; return a + (b - a) * ux + (e - a) * uy + (a - b - e + f) * ux * uy; };
    const fbm = (x, y, p, o) => { let v = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { v += a * vn(x, y + i * 17, p); t += a; x *= 2; y *= 2; p *= 2; a *= 0.52; } return v / t; };
    const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const cover = Math.max(0, ...(report?.clouds || []).map((q) => ({ FEW: 0.42, SCT: 0.52, BKN: 0.66, OVC: 0.9, VV: 0.9 })[q.cover] || 0)) || (report ? 0.3 : 0.5);
    const cut = 0.8 - 0.55 * cover;
    const LIT = [255, 214, 176], ROSE = [244, 150, 138], SHADE = [128, 112, 156];
    for (let j = 0, o = 0; j < h; j++) {
      const el = TOP * (1 - (j + 0.5) / h), dist = 1 / Math.tan((el + 3.5) * Math.PI / 180);
      for (let i = 0; i < w; i++, o += 4) {
        const u = (i + 0.5) / w, warm = toSun(u);
        // the bank: tall heads that thin out by about 13 degrees
        const bank = (x, e) => fbm(x * 28, e * 0.17 + 3, 28, 6) - 0.021 * e + 0.05;
        const hump = 0.3 * (vn(u * 9, 2.5, 9) - 0.5);
        let a1 = 0, l1 = 0;
        if (el < 20) { const b0 = bank(u, el) + hump; a1 = step(cut - 0.09, cut + 0.01, b0) * step(0, 1.6, el); if (a1 > 0.01) l1 = Math.min(1, Math.max(0, 0.45 + (b0 - bank(u, el + 1.3) - hump) * 5)); }
        // the high layer: ripples that close up toward the horizon
        const az = u * 2 * Math.PI, px = Math.cos(az) * dist * 2.1 + 40, pz = Math.sin(az) * dist * 2.1 + 40;
        const b2 = el > 6 ? fbm(px * 1.2, pz * 2.6, 256, 5) : 0, a2 = 0.62 * step(cut + 0.03, cut + 0.24, b2) * step(6, 15, el) * (1 - step(36, 50, el));
        const a = a1 + a2 * (1 - a1); if (a < 0.004) continue;
        const lit = a1 > 0.01 ? l1 * (0.55 + 0.45 * warm) : 0.75, k1 = Math.min(1, lit * 2), k2 = Math.max(0, lit * 2 - 1), dim = 0.86 + 0.14 * warm;
        for (let q = 0; q < 3; q++) { const v = SHADE[q] + (ROSE[q] - SHADE[q]) * k1; d[o + q] = (v + (LIT[q] - v) * k2) * dim; }
        d[o + 3] = 255 * a * (0.72 + 0.2 * step(0, 6, el));
      }
    }
    k.putImageData(im, 0, 0);
    g.drawImage(s, 0, 0, w, h, 0, H / 2 - rows, W, rows);
  }
  if (!cloudsOnly) glow(LOOK.glow);
  return c;
}

if (typeof window === 'undefined') {
  self.onmessage = ({ data }) => {
    try {
      const image = paintAirportSky(data).transferToImageBitmap();
      postMessage(image, [image]);
    } catch (error) {
      postMessage({ error: String(error) });
    }
  };
} else window.AUS.paintSky = paintAirportSky;
