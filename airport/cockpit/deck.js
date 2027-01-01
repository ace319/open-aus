/* The flight deck of one aircraft type, in code, seen from a pilot's seat.

   AUS.cockpit.layout(spec, type)            where the eyes, windows and panels are, from the type's own body and flight deck glass
   AUS.cockpit.build(THREE, spec, type, o)   -> { root, layout, screens, light(...), power(k), dispose() }

   COORDINATES. Meters from the point midway between the pilots' eyes: f ahead, u up, r right. The windows are the panes
   painted on the outside of the same aircraft (spec.cockpit), so the view out matches the plane you were looking at.
   The panels, seats and controls are a typical arrangement for the family, not a survey of one airline's aircraft. */
(() => {
  const AUS = window.AUS = window.AUS || {};
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

  /* Families. `yoke` or a sidestick, the colors of the panels, and the screens: [slot, center r, width, height, row]. */
  const six = (w, a, b) => [['pfd', -a, w, w], ['nd', -b, w, w], ['nd', b, w, w], ['pfd', a, w, w]];
  const pairs = (w, h, a, b) => [['aux', -a - w / 2 + w / 6, w / 3, h], ['pfd', -a + w / 6, w * 2 / 3, h], ['nd', -b - w / 6, w * 2 / 3, h], ['eng', -b + w / 3, w / 3, h],
    ['sys', b - w / 6, w * 2 / 3, h], ['aux', b + w / 3, w / 3, h], ['pfd', a - w / 6, w * 2 / 3, h], ['aux', a + w / 3, w / 3, h]];
  const STYLE = {
    ng: { yoke: true, wheels: true, panel: '#7d7f7c', trim: '#9b9a93', dark: '#34363a', seat: '#4c5159', screens: [...six(0.178, 0.735, 0.525), ['eng', 0, 0.15, 0.178], ['sby', -0.3, 0.085, 0.085]], lower: true },
    max: { yoke: true, wheels: true, panel: '#77797a', trim: '#96958f', dark: '#303237', seat: '#474c55', screens: [...pairs(0.3, 0.2, 0.655, 0.325), ['sby', 0, 0.085, 0.085]], lower: false },
    brown: { yoke: true, panel: '#8b8071', trim: '#a89c8a', dark: '#3a3631', seat: '#5d5347', screens: [...six(0.19, 0.76, 0.545), ['eng', 0, 0.16, 0.19], ['sby', -0.31, 0.085, 0.085]], lower: true },
    dream: { yoke: true, panel: '#66686b', trim: '#85868a', dark: '#292b30', seat: '#3f444c', screens: pairs(0.36, 0.235, 0.735, 0.355), lower: true },
    bus: { yoke: false, panel: '#6b7f8d', trim: '#8a9ca8', dark: '#2f363d', seat: '#3b4c66', screens: [...six(0.18, 0.745, 0.545), ['eng', 0, 0.152, 0.18], ['sby', -0.27, 0.08, 0.08]], lower: true },
    wide: { yoke: false, panel: '#66757f', trim: '#87959e', dark: '#2b3238', seat: '#374459', screens: pairs(0.35, 0.235, 0.74, 0.37), lower: true },
    ejet: { yoke: true, panel: '#5d6267', trim: '#7d8287', dark: '#2a2d31', seat: '#454a52', screens: [...six(0.19, 0.66, 0.44), ['eng', 0, 0.16, 0.19], ['sby', -0.22, 0.07, 0.07]], lower: false },
    cs: { yoke: false, panel: '#565c62', trim: '#777d83', dark: '#272a2e', seat: '#41464e', screens: pairs(0.3, 0.2, 0.66, 0.33), lower: true },
    crj: { yoke: true, panel: '#716b62', trim: '#8f887d', dark: '#2f2c29', seat: '#4d4842', screens: [...six(0.15, 0.69, 0.51), ['eng', -0.095, 0.13, 0.15], ['sys', 0.1, 0.15, 0.15], ['sby', 0.27, 0.07, 0.07]], lower: false },
    jet: { yoke: true, panel: '#4b4c50', trim: '#6a6661', dark: '#232428', seat: '#a58d6c', screens: [['pfd', -0.6, 0.2, 0.2], ['aux', -0.45, 0.1, 0.2], ['nd', -0.24, 0.2, 0.2], ['eng', -0.09, 0.1, 0.2], ['aux', 0.09, 0.1, 0.2], ['nd', 0.24, 0.2, 0.2], ['aux', 0.45, 0.1, 0.2], ['pfd', 0.6, 0.2, 0.2]], lower: false },
    prop: { yoke: true, fixed: true, panel: '#3b3d41', trim: '#5a5c60', dark: '#1f2023', seat: '#54575c', screens: [['pfd', -0.4, 0.2, 0.2], ['eng', -0.115, 0.075, 0.17], ['nd', 0.03, 0.18, 0.17], ['pfd', 0.4, 0.2, 0.2], ['sby', -0.225, 0.07, 0.07]], lower: false },
  };
  const FAMILY = { b737: 'ng', b738: 'ng', b739: 'ng', b38m: 'max', b39m: 'max', b763f: 'brown', b772: 'brown', b789: 'dream', a319: 'bus', a320: 'bus', a321: 'bus', a21n: 'bus', a35k: 'wide',
    e170: 'ejet', e175: 'ejet', e295: 'ejet', a223: 'cs', crj7: 'crj', crj9: 'crj', bizjet: 'jet', c208: 'prop' };

  /** Round a polygon's corners so the glass has the soft corners of a real pane. */
  function rounded(poly, radius) {
    const out = [], n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], a = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1, lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1, ka = Math.min(radius / la, 0.42), kb = Math.min(radius / lb, 0.42);
      const u = [mix(p[0], a[0], ka), mix(p[1], a[1], ka)], v = [mix(p[0], b[0], kb), mix(p[1], b[1], kb)];
      for (let k = 0; k <= 4; k++) { const t = k / 4, s = 1 - t; out.push([s * s * u[0] + 2 * s * t * p[0] + t * t * v[0], s * s * u[1] + 2 * s * t * p[1] + t * t * v[1]]); }
    }
    return out;
  }

  function layout(spec, type) {
    if (!spec?.cockpit?.length) return null;
    const curve = window.Aircraft.curve, T = curve(spec.body.top), B = curve(spec.body.bottom), H = curve(spec.body.half);
    const crown = spec.cockpit[0].filter((p) => p[1] === 'crown').map((p) => p[0]), front = Math.min(...crown), top = Math.max(...crown);
    // the pilots sit beside the side windows, a little behind the top of the windshield
    const eye = top + clamp(0.62 - (top - front) * 0.1, 0.5, 0.62);
    const span = [Infinity, -Infinity];
    for (const pane of spec.cockpit) for (let i = 0; i < pane.length; i++) {
      const at = (p) => (p[1] === 'crown' ? T(p[0]) : p[1]), a = pane[i], b = pane[(i + 1) % pane.length];
      if ((a[0] - eye) * (b[0] - eye) > 0 || a[0] === b[0]) continue;
      const y = mix(at(a), at(b), (eye - a[0]) / (b[0] - a[0])); span[0] = Math.min(span[0], y); span[1] = Math.max(span[1], y);
    }
    if (!Number.isFinite(span[0])) return null;
    const y0 = mix(span[0], span[1], 0.6);
    // the body's cross-section at f: an ellipse, relative to the eyes
    const section = (f) => { const s = Math.max(0.02, eye - f), t = T(s), b = B(s); return { c: (t + b) / 2 - y0, h: Math.max(0.02, (t - b) / 2), w: Math.max(0.02, H(s)) }; };
    const here = section(0), side = here.w * Math.sqrt(Math.max(0, 1 - (here.c / here.h) ** 2));
    const F0 = eye - front + 0.12, F1 = -1.18, PHI = 2.15;
    /** a body point: phi runs from the crown down either side */
    const at = (f, phi, sign = 1, inset = 0) => { const q = section(f); return [f, q.c + (q.h - inset) * Math.cos(phi), sign * (q.w - inset) * Math.sin(phi)]; };
    const panes = spec.cockpit.map((pane) => rounded(pane.map(([s, y]) => {
      const f = eye - s, q = section(f), u = y === 'crown' ? 0 : Math.min(y, T(s) - 0.012) - y0;
      return [f, y === 'crown' ? 3 * Math.PI / 180 : Math.max(3 * Math.PI / 180, Math.acos(clamp((u - q.c) / q.h, -1, 1)))];
    }), 0.05));
    // the type whose flight deck glass is one dark mask still has posts between its panes
    const posts = spec.cockpit.length === 1 ? [[eye - top - 0.16, 0.05], [eye - top - 0.62, 0.05]] : [];
    const sill = Math.min(...spec.cockpit[0].filter((p) => p[1] !== 'crown').map((p) => p[1])) - y0;
    const lipF = 0.6, lip = -Math.max(0.215, 0.04 + lipF * -sill / (eye - front));
    return { type, style: STYLE[FAMILY[type] || 'ng'], eye, y0, seat: Math.min(0.53, side - 0.42), section, at, panes, posts, F0, F1, PHI, sill, lip, lipF, side, origin: spec.origin,
      engines: (spec.engines || []).reduce((n, e) => n + (e.mirror === false || !e.z ? 1 : 2), 0) || 1, floor: -Math.min(1.2, 0.72 * (y0 - B(eye)) + 0.2) };
  }

  /* one small tile of surface grain, shared by every flight deck: the slope of a leathery pebble in red and green, its tone in blue */
  let grain = null;
  function grainMap(THREE) {
    if (grain) return grain;
    const N = 256, h = new Float32Array(N * N), data = new Uint8Array(N * N * 4); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [cells, amp] of [[8, 0.35], [32, 0.4], [64, 0.45], [128, 0.2]]) {
      const v = Float32Array.from({ length: cells * cells }, rnd), size = N / cells;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = Math.floor(x / size), j = Math.floor(y / size), a = smooth(0, 1, x / size - i), b = smooth(0, 1, y / size - j), at = (p, q) => v[(q % cells) * cells + p % cells]; h[y * N + x] += amp * (mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b) - 0.5); }
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = (p, q) => h[((q + N) % N) * N + (p + N) % N], i = (y * N + x) * 4; data[i] = clamp(128 + (at(x - 1, y) - at(x + 1, y)) * 420, 0, 255); data[i + 1] = clamp(128 + (at(x, y - 1) - at(x, y + 1)) * 420, 0, 255); data[i + 2] = clamp(128 + at(x, y) * 190, 0, 255); data[i + 3] = 255; }
    grain = new THREE.DataTexture(data, N, N); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.magFilter = THREE.LinearFilter; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.anisotropy = 4; grain.needsUpdate = true;
    return grain;
  }

  /* ---------- the model ---------- */
  function build(THREE, spec, type, { lite = false } = {}) {
    const L = layout(spec, type); if (!L) return null;
    const S = L.style, { section, at, F0, F1, PHI } = L, rE = L.seat;

    /* The openings, once: phi across, f down. The same map cuts the shell, lets the sun in and lights the bake. */
    const MW = lite ? 1024 : 2048, MH = MW, mask = document.createElement('canvas'); mask.width = MW; mask.height = MH;
    const mg = mask.getContext('2d', { willReadFrequently: true });
    const px = (f, phi) => [(F0 - f) / (F0 - F1) * MW, phi / PHI * MH];
    const trace = (poly) => { mg.beginPath(); poly.forEach(([f, phi], i) => mg[i ? 'lineTo' : 'moveTo'](...px(f, phi))); mg.closePath(); };
    mg.fillStyle = '#000'; mg.fillRect(0, 0, MW, MH); mg.fillStyle = '#fff';
    for (const p of L.panes) { trace(p); mg.fill(); }
    mg.fillStyle = '#000';
    for (const [f, w] of L.posts) { const a = px(f + w / 2, 0), b = px(f - w / 2, 0); mg.beginPath(); mg.moveTo(a[0], 0); mg.lineTo(b[0], 0); mg.lineTo(b[0] + MW * 0.05, MH * 0.6); mg.lineTo(a[0] + MW * 0.05, MH * 0.6); mg.fill(); }
    const small = 256, sm = document.createElement('canvas'); sm.width = sm.height = small; const sg = sm.getContext('2d'); sg.drawImage(mask, 0, 0, small, small);
    const holes = sg.getImageData(0, 0, small, small).data;
    const open = (f, phi) => { const i = Math.floor((F0 - f) / (F0 - F1) * small), j = Math.floor(phi / PHI * small); return i < 0 || j < 0 || i >= small || j >= small ? 0 : holes[(j * small + i) * 4] / 255; };

    /* ---------- soft daylight, worked out once: how much of the sky each point can see through the glass */
    const blocks = [], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];   // blocks: [f0, f1, u0, u1, r0, r1]
    const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
    /** a spot on the shell: the point, the way in, and the directions along the body and around it */
    const spot = (f, phi, s, lift = 0) => { const p = at(f, phi, s, lift), along = unit(sub(at(f + 0.01, phi, s, lift), at(f - 0.01, phi, s, lift))), round = unit(sub(at(f, phi + 0.01, s, lift), at(f, phi - 0.01, s, lift))); let n = unit(cross(along, round)); if (n[1] * p[1] + n[2] * p[2] > 0) n = n.map((v) => -v); return { p, n, along, round }; };
    // the glass, cut into small tiles. Each one lights what faces it, so the light falls off smoothly with no speckle.
    const tiles = [], TILE = lite ? 0.12 : 0.085;
    for (const s of [-1, 1]) for (let f = F0; f > F1; f -= TILE) { const q = section(f), step = TILE / Math.max(0.2, (q.h + q.w) / 2); for (let phi = step / 2; phi < PHI; phi += step) if (open(f, phi) > 0.5) { const { p, n } = spot(f, phi, s); tiles.push([...p, ...n]); } }
    function shade(p, n) {
      if (!n[0] && !n[1] && !n[2]) n = [0, 1, 0];   // a pinched corner has no direction of its own
      let sum = 0;
      for (const w of tiles) {
        const x = w[0] - p[0], y = w[1] - p[1], z = w[2] - p[2], facing = x * n[0] + y * n[1] + z * n[2]; if (facing <= 0) continue;
        const through = -(x * w[3] + y * w[4] + z * w[5]); if (through <= 0) continue;
        const d2 = x * x + y * y + z * z, share = facing * through * TILE * TILE / (Math.PI * d2 * (d2 + TILE * TILE)); if (share < 2e-5) continue;
        let clear = true;
        for (const o of blocks) {
          let near = 0.03, far = 1;
          for (let i = 0; i < 3 && near < far; i++) { const v = i === 0 ? x : i === 1 ? y : z, inv = 1 / (v || 1e-9), a = (o[2 * i] - p[i]) * inv, b = (o[2 * i + 1] - p[i]) * inv; near = Math.max(near, Math.min(a, b)); far = Math.min(far, Math.max(a, b)); }
          if (near < far) { clear = false; break; }
        }
        if (clear) sum += share * mix(0.55, 1, smooth(-0.3, 0.1, y / Math.sqrt(d2)));
      }
      return Math.min(1, sum);
    }

    /* ---------- geometry, gathered into one mesh */
    const g = { p: [], n: [], c: [], t: [], l: [], s: [], i: [] };   // t: u, v, kind (0 paint, 1 artwork, 2 screen, 3 cut shell)
    let tint = [1, 1, 1], lit = null, skin = [0.3, 0.14];       // lit: a fixed light value for small parts. skin: how it shines, and how grainy it is
    const color = (hex, k = 1, shine = 0.3, grain = 0.14) => { const c = new THREE.Color(hex); tint = [c.r * k, c.g * k, c.b * k]; skin = [shine, grain]; };
    const put = (p, n, uv = [0, 0], kind = 0) => { g.p.push(...p); g.n.push(...n); g.c.push(...tint); g.t.push(uv[0], uv[1], kind); g.l.push(lit ?? -1); g.s.push(...skin); return g.p.length / 3 - 1; };
    const lerp3 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
    /** a grid over a function (i, j in 0..1) -> point. Faces whichever way `toward` lies. */
    function sheet(fn, ni, nj, { uv = [0, 0, 1, 1], kind = 0, toward, normal } = {}) {
      const P = [], base = g.p.length / 3;
      for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) P.push(fn(i / ni, j / nj));
      const q = (i, j) => P[clamp(j, 0, nj) * (ni + 1) + clamp(i, 0, ni)];
      let flip = null;
      for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) {
        const p = q(i, j); let n = normal ? normal(i / ni, j / nj, p) : unit(cross(sub(q(i + 1, j), q(i - 1, j)), sub(q(i, j + 1), q(i, j - 1))));
        if (flip === null || !toward) flip = flip ?? false;
        if (toward) { const w = sub(toward, p); flip = n[0] * w[0] + n[1] * w[1] + n[2] * w[2] < 0; }
        if (flip) n = n.map((v) => -v);
        put(p, n, [mix(uv[0], uv[2], i / ni), mix(uv[1], uv[3], j / nj)], kind);
      }
      const w = ni + 1;
      for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const a = base + j * w + i; g.i.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    }
    const flat = (a, b, c, d, o = {}) => { const cell = o.cell || 0.09, wide = Math.max(Math.hypot(...sub(b, a)), Math.hypot(...sub(c, d))), tall = Math.max(Math.hypot(...sub(d, a)), Math.hypot(...sub(c, b)));
      sheet((i, j) => lerp3(lerp3(a, b, i), lerp3(d, c, i), j), Math.max(1, Math.min(24, Math.ceil(wide / cell))), Math.max(1, Math.min(24, Math.ceil(tall / cell))), o); };
    /** a rounded block: center, half sizes, corner radius, and three axes to turn it */
    function block(c, h, r = 0.01, ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], n = 3) {
      r = Math.min(r, ...h);
      for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
        const a = (axis + 1) % 3, b = (axis + 2) % 3, base = g.p.length / 3;
        // points crowd into the rounded edges, so a few of them are enough
        const line = (half) => { const inner = half - r, out = []; for (let k = 0; k <= n; k++) out.push(-half + r * (k / n)); if (inner > 0.05) out.push(0); for (let k = n; k >= 0; k--) out.push(half - r * (k / n)); return out; };
        const la = line(h[a]), lb = line(h[b]);
        for (const y of lb) for (const x of la) {
          const p = []; p[axis] = s * h[axis]; p[a] = x; p[b] = y;
          const core = p.map((v, i) => clamp(v, -(h[i] - r), h[i] - r)), nn = unit(sub(p, core).map((v, i) => (r ? v : i === axis ? s : 0))), q = core.map((v, i) => v + nn[i] * r);
          const turn = (v) => [0, 1, 2].map((i) => ax[0][i] * v[0] + ax[1][i] * v[1] + ax[2][i] * v[2]);
          put(turn(q).map((v, i) => v + c[i]), turn(nn));
        }
        const w = la.length; for (let j = 0; j < lb.length - 1; j++) for (let i = 0; i < w - 1; i++) { const k = base + j * w + i; g.i.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
      }
    }
    /** a round bar through points */
    function tube(points, radius, sides = 8) {
      const base = g.p.length / 3, R = Array.isArray(radius) ? radius : points.map(() => radius);
      points.forEach((p, i) => {
        const d = unit(sub(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)])), t = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], a = unit(cross(d, t)), b = cross(d, a);
        for (let k = 0; k <= sides; k++) { const w = k / sides * TAU, n = [0, 1, 2].map((j) => a[j] * Math.cos(w) + b[j] * Math.sin(w)); put(p.map((v, j) => v + n[j] * R[i]), n); }
      });
      for (let i = 0; i < points.length - 1; i++) for (let k = 0; k < sides; k++) { const a = base + i * (sides + 1) + k; g.i.push(a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1); }
      for (const [i, s] of [[0, -1], [points.length - 1, 1]]) {   // caps
        const d = unit(sub(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)])).map((v) => v * s), c = put(points[i], d), ring = base + i * (sides + 1);
        for (let k = 0; k < sides; k++) { const q = put(g.p.slice((ring + k) * 3, (ring + k) * 3 + 3), d), z = put(g.p.slice((ring + k + 1) * 3, (ring + k + 1) * 3 + 3), d); g.i.push(c, q, z); }
      }
    }

    /* ---------- artwork */
    const art = AUS.cockpit.art(S, L, lite), screens = AUS.cockpit.screens(L, lite);

    /* ---------- the shell and its windows */
    const inner = 0.058, lining = new THREE.Color(S.trim).lerp(new THREE.Color('#d9d6cd'), 0.45).getStyle();
    color(lining, 1, 0.12, 0.22);
    for (const s of [-1, 1]) {
      sheet((i, j) => at(mix(F0, F1, i), j * PHI, s, inner), lite ? 40 : 64, lite ? 30 : 48, { kind: 3, toward: [-0.1, 0, 0] });
      // the depth of each window frame, from the glass back to the lining
      color('#3c3e41', 1, 0.35, 0);
      for (const pane of L.panes) {
        const loop = [...pane, pane[0]];
        const mid = pane.reduce((m, p) => [m[0] + p[0] / pane.length, m[1] + p[1] / pane.length], [0, 0]), aim = at(mid[0], mid[1], s, 0.03);
        for (let k = 0; k < loop.length - 1; k++) {
          const [a, b] = [loop[k], loop[k + 1]]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4) continue;
          const n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.07));
          sheet((i, j) => at(mix(a[0], b[0], i), mix(a[1], b[1], i), s, j * (inner + 0.004)), n, 1, { toward: aim });
        }
      }
      color(lining, 1, 0.12, 0.22);
    }
    for (const s of [-1, 1]) sheet((i, j) => { const p = at(mix(F0, F1, i), PHI, s, inner); return [p[0], mix(p[1], Math.min(p[1], L.floor - 0.01), j), p[2]]; }, 24, 1, { toward: [0, 0, 0] });   // the lining carries on down to the floor
    // the bulkhead behind the pilots, with its door
    {
      const q = section(F1 + 0.02), back = (phi, k, s) => [F1 + 0.02, mix(L.floor, q.c + (q.h - inner) * Math.cos(phi), k), s * (q.w - inner) * Math.sin(phi) * mix(0.96, 1, k)];
      color(S.panel, 1.05);
      for (const s of [-1, 1]) sheet((i, j) => { const r = i * (q.w - inner), u = q.c + (q.h - inner) * Math.sqrt(Math.max(0, 1 - (r / (q.w - inner)) ** 2)); return [F1 + 0.02, mix(L.floor, Math.max(L.floor + 0.01, u), j), s * r]; }, 14, 14, { toward: [0, 0, 0] });
      color('#ffffff');
      for (const s of [-1, 1]) flat([F1 + 0.03, 0.2, s * 0.4], [F1 + 0.03, 0.2, s * 0.86], [F1 + 0.03, -0.75, s * 0.86], [F1 + 0.03, -0.75, s * 0.4], { uv: art.breakers, kind: 1, toward: [0, 0, 0] });
      color(S.trim, 1, 0.3, 0.15); block([F1 + 0.04, L.floor + 0.92, 0], [0.018, 0.92, 0.31], 0.015); color(S.dark); block([F1 + 0.06, L.floor + 0.34, 0], [0.004, 0.16, 0.2], 0.004, undefined, 1); block([F1 + 0.06, 0.16, 0], [0.004, 0.02, 0.02], 0.01);   // its vent and spyhole
      color('#9a9c9e', 1, 0.9, 0); block([F1 + 0.075, L.floor + 0.95, 0.24], [0.02, 0.012, 0.05], 0.008);
    }
    color('#44464a', 1, 0, 1); flat([F0, L.floor, -1.9], [F0, L.floor, 1.9], [F1, L.floor, 1.9], [F1, L.floor, -1.9], { toward: [0, 0, 0], cell: 0.16 });

    /* ---------- glareshield: a deck from the lip forward to the foot of the glass */
    const wideAt = (f, u, inset = inner) => { const q = section(f), k = (u - q.c) / (q.h - inset); return Math.abs(k) < 1 ? (q.w - inset) * Math.sqrt(1 - k * k) : 0; };
    const lip = L.lip, lipF = L.lipF, front = F0 - 0.1, foot = L.sill - 0.025;
    const paneFoot = (f) => { let u = Infinity; for (const p of L.panes) for (const [pf, phi] of p) if (Math.abs(pf - f) < 0.09) { const q = section(pf); u = Math.min(u, q.c + q.h * Math.cos(phi)); } return Number.isFinite(u) ? u : foot + 0.02; };
    const lipW = Math.min(wideAt(lipF, lip) - 0.02, 1.2);
    const deckU = (f, side) => mix(mix(lip, foot, smooth(0, 1, (f - lipF) / (front - lipF))), Math.min(lip, paneFoot(f) - 0.03), smooth(0.62, 1, side));
    const edge = (k) => { const r = k * lipW, a = Math.abs(r); return [lipF - 0.035 * smooth(lipW, 0.25, Math.abs(a - rE)) + 0.02 * smooth(0.3, 0, a), lip + 0.002, r]; };
    color('#26282b', 1, 0.16, 0.9);
    sheet((i, j) => {
      const side = i * 2 - 1, f = mix(edge(side)[0], front, j), u = deckU(f, Math.abs(side));
      return [f, u, side * Math.max(0.05, wideAt(f, u, 0.0) + 0.01)];
    }, 30, 16, { toward: [0, 1, 0], normal: undefined });
    // its padded edge, bowed around each pilot, and the dark underside
    color('#1f2023', 1, 0.24, 1); tube(Array.from({ length: 33 }, (_, i) => edge(i / 16 - 1)), 0.0155, 12);
    const faceH = 0.082;
    sheet((i, j) => { const e = edge(i * 2 - 1); return [e[0] + 0.012 + j * 0.02, e[1] - j * faceH, e[2]]; }, 32, 2, { toward: [-1, 0, 0] });   // and the face under it
    blocks.push([lipF, front + 0.3, lip - faceH - 0.02, lip - 0.02, -lipW, lipW]);

    // the mode control panel in its middle, and one small panel for each pilot
    const small3 = [];   // knobs and switches to stand on the artwork: [point, normal, up, kind, color]
    function panel(center, axisR, axisU, w, h, uv, controls, back = '#2b2d30', deep = 0.03) {
      const n = unit(cross(axisR, axisU)), toward = [0, 0, 0], sign = n[0] * (toward[0] - center[0]) + n[1] * (toward[1] - center[1]) + n[2] * (toward[2] - center[2]) < 0 ? -1 : 1, N3 = n.map((v) => v * sign);
      const pt = (x, y, z = 0) => center.map((c, i) => c + axisR[i] * x + axisU[i] * y + N3[i] * z);
      if (deep) { color(back); block(center.map((c, i) => c - N3[i] * deep / 2), [w / 2 + 0.006, h / 2 + 0.006, deep / 2], 0.004, [axisR, axisU, N3], 1); }
      color('#ffffff'); flat(pt(-w / 2, h / 2, 0.0015), pt(w / 2, h / 2, 0.0015), pt(w / 2, -h / 2, 0.0015), pt(-w / 2, -h / 2, 0.0015), { uv, kind: 1, toward: pt(0, 0, 1), cell: 0.07 });
      for (const [kind, x, y, c] of controls || []) small3.push([pt((x - 0.5) * w, (0.5 - y) * h, 0.0015), N3, axisU, axisR, kind, c]);
      return pt;
    }
    const slantU = unit([0.24, 1, 0]);
    {
      const m = art.mcp, f = lipF - 0.044, u = lip - 0.05, pt = panel([f, u, 0], [0, 0, 1], slantU, 0.7, 0.074, m.uv, m.controls, undefined, 0.08);
      color('#ffffff'); flat(pt(-0.35, 0.03, 0.003), pt(0.35, 0.03, 0.003), pt(0.35, 0.004, 0.003), pt(-0.35, 0.004, 0.003), { uv: screens.uv.mcp, kind: 2, toward: pt(0, 0, 1), cell: 0.5 });
      if (lipW > 0.62) for (const s of [-1, 1]) panel([f, u, s * 0.445], [0, 0, 1], slantU, 0.16, 0.07, art.efis.uv, art.efis.controls, undefined, 0.08);
    }

    /* ---------- the main panel and its screens */
    const pTop = [lipF + 0.1, lip - faceH - 0.01, 0], pLow = [lipF + 0.015, lip - faceH - 0.4, 0], pU = unit(sub(pTop, pLow)), pN = [-pU[1], pU[0], 0];
    const onPanel = (r, d, z = 0) => [pTop[0] - pU[0] * d + pN[0] * z, pTop[1] - pU[1] * d + pN[1] * z, r];
    const panelW = Math.min(1.12, Math.max(0.62, wideAt(pTop[0], pTop[1] - 0.1) - 0.02));
    color(S.panel); flat(onPanel(-panelW, 0), onPanel(panelW, 0), onPanel(panelW, 0.445), onPanel(-panelW, 0.445), { toward: [0, 0, 0], cell: 0.06 });
    blocks.push([lipF + 0.12, front, L.floor, lip - faceH, -panelW, panelW]);
    const squeeze = Math.min(1, (panelW - 0.02) / Math.max(...S.screens.map(([, r, w]) => Math.abs(r) + w / 2)));   // narrower bodies bring the screens in
    const cy = 0.187;
    const runs = [];   // screens that touch share a bezel
    for (const [slot, r0, w0, h] of S.screens.map((s) => s.slice()).sort((a, b) => a[1] - b[1])) {
      const r = r0 * squeeze, w = w0 * squeeze, last = runs.at(-1);
      if (last && Math.abs(last.r1 - (r - w / 2)) < 0.004 && last.h === h) { last.r1 = r + w / 2; last.parts.push([slot, r, w]); }
      else runs.push({ r0: r - w / 2, r1: r + w / 2, h, parts: [[slot, r, w]] });
    }
    {   // seams and fasteners, so the panel reads as made of parts
      color(S.dark, 0.6, 0.1, 0); for (const x of [-0.93, -0.305, 0.305, 0.93]) if (Math.abs(x) < panelW - 0.03) flat(onPanel(x * squeeze - 0.0012, 0.03, 0.0012), onPanel(x * squeeze + 0.0012, 0.03, 0.0012), onPanel(x * squeeze + 0.0012, 0.445, 0.0012), onPanel(x * squeeze - 0.0012, 0.445, 0.0012), { toward: [0, 0, 0], cell: 0.2 });
      color('#8b8e91', 0.8, 0.85, 0); for (const x of [-0.95, -0.32, -0.29, 0.29, 0.32, 0.95]) for (const d of [0.3, 0.43]) if (Math.abs(x) < panelW - 0.03) tube([onPanel(x * squeeze, d, 0), onPanel(x * squeeze, d, 0.0022)], 0.0034, 8);
    }
    for (const { r0, r1, h, parts } of runs) {
      const d = h < 0.1 ? cy - 0.03 : cy, c = onPanel((r0 + r1) / 2, d, 0.004);
      color('#1b1d20', 1, 0.4, 0.2); block(c, [(r1 - r0) / 2 + 0.013, h / 2 + 0.013, 0.009], 0.007, [[0, 0, 1], pU, pN], 2);
      color('#ffffff');
      color('#ffffff');
      for (const [slot, r, w] of parts) flat(onPanel(r - w / 2, d - h / 2, 0.0142), onPanel(r + w / 2, d - h / 2, 0.0142), onPanel(r + w / 2, d + h / 2, 0.0142), onPanel(r - w / 2, d + h / 2, 0.0142), { uv: screens.uv[slot], kind: 2, toward: [0, 0, 0], cell: 0.5 });
    }
    {   // the strip of small instruments and switches under the screens, and the gear lever
      const m = art.strip, w = Math.min(0.42, panelW - 0.12);
      for (const s of [-1, 1]) panel(onPanel(s * Math.min(rE + 0.02, panelW - w / 2 - 0.02), 0.35, 0.004), [0, 0, 1], pU, w, 0.09, m.uv, m.controls, S.dark, 0.006);
      if (!S.fixed) {   // no lever where the wheels never fold
      const gr = Math.min(0.235, panelW * 0.3), a = onPanel(gr, 0.29, 0.008), b = onPanel(gr, 0.335, 0.07);   // the gear lever, with a wheel for a handle
      color('#ffffff'); flat(onPanel(gr - 0.034, 0.215, 0.0025), onPanel(gr + 0.034, 0.215, 0.0025), onPanel(gr + 0.034, 0.385, 0.0025), onPanel(gr - 0.034, 0.385, 0.0025), { uv: art.gear.uv, kind: 1, toward: [0, 0, 0], cell: 0.06 });
      color('#a9acaf', 1, 0.85, 0); tube([a, b], 0.0055, 10); color('#d9d6cd', 0.8, 0.45, 0); tube([[b[0], b[1], gr - 0.011], [b[0], b[1], gr + 0.011]], 0.021, 20); color('#2b2d30', 1, 0.3, 0); tube([[b[0], b[1], gr - 0.0118], [b[0], b[1], gr + 0.0118]], 0.012, 16);
      }
    }

    /* ---------- the pedestal: screens and keyboards in front, levers, then radios */
    const pedW = Math.min(0.235, rE - 0.2), low = onPanel(0, 0.42), brow = [lipF - 0.14, low[1] - 0.1, 0], tail = [-0.42, brow[1] + 0.02, 0];
    color(S.panel, 0.96, 0.28, 0.14);
    flat([low[0], low[1], -pedW], [low[0], low[1], pedW], [brow[0], brow[1], pedW], [brow[0], brow[1], -pedW], { toward: [0, 0.4, 0] });
    flat([brow[0], brow[1], -pedW], [brow[0], brow[1], pedW], [tail[0], tail[1], pedW], [tail[0], tail[1], -pedW], { toward: [0, 0.4, 0] });
    for (const s of [-1, 1]) sheet((i, j) => { const p = i < 0.25 ? lerp3(low, brow, i * 4) : lerp3(brow, tail, (i - 0.25) / 0.75); return [p[0], mix(p[1], L.floor, j), s * pedW]; }, 12, 5, { toward: [0, -0.4, s * 2] });
    flat([tail[0], tail[1], -pedW], [tail[0], tail[1], pedW], [tail[0], L.floor, pedW], [tail[0], L.floor, -pedW], { toward: [-3, 0, 0] });
    blocks.push([tail[0], low[0], L.floor, tail[1] - 0.02, -pedW, pedW]);
    {
      const dir = unit(sub(low, brow)), len = Math.hypot(...sub(low, brow)), mid = lerp3(brow, low, 0.5), cw = Math.min(0.15, pedW * 0.62), ch = Math.min(0.2, len * 0.96);
      for (const s of [-1, 1]) {
        const pt = panel([mid[0], mid[1], s * (pedW - cw / 2 - 0.012)], [0, 0, 1], dir, cw, ch, art.cdu.uv, art.cdu.controls, S.dark, 0.012);
        color('#ffffff'); flat(pt(-cw * 0.37, ch * 0.44, 0.004), pt(cw * 0.37, ch * 0.44, 0.004), pt(cw * 0.37, ch * 0.06, 0.004), pt(-cw * 0.37, ch * 0.06, 0.004), { uv: screens.uv.fms, kind: 2, toward: pt(0, 0, 1), cell: 0.5 });
      }
      const w = pedW * 2 - 0.03, h = 0.36, c = lerp3(brow, tail, 0.76);
      panel([c[0], c[1] + 0.002, 0], [0, 0, 1], unit(sub(brow, tail)), w, h, art.radios.uv, art.radios.controls, S.dark, 0.006);
      if (S.lower) { const k = onPanel(0, 0.353, 0.004), lw = 0.18; color('#1b1d20', 1, 0.4, 0.2); block(k, [lw / 2 + 0.012, 0.062, 0.008], 0.006, [[0, 0, 1], pU, pN], 2); color('#ffffff'); flat(onPanel(-lw / 2, 0.302, 0.0132), onPanel(lw / 2, 0.302, 0.0132), onPanel(lw / 2, 0.404, 0.0132), onPanel(-lw / 2, 0.404, 0.0132), { uv: screens.uv.sysTop, kind: 2, toward: [0, 0, 0], cell: 0.5 }); }
    }
    // the thrust levers stay a mesh of their own, because they move with the engines
    const quadF = mix(brow[0], tail[0], 0.26), quadU = brow[1] + 0.004, hub = quadU - 0.07, quadW = Math.min(0.27, pedW * 2 - (S.wheels ? 0.1 : 0.04)), levers = [];
    for (let k = 0; k < L.engines; k++) levers.push((k - (L.engines - 1) / 2) * 0.06);
    {
      const arc = (a, rad, r) => [quadF + Math.sin(a) * rad, hub + Math.cos(a) * rad, r], RAD = 0.128, A = 0.99, q = art.quad.uv, side = quadW / 2 * 0.76;
      color('#ffffff', 1, 0.35, 0.3); sheet((i, j) => arc(mix(A, -A, j), RAD, (i - 0.5) * quadW), 4, 22, { uv: q, kind: 1, toward: [quadF, hub + 2, 0] });
      color(S.dark, 0.8); for (const s of [-1, 1]) sheet((i, j) => { const p = arc(mix(A, -A, i), RAD, s * quadW / 2); return [p[0], mix(p[1], quadU - 0.012, j), p[2]]; }, 22, 1, { toward: [quadF, quadU, s * 3] });
      // speedbrake on the left, flaps on the right, each in its own slot
      const handle = (a, r, hex, wide) => { color('#a4a7aa', 1, 0.88, 0); tube([arc(a, RAD - 0.01, r), arc(a, RAD + 0.05, r)], 0.0042, 10); color(hex, 1, 0.4, 0.2); const c = arc(a, RAD + 0.056, r); block(c, [0.0125, 0.0085, wide], 0.008, [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]], 4); };
      handle(0.62, -side, S.yoke ? '#b7b4aa' : '#3b4046', 0.019); handle(0.62, side, S.yoke ? '#b7b4aa' : '#3b4046', 0.021);
      // engine start levers, or the switches that do their job
      for (const r of levers) { const f = quadF - 0.155, u = quadU + 0.004; color('#26282b', 1, 0.3, 0.2); block([f, u, r], [0.026, 0.005, 0.017], 0.004); color('#a4a7aa', 1, 0.88, 0); tube([[f, u, r], [f + 0.006, u + 0.03, r]], 0.0036, 8); color(S.yoke ? '#8d2f25' : '#c5c7c9', 1, 0.45, 0); block([f + 0.007, u + 0.035, r], [0.008, 0.008, 0.011], 0.005); }
      if (S.wheels) for (const s of [-1, 1]) {   // the big trim wheels either side
        const r = s * (quadW / 2 + 0.017), rim = (a, rad) => [quadF + Math.sin(a) * rad, quadU - 0.026 + Math.cos(a) * rad];
        color('#141517', 1, 0.5, 0.15); tube([[quadF, quadU - 0.026, r - 0.0105], [quadF, quadU - 0.026, r - 0.008], [quadF, quadU - 0.026, r + 0.008], [quadF, quadU - 0.026, r + 0.0105]], [0.108, 0.112, 0.112, 0.108], 44);
        color('#e6e4dc', 0.85, 0.3, 0); const a = rim(0.35, 0.1125), b = rim(0.55, 0.1125); flat([a[0], a[1], r - 0.0085], [a[0], a[1], r + 0.0085], [b[0], b[1], r + 0.0085], [b[0], b[1], r - 0.0085], { toward: [quadF + 1, quadU + 2, r] });
      }
    }

    /* ---------- overhead */
    {
      const f0 = Math.min(0.42, L.eye - 0), top = L.panes[0].reduce((m, p) => Math.min(m, p[0]), Infinity);   // the windshield's aft edge
      const a = Math.min(f0, top - 0.09), w = Math.min(0.62, rE * 1.16), len = Math.min(0.92, a - F1 - 0.28);
      const ceil = (f) => { const q = section(f), k = w / 2 / (q.w - inner); return q.c + (q.h - inner) * Math.sqrt(1 - k * k) - 0.018; };
      color(S.dark); const m = art.overhead, n = 5;
      sheet((i, j) => { const f = a - j * len; return [f + 0.0, ceil(f) + 0.006, (i - 0.5) * (w + 0.03)]; }, 10, 10, { toward: [0, -2, 0] });
      for (const s of [-1, 1]) sheet((i, j) => { const f = a - i * len; return [f, ceil(f) + j * 0.12 + 0.004, s * (w / 2 + 0.015)]; }, 10, 1, { toward: [0, -0.2, s * 3] });
      flat([a, ceil(a) + 0.004, -w / 2 - 0.015], [a, ceil(a) + 0.004, w / 2 + 0.015], [a, ceil(a) + 0.13, w / 2 + 0.015], [a, ceil(a) + 0.13, -w / 2 - 0.015], { toward: [3, 0, 0] });
      color('#ffffff');
      for (let k = 0; k < n; k++) {
        const p = (i, j) => { const f = a - (k + j) / n * len; return [f, ceil(f), (i - 0.5) * w]; };
        sheet(p, 8, 3, { uv: [m.uv[0], mix(m.uv[3], m.uv[1], k / n), m.uv[2], mix(m.uv[3], m.uv[1], (k + 1) / n)], kind: 1, toward: [0, -2, 0] });
      }
      for (const [kind, x, y, c] of m.controls) {
        const f = a - (1 - y) * len, d = unit(sub([f - 0.01, ceil(f - 0.01), 0], [f + 0.01, ceil(f + 0.01), 0])), up = d, nn = unit([up[1], -up[0], 0]);   // read with your head tipped back, so the top of the panel is its aft end
        small3.push([[f, ceil(f) - 0.0005, (x - 0.5) * w], nn[1] > 0 ? nn.map((v) => -v) : nn, up, [0, 0, 1], kind, c]);
      }
    }

    /* ---------- the small things: knobs, toggles, buttons, guards */
    for (const [p, n, up, right, kind, c] of small3) {
      lit = shade(p.map((v, i) => v + n[i] * 0.02), n); const q = (z, x = 0, y = 0) => p.map((v, i) => v + n[i] * z + right[i] * x + up[i] * y);
      if (kind === 'knob') { color('#17181a', 1, 0.4, 0); tube([q(0), q(0.004)], 0.0125, 16); color(c || '#3b3e42', 1, 0.42, 0); tube([q(0.004), q(0.015), q(0.0172)], [0.0098, 0.009, 0.0074], 16); color('#eef0f0'); block(q(0.0176, 0, 0.005), [0.0009, 0.0036, 0.0006], 0, [right, up, n], 1); }
      else if (kind === 'toggle') { color('#8f9294', 1, 0.88, 0); tube([q(0), q(0.0035)], 0.006, 6); color(c || '#c2c5c7', 1, 0.9, 0); tube([q(0.003), q(0.0145, 0, -0.007), q(0.0172, 0, -0.0083)], [0.0021, 0.0036, 0.0024], 10); }
      else if (kind === 'guard') { color(c || '#b3261e'); block(q(0.009), [0.0085, 0.0145, 0.0085], 0.003, [right, up, n], 1); }
      else { color(c || '#45484c'); block(q(0.003), [0.0078, 0.0068, 0.0035], 0.0015, [right, up, n], 1); }
    }
    lit = null;

    /* ---------- seats */
    const seat = (s) => {
      const r = s * rE, lean = [[Math.cos(0.16), Math.sin(0.16), 0], [-Math.sin(0.16), Math.cos(0.16), 0], [0, 0, 1]];
      color(S.seat, 1, 0.12, 1); block([-0.06, -0.72, r], [0.25, 0.06, 0.225], 0.05, undefined, 4); block([-0.33, -0.36, r], [0.055, 0.32, 0.215], 0.05, lean, 4);
      block([-0.37, 0.02, r], [0.04, 0.085, 0.13], 0.04, lean, 4);
      color('#8b8e91', 1, 0.88, 0); for (const k of [-1, 1]) tube([[-0.375, -0.1, r + k * 0.05], [-0.37, 0.0, r + k * 0.05]], 0.006, 8);
      color('#2b2d31', 1, 0.3, 0.4); block([-0.08, -0.86, r], [0.2, 0.1, 0.17], 0.02); block([-0.08, (L.floor - 0.94) / 2, r], [0.13, Math.max(0.02, (-0.94 - L.floor) / 2), 0.11], 0.01);
      block([-0.4, -0.34, r], [0.02, 0.3, 0.2], 0.015, lean);
      for (const k of [-1, 1]) { block([-0.12, -0.5, r + k * 0.265], [0.17, 0.022, 0.028], 0.018, undefined, 3); }
      color('#24262a', 1, 0.1, 0.9); for (const k of [-1, 1]) flat([-0.272, 0.0 - 0.06, r + k * 0.06 - 0.022], [-0.272, -0.06, r + k * 0.06 + 0.022], [-0.262, -0.6, r + k * 0.09 + 0.022], [-0.262, -0.6, r + k * 0.09 - 0.022], { toward: [2, 0, r] });
      blocks.push([-0.42, -0.28, -0.68, 0.1, r - 0.21, r + 0.21], [-0.3, 0.18, -0.8, -0.66, r - 0.21, r + 0.21]);
    };
    seat(-1); seat(1);

    /* ---------- the ledges under the side windows */
    const ledge = Math.min(-0.2, paneFoot(-0.1) - 0.05);
    for (const s of [-1, 1]) {
      const wall = (f) => wideAt(f, ledge), inside = (f) => Math.max(rE + 0.27, wall(f) - 0.2);
      if (wall(0) < rE + 0.3) continue;
      color(S.panel, 0.8); sheet((i, j) => { const f = mix(lipF + 0.05, -0.8, i); return [f, ledge, s * mix(Math.min(wall(f), inside(f)), wall(f), j)]; }, 16, 3, { toward: [0, 2, 0] });
      color(S.panel); sheet((i, j) => { const f = mix(lipF + 0.05, -0.8, i); return [f, mix(ledge, L.floor, j), s * Math.min(wall(f), inside(f))]; }, 16, 8, { toward: [0, ledge, 0] });
      {   // a tablet on its mount, showing the flight, and a headset hung up behind it
        const c = [0.3, ledge + 0.05, s * (inside(0.3) + 0.055)], n = unit([-0.62, 0.7, -s * 0.36]), across = unit(cross([0, 1, 0], n)).map((v) => v * (cross([0, 1, 0], n)[2] < 0 ? -1 : 1)), up = unit(cross(n, across)).map((v, i, a) => v * (a[1] < 0 ? -1 : 1)), pt = (x, y, z) => c.map((v, i) => v + across[i] * x + up[i] * y + n[i] * z);
        color('#141518', 1, 0.45, 0); block(c, [0.062, 0.088, 0.0045], 0.006, [across, up, n], 3); color(S.dark, 1, 0.4, 0.2); tube([[c[0] + 0.03, ledge, c[2]], pt(0, -0.01, -0.004)], 0.008, 8);
        color('#ffffff'); flat(pt(-0.054, 0.08, 0.0052), pt(0.054, 0.08, 0.0052), pt(0.054, -0.08, 0.0052), pt(-0.054, -0.08, 0.0052), { uv: screens.uv.aux, kind: 2, toward: pt(0, 0, 1), cell: 0.5 });
        const h = [-0.24, ledge + 0.034, s * (inside(-0.24) + 0.07)]; color('#1d1f22', 1, 0.2, 0.9);
        for (const k of [-1, 1]) block([h[0] + k * 0.055, h[1], h[2]], [0.02, 0.034, 0.032], 0.018, undefined, 4);
        color('#3a3d42', 1, 0.5, 0); tube(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return [h[0] + Math.cos(a) * 0.072, h[1] + 0.012 + Math.sin(a) * 0.075, h[2] - s * 0.012 * Math.sin(a)]; }), 0.0062, 8); tube([[h[0] + 0.07, h[1] - 0.01, h[2]], [h[0] + 0.12, h[1] - 0.018, h[2] - s * 0.05]], 0.0025, 6); block([h[0] + 0.122, h[1] - 0.018, h[2] - s * 0.052], [0.008, 0.005, 0.005], 0.004);
      }
      blocks.push(s < 0 ? [-0.8, lipF, L.floor, ledge, -wall(0), -inside(0)] : [-0.8, lipF, L.floor, ledge, inside(0), wall(0)]);
      if (!S.yoke) {   // the sidestick, with its armrest
        const f = 0.2, u = Math.min(ledge, -0.44), r = s * (rE + 0.31);
        color('#202226', 1, 0.3, 0.6); block([f - 0.02, u - 0.02, r], [0.11, 0.03, 0.06], 0.02, undefined, 3); tube([[f, u, r], [f + 0.008, u + 0.05, r]], [0.03, 0.018], 12);
        color('#26282c', 1, 0.4, 0.4); tube([[f + 0.008, u + 0.04, r], [f + 0.014, u + 0.085, r], [f + 0.03, u + 0.135, r], [f + 0.045, u + 0.16, r]], [0.016, 0.0185, 0.0195, 0.014], 12); color('#c0392b'); block([f + 0.028, u + 0.162, r - s * 0.012], [0.006, 0.006, 0.006], 0.005);
      }
    }
    if (S.yoke) for (const s of [-1, 1]) {   // the control wheels
      const r = s * rE, f = 0.4, u = Math.max(-0.6, lip - 0.36), prop = S === STYLE.prop;
      color('#2b2d31', 1, 0.45, 0.12); if (prop) tube([[0.68, u + 0.02, r], [f, u, r]], 0.014, 10); else tube([[0.5, L.floor, r], [0.47, u - 0.3, r], [f + 0.02, u, r]], [0.045, 0.036, 0.03], 12);
      color('#222428', 1, 0.4, 0.15); block([f - 0.012, u, r], [0.022, 0.04, 0.058], 0.018, undefined, 5);
      for (const k of [-1, 1]) {
        color('#25272b', 1, 0.42, 0.18); tube([[f - 0.012, u - 0.012, r + k * 0.05], [f - 0.02, u - 0.03, r + k * 0.11], [f - 0.03, u - 0.012, r + k * 0.158], [f - 0.034, u + 0.035, r + k * 0.172], [f - 0.03, u + 0.085, r + k * 0.166], [f - 0.022, u + 0.118, r + k * 0.148]], [0.014, 0.0145, 0.016, 0.0168, 0.0165, 0.012], 16);
        color('#8f3a2d'); block([f - 0.05, u + 0.1, r + k * 0.16], [0.005, 0.007, 0.006], 0.004);
      }
      color('#ffffff', 1, 0.4, 0); flat([f - 0.0345, u + 0.026, r - 0.041], [f - 0.0345, u + 0.026, r + 0.041], [f - 0.0345, u - 0.026, r + 0.041], [f - 0.0345, u - 0.026, r - 0.041], { uv: art.card.uv, kind: 1, toward: [0, 0, r] });
    }
    /* ---------- overhead and around the windows: compass, handles, visors, vents, seams */
    {
      const top = L.panes[0].reduce((m, p) => Math.min(m, p[0]), Infinity), c = at(top + 0.09, 0, 1, inner + 0.046), roof = at(top + 0.06, 0, 1, inner);
      color('#2c2e32', 1, 0.4, 0.2); tube([roof, c], 0.006, 8); block(c, [0.021, 0.021, 0.03], 0.009, undefined, 4);
      color('#ffffff', 1, 0.5, 0); flat([c[0] - 0.0216, c[1] + 0.013, -0.022], [c[0] - 0.0216, c[1] + 0.013, 0.022], [c[0] - 0.0216, c[1] - 0.013, 0.022], [c[0] - 0.0216, c[1] - 0.013, -0.022], { uv: art.compass.uv, kind: 1, toward: [0, 0, 0] });
      const shut = (f, phi, m = 0.03) => ![[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].some(([a, b]) => open(f + a, Math.abs(phi + b)) > 0.1);
      for (const s of [-1, 1]) {
        const f = top - 0.035, rail = (phi, up) => at(f, phi, s, inner + up);
        color('#33353a', 1, 0.35, 0.6); tube([rail(0.52, 0), rail(0.545, 0.028), rail(0.58, 0.036), rail(0.72, 0.036), rail(0.755, 0.028), rail(0.78, 0)], [0.0075, 0.007, 0.0068, 0.0068, 0.007, 0.0075], 12);
        {   // a sun visor folded up against the ceiling
          const v = spot(top - 0.075, 0.36, s, inner + 0.012); if (shut(top - 0.075, 0.36, 0.05)) { color('#33423d', 1, 0.6, 0); block(v.p, [0.045, 0.1, 0.0022], 0.002, [v.along, v.round, v.n], 2); color('#8b8e91', 1, 0.88, 0); tube([v.p.map((x, i) => x + v.along[i] * 0.047 - v.round[i] * 0.11), v.p.map((x, i) => x + v.along[i] * 0.047 + v.round[i] * 0.11)], 0.0035, 8); }
        }
        for (const [df, phi, kind] of [[-0.21, 0.56, 'vent'], [-0.21, 0.66, 'lamp'], [-0.62, 0.6, 'speaker']]) {
          const v = spot(top + df, phi, s, inner), q = (z) => v.p.map((x, i) => x + v.n[i] * z); if (!shut(top + df, phi, 0.045)) continue;
          color('#2a2c30', 1, 0.4, 0.2); tube([q(-0.004), q(0.008), q(0.011)], kind === 'speaker' ? [0.06, 0.06, 0.056] : [0.025, 0.025, 0.021], 24);
          if (kind === 'vent') { color('#101113', 1, 0.3, 0); tube([q(0.009), q(0.0115)], 0.016, 16); color('#3d4045', 1, 0.4, 0); tube([q(0.008), q(0.019)], [0.0085, 0.0065], 14); }
          else if (kind === 'lamp') { color('#e9dcc0', 1.1, 0.7, 0); tube([q(0.009), q(0.0118)], 0.015, 16); }
          else { color('#08090a', 1, 0.1, 0); for (let i = 0; i < 19; i++) { const k = Math.sqrt(i / 19) * 0.045, a = i * 2.4, o = v.p.map((x, m) => x + v.along[m] * k * Math.cos(a) + v.round[m] * k * Math.sin(a)); tube([o.map((x, m) => x + v.n[m] * 0.01), o.map((x, m) => x + v.n[m] * 0.0115)], 0.0036, 6); } }
        }
        // the joints between the lining's panels
        color(lining, 0.34, 0.05, 0);
        const seam = (point, n, ok) => { let run = []; for (let i = 0; i <= n + 1; i++) { const p = i <= n && ok(i / n) ? point(i / n) : null; if (p) run.push(p); else { if (run.length > 1) tube(run, 0.0019, 5); run = []; } } };
        for (const f of [top - 0.14, top - 0.5, F1 + 0.12]) seam((k) => at(f, k * PHI, s, inner - 0.0008), 44, (k) => shut(f, k * PHI, 0.045));
        seam((k) => at(mix(F0 - 0.1, F1, k), 0.84, s, inner - 0.0008), 40, (k) => shut(mix(F0 - 0.1, F1, k), 0.84, 0.045));
      }
      for (const s of [-1, 1]) {   // wipers, parked along the foot of the windshield
        const foot = (phi) => { for (let f = F0; f > top; f -= 0.01) if (open(f, phi) > 0.5) return f; return null; }, path = [];
        const a = foot(0.1), b = foot(0.58), m = a && b && mix((a + b) / 2, foot(0.34) || a, 0.4);   // one gentle curve through three points on its lower edge
        if (a && m && b) for (let k = 0; k <= 12; k++) { const t = k / 12, f = a * (1 - t) * (1 - 2 * t) + m * 4 * t * (1 - t) + b * t * (2 * t - 1); path.push(at(f - 0.026 - 0.03 * t, mix(0.1, 0.58, t), s, -0.012)); }
        if (path.length) { color('#0f1012', 1, 0.3, 0); tube(path, 0.0052, 6); }
      }
      for (const s of [-1, 1]) for (const k of [-1, 1]) {   // rudder pedals
        const p = [0.92, L.floor + 0.2, s * rE + k * 0.095], tip = [[0.45, 0.89, 0], [-0.89, 0.45, 0], [0, 0, 1]].map(unit); if (p[2] * s > wideAt(p[0], p[1]) - 0.05) continue;
        color('#5b5e62', 1, 0.6, 0.2); block(p, [0.075, 0.008, 0.045], 0.006, tip, 2); color('#2a2c30'); for (let i = -2; i < 3; i++) block(p.map((v, m) => v + tip[0][m] * i * 0.026 + tip[1][m] * 0.009), [0.004, 0.003, 0.04], 0.002, tip, 1); tube([p, [p[0] + 0.02, L.floor, p[2]]], 0.011, 8);
      }
    }

    /* ---------- one mesh, with its daylight */
    const count = g.p.length / 3, light = new Float32Array(count), seen = new Map();
    for (let i = 0; i < count; i++) {
      if (g.l[i] >= 0) { light[i] = g.l[i]; continue; }
      const p = [g.p[3 * i], g.p[3 * i + 1], g.p[3 * i + 2]], n = [g.n[3 * i], g.n[3 * i + 1], g.n[3 * i + 2]];
      const key = p.map((v) => Math.round(v * 50)).join() + '|' + n.map((v) => Math.round(v * 3)).join();
      let v = seen.get(key); if (v === undefined) seen.set(key, v = shade(p.map((c, k) => c + n[k] * 0.012), n));
      light[i] = v;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3)); geometry.setAttribute('art', new THREE.Float32BufferAttribute(g.t, 3)); geometry.setAttribute('sky', new THREE.BufferAttribute(light, 1)); geometry.setAttribute('skin', new THREE.Float32BufferAttribute(g.s, 2));
    {   // nearest first, so what is hidden behind a seat or a panel is never shaded
      const n = g.i.length / 3, far = new Float32Array(n), order = new Uint32Array(n), out = new Array(n * 3);
      for (let t = 0; t < n; t++) { order[t] = t; let d = Infinity; for (let k = 0; k < 3; k++) { const v = g.i[3 * t + k] * 3; d = Math.min(d, g.p[v] ** 2 + g.p[v + 1] ** 2 + g.p[v + 2] ** 2); } far[t] = d; }
      order.sort((a, b) => far[a] - far[b]); order.forEach((t, i) => { for (let k = 0; k < 3; k++) out[3 * i + k] = g.i[3 * t + k]; }); g.i = out;
    }
    geometry.setIndex(g.i);

    const texture = (canvas, srgb, o = {}) => { const t = new THREE.CanvasTexture(canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8; Object.assign(t, o); return t; };
    const table = new Float32Array(128 * 4); for (let i = 0; i < 128; i++) { const q = section(mix(F0, F1, i / 127)); table.set([q.c, q.h - 0.02, q.w - 0.02, 1], i * 4); }
    const sections = new THREE.DataTexture(table, 128, 1, THREE.RGBAFormat, THREE.FloatType); sections.needsUpdate = true;   // read between texels by hand, so no float filtering is needed
    const maps = { openings: texture(mask, false), art: texture(art.canvas, true), screen: texture(screens.canvas, true, { generateMipmaps: !lite, minFilter: lite ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter }) };
    const U = { uOpen: { value: maps.openings }, uArt: { value: maps.art }, uScreen: { value: maps.screen }, uSection: { value: sections }, uRange: { value: new THREE.Vector3(F0, F1, PHI) }, uLip: { value: new THREE.Vector4(lipF + 0.02, lip - 0.02, lipW, 0) },
      uDay: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uLamp: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uGrain: { value: grainMap(THREE) }, uEye: { value: new THREE.Vector3() }, uNight: { value: 0 }, uGlow: { value: 1 }, uSeat: { value: rE } };
    const vertexShader = `
      attribute vec3 art; attribute float sky; attribute vec2 skin;
      varying vec3 vP, vN, vC, vArt; varying float vSky; varying vec2 vSkin;
      void main() { vP = ( LOCAL * vec4( position, 1.0 ) ).xyz; vN = mat3( LOCAL ) * normal; vC = color; vArt = art; vSky = sky; vSkin = skin; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;
    const shared = `
      uniform sampler2D uOpen, uArt, uScreen, uSection; uniform vec3 uRange, uDay, uGround, uSun, uSunDir, uLamp, uEye; uniform vec4 uLip; uniform float uNight, uGlow, uSeat;
      varying vec3 vP, vN, vC, vArt; varying float vSky; varying vec2 vSkin;
      uniform sampler2D uGrain;
      vec2 across( vec3 p, vec3 n ) { vec3 a = abs( n ); return a.y > a.x && a.y > a.z ? p.xz : a.x > a.z ? p.zy : p.xy; }   // the two axes that lie along a surface
      vec3 section( float f ) { float k = clamp( ( uRange.x - f ) / ( uRange.x - uRange.y ), 0.0, 1.0 ) * 127.0, i = floor( k ); return mix( texelFetch( uSection, ivec2( int( i ), 0 ), 0 ).rgb, texelFetch( uSection, ivec2( min( 127, int( i ) + 1 ), 0 ), 0 ).rgb, k - i ); }`;
    const fragmentShader = shared + `
      bool box( vec3 p, vec3 d, vec3 a, vec3 b ) { vec3 q = 1.0 / d, x = ( a - p ) * q, y = ( b - p ) * q, lo = min( x, y ), hi = max( x, y ); float n = max( max( lo.x, lo.y ), max( lo.z, 0.015 ) ); return n < min( hi.x, min( hi.y, hi.z ) ); }
      /* follow a ray out to the shell: 1 where it leaves through glass, 0 where it meets the cabin. soft blurs it with distance. */
      float outside( vec3 p, vec3 d, float soft ) {
        float t = 0.0, was = 0.0; bool out_ = false;
        for ( int i = 0; i < STEPS; i ++ ) { was = t; t += 0.05 + 0.16 * min( 1.0, float( i ) ); vec3 q = p + d * t, s = section( q.x ); if ( length( vec2( ( q.y - s.x ) / s.y, q.z / s.z ) ) > 1.0 ) { out_ = true; break; } }
        if ( !out_ ) return 0.0;
        for ( int i = 0; i < 6; i ++ ) { float m = ( was + t ) * 0.5; vec3 q = p + d * m, s = section( q.x ); if ( length( vec2( ( q.y - s.x ) / s.y, q.z / s.z ) ) > 1.0 ) t = m; else was = m; }
        vec3 q = p + d * t, s = section( q.x );
        if ( q.x > uRange.x || q.x < uRange.y ) return 0.0;
        if ( p.y < uLip.y && d.y > 0.0 ) { vec3 e = p + d * ( uLip.y - p.y ) / d.y; if ( e.x > uLip.x && abs( e.z ) < uLip.z ) return 0.0; }
        for ( float k = -1.0; k < 2.0; k += 2.0 ) if ( box( p, d, vec3( -0.42, -0.68, k * uSeat - 0.21 ), vec3( -0.29, 0.09, k * uSeat + 0.21 ) ) ) return 0.0;
        vec2 uv = vec2( ( uRange.x - q.x ) / ( uRange.x - uRange.y ), atan( abs( q.z ) / s.z, ( q.y - s.x ) / s.y ) / uRange.z );
        return textureLod( uOpen, uv, log2( 1.0 + t * soft ) ).r;
      }
      void main() {
        vec3 base = vC, glow = vec3( 0.0 ), n = normalize( vN ), even = n; float shine = vSkin.x, grain = vSkin.y; bool glass = false;
        if ( vArt.z > 2.5 ) { vec2 uv = vec2( ( uRange.x - vP.x ) / ( uRange.x - uRange.y ), vArt.y ); if ( texture2D( uOpen, uv ).r > 0.5 ) discard; }
        else if ( vArt.z > 1.5 ) { vec3 s = texture2D( uScreen, vArt.xy ).rgb; base = vec3( 0.006 ); glow = s * uGlow; glass = true; shine = 0.72; grain = 0.0; }
        else if ( vArt.z > 0.5 ) { vec3 a = texture2D( uArt, vArt.xy ).rgb; base = a; glow = a * smoothstep( 0.35, 0.8, dot( a, vec3( 0.33 ) ) ) * uNight; }
        vec3 toEye = normalize( uEye - vP );
        #ifdef FINE
          // surfaces are not perfectly even: a slow drift in tone, and a fine pebble that catches the light and smooths out with distance
          if ( grain > 0.0 ) {
            vec2 q = across( vP, even ); vec3 slow = texture2D( uGrain, q * 0.9 ).rgb, fine = texture2D( uGrain, q * 9.0 ).rgb - 0.5;
            base *= 1.0 + grain * ( ( slow.b - 0.5 ) * 0.34 + fine.b * 0.26 );
            vec3 tilt = abs( even.y ) > max( abs( even.x ), abs( even.z ) ) ? vec3( fine.r, 0.0, fine.g ) : abs( even.x ) > abs( even.z ) ? vec3( 0.0, fine.g, fine.r ) : vec3( fine.r, fine.g, 0.0 );
            n = normalize( n + tilt * 0.7 * grain );
          }
        #endif
        float ndl = dot( n, uSunDir ), sun = 0.0, turned = smoothstep( 0.0, 0.22, dot( even, uSunDir ) );   // the grain fades out where the sun only grazes
        ndl = mix( dot( even, uSunDir ), ndl, turned );
        if ( ndl > 0.0 && uSun.r > 0.01 && vSky > 0.002 ) sun = smoothstep( 0.12, 0.88, outside( vP + even * 0.006, uSunDir, SOFT ) );
        vec3 lamp = uLamp * ( 0.62 - 0.38 * n.y ), bounce = uDay * ( 0.052 + 0.018 * n.y );
        vec3 c = base * ( uDay * 1.8 * vSky + bounce + lamp + uSun * sun * max( ndl, 0.0 ) ) + glow;
        // the shine: the windows mirrored in glass and paint, and the sun's own glint
        float metal = step( 0.8, shine ), ndv = clamp( dot( n, toEye ), 0.0, 1.0 ), edge = pow( 1.0 - ndv, 5.0 );
        vec3 f = mix( vec3( 0.04 ), base, metal ); f += ( 1.0 - f ) * edge * shine * 0.8;
        #ifndef FINE
          if ( glass )
        #endif
        if ( shine > 0.05 ) {
          vec3 r = reflect( -toEye, n ); float seen = vSky;   // dull things only take a share of the daylight. Polished ones mirror the windows.
          if ( shine > 0.38 ) seen = outside( vP + even * 0.006, r, glass ? 10.0 : mix( 520.0, 60.0, shine ) );
          vec3 room = uDay * 0.05 + uLamp * 0.5, world = mix( uGround, uDay * 1.25, smoothstep( -0.12, 0.1, r.y ) );
          c += f * mix( room, world, seen ) * mix( 0.5, 1.6, shine );
          vec3 h = normalize( toEye + uSunDir ); float tight = exp2( mix( 3.5, 9.0, shine ) );
          c += f * uSun * sun * pow( max( dot( n, h ), 0.0 ), tight ) * tight * 0.045;
        }
        gl_FragColor = vec4( c, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
    /* the glass itself: a dark seal round its edge, and a haze that gathers the sun when you look toward it */
    const glassShader = shared + `
      void main() {
        vec2 uv = vec2( ( uRange.x - vP.x ) / ( uRange.x - uRange.y ), vArt.y ); if ( texture2D( uOpen, uv ).r < 0.5 ) discard;
        float seal = smoothstep( 0.93, 0.56, textureLod( uOpen, uv, BLUR ).r ); vec3 d = normalize( vP - uEye ); float s = max( dot( d, uSunDir ), 0.0 ), smear = 0.7 + 0.6 * texture2D( uGrain, vP.yz * 1.3 ).b;
        vec3 haze = uSun * ( 0.05 * pow( s, 5.0 ) + 0.28 * pow( s, 60.0 ) ) * smear * ( 1.0 - seal ) + uDay * 0.006;
        gl_FragColor = vec4( haze, 0.62 * seal + 0.02 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;
    const material = new THREE.ShaderMaterial({ uniforms: U, vertexShader: vertexShader.replaceAll('LOCAL', 'mat4( 1.0 )'), fragmentShader, vertexColors: true, side: THREE.DoubleSide, defines: { STEPS: lite ? 10 : 16, SOFT: lite ? '6.0' : '14.0', ...(lite ? {} : { FINE: 1 }) } });
    const root = new THREE.Group(), deck = new THREE.Mesh(geometry, material); root.matrixAutoUpdate = false; deck.frustumCulled = false; root.add(deck);
    const own0 = g.p.length / 3; for (const s of [-1, 1]) sheet((i, j) => at(mix(F0, F1, i), j * PHI, s, 0.012), lite ? 40 : 64, lite ? 30 : 48, { toward: [0, 0, 0] });
    const pane = new THREE.BufferGeometry(), from = own0; for (const [name, list, n] of [['position', g.p, 3], ['normal', g.n, 3], ['color', g.c, 3], ['art', g.t, 3], ['skin', g.s, 2]]) pane.setAttribute(name, new THREE.Float32BufferAttribute(list.splice(from * n), n));
    pane.setIndex(g.i.splice(geometry.index.count).map((v) => v - from));
    const glassMaterial = new THREE.ShaderMaterial({ uniforms: U, vertexShader: vertexShader.replaceAll('LOCAL', 'mat4( 1.0 )'), fragmentShader: glassShader, vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, defines: { BLUR: lite ? '3.6' : '4.6' } });
    const glass = new THREE.Mesh(pane, glassMaterial); glass.frustumCulled = false; root.add(glass);

    /* thrust levers: one small mesh each, turned about the foot of the quadrant */
    const own = { p: g.p, n: g.n, c: g.c, t: g.t, l: g.l, s: g.s, i: g.i }, hinged = [], leverSky = shade([quadF, quadU + 0.14, 0], [0, 1, 0]), leverMaterials = [];
    for (const r of levers) {
      Object.assign(g, { p: [], n: [], c: [], t: [], l: [], s: [], i: [] });
      color('#a4a7aa', 1, 0.88, 0); block([0, 0.145, 0], [0.0075, 0.05, 0.0035], 0.003, undefined, 2);
      if (S.yoke) { color('#b9b6ac', 0.9, 0.45, 0.15); block([0.002, 0.198, 0], [0.0125, 0.016, 0.024], 0.0115, undefined, 5); color('#2a2c30', 1, 0.35, 0); block([-0.011, 0.198, 0], [0.004, 0.006, 0.006], 0.003); }
      else { color('#2f353b', 1, 0.42, 0.3); block([0.002, 0.198, 0], [0.015, 0.02, 0.022], 0.0125, undefined, 5); color('#a33328', 1, 0.45, 0); block([-0.013, 0.2, r < 0 ? -0.012 : 0.012], [0.004, 0.005, 0.005], 0.003); }
      const part = new THREE.BufferGeometry();
      part.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); part.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); part.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3)); part.setAttribute('art', new THREE.Float32BufferAttribute(g.t, 3));
      part.setAttribute('sky', new THREE.Float32BufferAttribute(g.p.length / 3 ? new Array(g.p.length / 3).fill(leverSky) : [], 1)); part.setAttribute('skin', new THREE.Float32BufferAttribute(g.s, 2)); part.setIndex(g.i);
      const uMove = { value: new THREE.Matrix4() }, m = new THREE.ShaderMaterial({ uniforms: { ...U, uMove }, vertexShader: 'uniform mat4 uMove;' + vertexShader.replaceAll('LOCAL', 'uMove'), fragmentShader, vertexColors: true, side: THREE.DoubleSide, defines: material.defines });
      const mesh = new THREE.Mesh(part, m); mesh.frustumCulled = false; mesh.position.set(quadF, hub, r); root.add(mesh); hinged.push([mesh, uMove]); leverMaterials.push(m, part);
    }
    Object.assign(g, own);

    const c1 = new THREE.Color();
    return {
      root, layout: L, screens, uniforms: U, triangles: geometry.index.count / 3,
      /** the outside light: sun and hemisphere from the page, and the sun's direction in the aircraft's own axes */
      light(sun, hemi, dir, seat = 0) {
        U.uEye.value.set(0, 0, seat);
        const day = Math.min(1, sun.intensity / 2.2);
        U.uDay.value.copy(hemi.color).multiplyScalar(hemi.intensity * (0.35 + 0.65 * day) * 1.25).add(c1.copy(sun.color).multiplyScalar(sun.intensity * 0.3));
        U.uGround.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity * (0.2 + 0.6 * day)); U.uSun.value.copy(sun.color).multiplyScalar(sun.intensity * 0.62); U.uSunDir.value.copy(dir).normalize();
        U.uLamp.value.setRGB(1, 0.8, 0.58).multiplyScalar(0.075 + 0.045 * (1 - day)); U.uNight.value = 0.42 * (1 - day); U.uGlow.value = 0.62 + 0.5 * day;
      },
      power(k) { for (const [mesh, u] of hinged) { mesh.rotation.z = 0.42 - 0.95 * k; mesh.updateMatrix(); u.value.copy(mesh.matrix); } },
      refresh() { maps.screen.needsUpdate = true; },
      dispose() { geometry.dispose(); material.dispose(); pane.dispose(); glassMaterial.dispose(); sections.dispose(); for (const x of leverMaterials) x.dispose(); for (const t of Object.values(maps)) t.dispose(); },
    };
  }
  AUS.cockpit = Object.assign(AUS.cockpit || {}, { layout, build, FAMILY, STYLE });
})();
