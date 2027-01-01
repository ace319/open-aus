/* What is printed and shown on the flight deck (deck.js builds it).

   AUS.cockpit.art(style, layout, lite)     the panels: { canvas, mcp, efis, strip, cdu, radios, overhead, breakers,
                                            quad, gear, card, compass }
                                            each with uv and the knobs and switches that stand on it: [kind, x, y, color]
   AUS.cockpit.screens(layout, lite)        the displays: { canvas, uv, draw(state) }

   The labels are the usual systems of an airliner in a plausible order. Speeds are over the ground and headings are true,
   because that is what the page knows about its aircraft, and the screens say so. */
(() => {
  const AUS = window.AUS = window.AUS || {};
  const FONT = '"Hanken Grotesk", "Helvetica Neue", Helvetica, Arial, sans-serif', TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function art(S, L, lite) {
    const k = lite ? 0.5 : 1, canvas = document.createElement('canvas'); canvas.width = canvas.height = 2048 * k;
    const g = canvas.getContext('2d'); g.scale(k, k);
    const bus = !S.yoke, ink = bus ? '#e9eef0' : '#ecebe4';
    g.fillStyle = S.panel; g.fillRect(0, 0, 2048, 2048); g.textBaseline = 'middle';
    const word = (t, x, y, size, color = ink, align = 'center', weight = 600) => { g.fillStyle = color; g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.fillText(t, x, y); };
    const place = (x, y, w, h) => { const list = []; return { uv: [(x + 1) / 2048, (y + 1) / 2048, (x + w - 1) / 2048, (y + h - 1) / 2048], controls: list, add: (kind, cx, cy, c) => list.push([kind, (cx - x) / w, (cy - y) / h, c]) }; };
    const plate = (x, y, w, h, color = S.panel) => {
      g.fillStyle = color; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
      g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1.5; g.strokeRect(x + 4.5, y + 4.5, w - 9, h - 9);
      for (const [a, b] of [[12, 12], [w - 12, 12], [12, h - 12], [w - 12, h - 12]]) { g.fillStyle = '#25272a'; g.beginPath(); g.arc(x + a, y + b, 4.2, 0, TAU); g.fill(); }
    };
    const korry = (x, y, w, h, t, color = '#1a1c1e', c2 = '#8d9497') => { g.fillStyle = '#0f1112'; g.fillRect(x - w / 2, y - h / 2, w, h); g.fillStyle = color; g.fillRect(x - w / 2 + 3, y - h / 2 + 3, w - 6, h - 6); if (t) word(t, x, y, Math.min(13, h * 0.42), c2, 'center', 700); };

    /* overhead: columns of small system panels */
    const O = place(0, 0, 900, 1336), rows = bus ? [
      [['ADIRS', 'kkk'], ['ELAC · SEC · FAC', 'bbb'], ['FIRE', 'ggg'], ['EVAC', 'bb']],
      [['HYDRAULIC', 'bbbb'], ['FUEL', 'bbbbbb'], ['ELECTRIC', 'bbbb']],
      [['BLEED', 'bkkkb'], ['CABIN PRESSURE', 'kbt'], ['ANTI ICE', 'bbb']],
      [['EXTERIOR LIGHTS', 'tttttt'], ['APU', 'bb'], ['INTERIOR', 'kk'], ['SIGNS', 'tt']],
    ] : [
      [['FLIGHT CONTROL', 'gtgt'], ['STANDBY POWER', 'gt'], ['IRS', 'kk'], ['OXYGEN', 'gt']],
      [['FUEL', 'tttttt'], ['ELECTRIC', 'ktktt'], ['BUS TRANSFER', 'gtt'], ['CABIN', 'ktt']],
      [['WINDOW HEAT', 'ttttt'], ['ANTI-ICE', 'ttt'], ['HYDRAULIC PUMPS', 'tttt'], ['PRESSURE', 'kkt']],
      [['AIR', 'kktt'], ['BLEED', 'tkt'], ['ENGINE START', 'ktk'], ['POSITION · STROBE', 'tt']],
      [['LANDING LIGHTS', 'ttttt'], ['APU', 'tk'], ['TAXI · LOGO · WING', 'tttt']],
    ];
    plate(0, 0, 900, 1336, S.panel);
    const rh = 1312 / rows.length;
    rows.forEach((row, j) => {
      const total = row.reduce((n, [, c]) => n + Math.max(2.2, c.length), 0); let x = 12;
      for (const [title, controls] of row) {
        const w = 876 * Math.max(2.2, controls.length) / total, y = 12 + j * rh; plate(x + 2, y + 2, w - 4, rh - 4);
        word(title, x + w / 2, y + 26, Math.min(20, w / title.length * 1.45), ink, 'center', 700);
        g.strokeStyle = 'rgba(235,235,228,0.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 20, y + 44); g.lineTo(x + w - 20, y + 44); g.stroke();
        [...controls].forEach((c, i) => {
          const cx = x + w * (i + 0.5) / controls.length, lines = rh > 280 ? 2 : 1;
          for (let q = 0; q < lines; q++) {
            const cy = y + 44 + (rh - 60) * (q + 0.56) / lines;
            if (c === 'b') { korry(cx, cy, 44, 44, (i + q) % 4 === 1 ? 'AUTO' : '', '#17191b', '#6fb7c4'); O.add('button', cx, cy, '#232629'); word(['1', '2', 'L', 'R', 'APU', 'X FEED'][(i + q) % 6], cx, cy - 38, 15); }
            else if (c === 'k') { g.strokeStyle = ink; g.lineWidth = 2; for (let t = -3; t <= 3; t++) { const a = -Math.PI / 2 + t * 0.42; g.beginPath(); g.moveTo(cx + Math.cos(a) * 27, cy + Math.sin(a) * 27); g.lineTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34); g.stroke(); } word(q ? 'HI' : 'AUTO', cx, cy + 40, 13); O.add('knob', cx, cy); }
            else if (c === 'g') { O.add('guard', cx, cy, title === 'FIRE' ? '#b3261e' : (i + q) % 3 ? '#2a2c2f' : '#a62a22'); word('NORM', cx, cy + 36, 13); korry(cx, cy - 42, 40, 18, '', '#16181a'); }
            else { word('OFF', cx, cy - 28, 13); word('ON', cx, cy + 29, 13); O.add('toggle', cx, cy); if (q === 0) korry(cx, cy - 54, 40, 18, '', '#16181a'); }
          }
        });
        x += w;
      }
    });

    /* mode control panel. The windows along its top are drawn by the screens. */
    const M = place(910, 0, 1130, 120); g.fillStyle = bus ? '#59686f' : S === AUS.cockpit.STYLE.brown ? '#7d7365' : '#6d6f6e'; g.fillRect(910, 0, 1130, 120);
    for (let i = 0; i < 5; i++) M.add('knob', 910 + 1130 * [0.1, 0.27, 0.45, 0.64, 0.86][i], 88, '#4a4d50');
    for (let i = 0; i < 12; i++) { const x = 910 + 1130 * (0.035 + i * 0.0845); if ([1, 3, 5, 7, 10].includes(i)) continue; korry(x, 92, 44, 34, '', '#202326'); M.add('button', x, 92, '#6a6d70'); }
    const E = place(910, 130, 260, 114); g.fillStyle = S.dark; g.fillRect(910, 130, 260, 114);
    for (const x of [0.17, 0.5, 0.83]) { E.add('knob', 910 + 260 * x, 178); } for (let i = 0; i < 6; i++) { E.add('button', 930 + i * 44, 224); }
    word('MINS', 954, 144, 14); word('RANGE', 1040, 144, 14); word('BARO', 1126, 144, 14);

    /* small instruments under the screens */
    const R = place(1180, 130, 860, 184); plate(1180, 130, 860, 184, S.dark);
    for (let i = 0; i < 4; i++) { const x = 1240 + i * 100; g.strokeStyle = 'rgba(235,235,230,0.5)'; g.lineWidth = 2; g.beginPath(); g.arc(x, 232, 32, Math.PI * 0.8, Math.PI * 2.2); g.stroke(); R.add('knob', x, 232); word(['MAIN PANEL', 'OUTBD', 'INBD', 'FLOOD'][i], x, 176, 13); }
    for (let i = 0; i < 5; i++) { const x = 1650 + i * 78; korry(x, 178, 62, 30, ['BELOW', 'FLAP', 'SPEED', 'AUTO', 'PULL UP'][i], '#17191b', '#7d6a3c'); R.add('toggle', x, 246); }

    /* keyboards */
    const C = place(910, 260, 256, 380); plate(910, 260, 256, 380, S.dark); g.fillStyle = '#060809'; g.fillRect(940, 278, 196, 152);
    for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) {
      const x = 938 + i * 40, y = 452 + j * 27, key = j < 2 ? ['INIT', 'RTE', 'LEGS', 'HOLD', 'PERF', 'PROG', 'MENU', 'FIX', 'N1', 'EXEC', 'PREV', 'NEXT'][j * 6 + i] : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[(j - 2) * 6 + i] || '·';
      g.fillStyle = '#4b4e52'; g.beginPath(); g.roundRect(x - 17, y - 11, 34, 22, 4); g.fill(); word(key, x, y + 1, j < 2 ? 11 : 15, '#f2f2ec', 'center', 700);
    }

    /* radios and trim on the pedestal */
    const P = place(1180, 330, 620, 520); plate(1180, 330, 620, 520, S.dark);
    for (let j = 0; j < 4; j++) for (const s of [0, 1]) {
      const x = 1192 + s * 300, y = 342 + j * 126; plate(x, y, 296, 122, S.panel);
      g.fillStyle = '#070909'; g.fillRect(x + 18, y + 14, 112, 34); g.fillRect(x + 166, y + 14, 112, 34);
      const freq = [['124.40', '121.90'], ['119.20', '127.22'], ['110.50', '114.60'], ['2351', 'ALT']][j]; word(freq[0], x + 74, y + 32, 24, '#f6b13d', 'center', 600); word(freq[1], x + 222, y + 32, 24, '#f6b13d', 'center', 600);
      P.add('knob', x + 60, y + 86); P.add('knob', x + 236, y + 86); for (let i = 0; i < 3; i++) P.add('button', x + 112 + i * 36, y + 88, '#55585c');
    }

    /* the throttle quadrant: slots for the levers, and the scales beside them. The top of the drawing is forward. */
    const QW = Math.min(0.27, Math.min(0.235, L.seat - 0.2) * 2 - (S.wheels ? 0.1 : 0.04)), Q = place(1370, 860, 620, 560); g.fillStyle = bus ? '#4a555d' : '#45484c'; g.fillRect(1370, 860, 620, 560);
    const lane = (r) => 1370 + 620 * (0.5 + r / QW), slot = (r, a, b, w = 15) => { const x = lane(r); g.fillStyle = '#050607'; g.beginPath(); g.roundRect(x - w / 2, 860 + 560 * a, w, 560 * (b - a), 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.13)'; g.lineWidth = 2; g.stroke(); };
    const far = QW / 2 * 0.76, n = L.engines; for (let i = 0; i < n; i++) { const r = (i - (n - 1) / 2) * 0.06; slot(r, 0.12, 0.88); if (n > 1) word(String(i + 1), lane(r), 1398, 26, ink, 'center', 700); }
    slot(-far, 0.1, 0.9, 12); slot(far, 0.1, 0.9, 12);
    const marks = (r, side, list, color = ink) => list.forEach((t, i) => { const y = 860 + 560 * (0.14 + 0.72 * i / (list.length - 1)); g.fillStyle = color; g.fillRect(lane(r) + side * 11 - (side < 0 ? 13 : 0), y - 1.5, 13, 3); word(t, lane(r) + side * 29, y, 22, color, side < 0 ? 'right' : 'left', 700); });
    marks(far, -1, bus ? ['0', '1', '2', '3', 'FULL'] : ['UP', '1', '5', '10', '15', '25', '30', '40']); marks(-far, 1, S.fixed ? ['MAX', '', 'FTHR'] : bus ? ['RET', '1/2', 'FULL'] : ['DOWN', 'ARM', 'FLT', 'UP']);
    word('FLAP', lane(far), 884, 20, ink, 'center', 700); word(S.fixed ? 'PROP' : bus ? 'SPD BRK' : 'SPEED', lane(-far), 884, 20, ink, 'center', 700);
    if (bus) marks(0, 1, ['TO/GA', 'FLX', 'CL', '', 'IDLE'].map((t) => t), '#cfd6d9');

    /* the gear lever's placard, the card on the control wheel and the compass */
    const G = place(1370, 1440, 200, 500); plate(1370, 1440, 200, 500, S.dark); g.fillStyle = '#050607'; g.beginPath(); g.roundRect(1455, 1540, 30, 330, 14); g.fill(); word('LDG GEAR', 1470, 1476, 25, ink, 'center', 700); word('UP', 1470, 1514, 25, ink, 'center', 700); word('DN', 1470, 1900, 25, ink, 'center', 700);
    const K = place(1590, 1440, 410, 260); g.fillStyle = '#101113'; g.fillRect(1590, 1440, 410, 260); g.strokeStyle = 'rgba(235,235,228,0.4)'; g.lineWidth = 2; g.strokeRect(1602, 1452, 386, 236); word('BEFORE LANDING', 1795, 1478, 22, ink, 'center', 700);
    [['SPEED BRAKE', 'ARMED'], ['LANDING GEAR', 'DOWN'], ['FLAPS', 'SET'], ['CABIN', 'READY'], ['LIGHTS', 'ON']].forEach(([a, b], i) => { const y = 1516 + i * 36; word(a, 1618, y, 19, ink, 'left'); word(b, 1972, y, 19, ink, 'right'); g.fillStyle = 'rgba(235,235,228,0.28)'; for (let x = 1772; x < 1890; x += 10) g.fillRect(x, y + 5, 2, 2); });
    const N = place(1590, 1720, 260, 150); g.fillStyle = '#07090a'; g.fillRect(1590, 1720, 260, 150); ['33', 'N', '3'].forEach((t, i) => word(t, 1632 + i * 88, 1788, 40, '#e9e7dc', 'center', 700)); g.fillStyle = '#e9e7dc'; for (let i = 0; i < 13; i++) g.fillRect(1600 + i * 20, 1820, 3, i % 4 === 1 ? 26 : 15); g.fillStyle = '#ff8a3c'; g.fillRect(1718, 1722, 4, 146);

    /* circuit breakers on the bulkhead */
    g.fillStyle = '#23262a'; g.fillRect(910, 860, 440, 900);
    for (let j = 0; j < 19; j++) for (let i = 0; i < 10; i++) { const x = 938 + i * 43, y = 890 + j * 46; g.fillStyle = '#0c0d0e'; g.beginPath(); g.arc(x, y, 11, 0, TAU); g.fill(); g.fillStyle = '#c9ccca'; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); g.fillStyle = 'rgba(235,235,230,0.55)'; g.fillRect(x - 13, y + 17, 26, 3); }
    return { canvas, overhead: O, mcp: M, efis: E, strip: R, cdu: C, radios: P, quad: Q, gear: G, card: K, compass: N, breakers: place(910, 860, 440, 900).uv };
  }

  /* ---------- the displays */
  const GREEN = '#36e07a', CYAN = '#4fd8f0', MAGENTA = '#f06be0', AMBER = '#ffb02e', WHITE = '#f3f6f8', GRAY = '#5b646c';
  function screens(L, lite) {
    const k = lite ? 0.5 : 1, canvas = document.createElement('canvas'), W = 2048, H = 1024; canvas.width = W * k; canvas.height = H * k;
    const g = canvas.getContext('2d');
    const BOX = { pfd: [0, 0, 512, 512], nd: [516, 0, 512, 512], sys: [1032, 0, 512, 512], eng: [1548, 0, 384, 456], aux: [0, 516, 256, 384], sby: [260, 516, 256, 256], fms: [520, 516, 320, 256], mcp: [0, 928, 1400, 76] };
    const uv = {}; for (const [n, [x, y, w, h]] of Object.entries(BOX)) uv[n] = [(x + 1) / W, (y + 1) / H, (x + w - 1) / W, (y + h - 1) / H];
    uv.sysTop = [uv.sys[0], 1 / H, uv.sys[2], 290 / H];
    const inside = (n, draw) => { const [x, y, w, h] = BOX[n]; g.setTransform(k, 0, 0, k, x * k, y * k); g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = '#04070a'; g.fillRect(0, 0, w, h); g.textBaseline = 'middle'; g.lineJoin = 'round'; draw(w, h); g.restore(); };
    const word = (t, x, y, size, color = WHITE, align = 'center', weight = 600) => { g.fillStyle = color; g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.fillText(t, x, y); };
    const line = (color, width, ...p) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); };
    const three = (d) => String(Math.round(((d % 360) + 360) % 360) % 360).padStart(3, '0');

    function horizon(cx, cy, r, s, ppd, corner) {
      g.save(); g.beginPath(); g.roundRect(cx - r, cy - r * 1.06, 2 * r, 2.12 * r, corner); g.clip(); g.translate(cx, cy); g.rotate(-s.bank); g.translate(0, s.pitch * ppd);
      g.fillStyle = '#1f7fd1'; g.fillRect(-600, -900, 1200, 900); g.fillStyle = '#8a5a2b'; g.fillRect(-600, 0, 1200, 900); line(WHITE, 3, [-600, 0], [600, 0]);
      for (let d = -20; d <= 25; d += 2.5) { if (!d) continue; const w = d % 10 === 0 ? 52 : d % 5 === 0 ? 28 : 13; line(WHITE, 2.4, [-w, -d * ppd], [w, -d * ppd]); if (d % 10 === 0) { word(Math.abs(d), -w - 20, -d * ppd, 19); word(Math.abs(d), w + 20, -d * ppd, 19); } }
      g.restore();
      g.save(); g.translate(cx, cy);   // bank scale
      for (const a of [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60]) { const t = (a - 90) * Math.PI / 180, q = Math.abs(a) % 30 === 0 ? 15 : 9, R = r * 0.93; line(WHITE, 2.4, [Math.cos(t) * R, Math.sin(t) * R], [Math.cos(t) * (R + q), Math.sin(t) * (R + q)]); }
      g.fillStyle = WHITE; g.beginPath(); g.moveTo(0, -r * 0.93); g.lineTo(-9, -r * 0.93 - 14); g.lineTo(9, -r * 0.93 - 14); g.fill();
      g.rotate(-s.bank); g.beginPath(); g.moveTo(0, -r * 0.92); g.lineTo(-9, -r * 0.92 + 15); g.lineTo(9, -r * 0.92 + 15); g.closePath(); g.lineWidth = 2.4; g.strokeStyle = WHITE; g.stroke(); g.restore();
      g.fillStyle = '#05080a'; g.strokeStyle = WHITE; g.lineWidth = 2.2;
      for (const q of [-1, 1]) { g.beginPath(); g.moveTo(cx + q * 44, cy - 5); g.lineTo(cx + q * 108, cy - 5); g.lineTo(cx + q * 108, cy + 5); g.lineTo(cx + q * 54, cy + 5); g.lineTo(cx + q * 54, cy + 20); g.lineTo(cx + q * 44, cy + 20); g.closePath(); g.fill(); g.stroke(); }
      g.fillRect(cx - 5, cy - 5, 10, 10); g.strokeRect(cx - 5, cy - 5, 10, 10);
    }
    function tape(x, y, w, h, value, step, ppu, every, right, low = 0) {
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#2a3138'; g.fillRect(x, y, w, h); const mid = y + h / 2, n = h / 2 / ppu;
      for (let v = Math.ceil((value - n) / step) * step; v <= value + n; v += step) { if (v < low) continue; const q = mid + (value - v) * ppu; line(WHITE, 2.2, right ? [x, q] : [x + w, q], right ? [x + 12, q] : [x + w - 12, q]); if (Math.round(v / step) % every === 0) word(v, right ? x + w - 7 : x + w - 20, q, 21, WHITE, 'right'); }
      g.restore();
    }
    const readout = (x, y, w, h, t, size, point) => { g.fillStyle = '#04070a'; g.strokeStyle = WHITE; g.lineWidth = 2.4; g.beginPath(); g.rect(x, y - h / 2, w, h); g.fill(); g.stroke(); g.beginPath(); const e = point < 0 ? x : x + w; g.moveTo(e, y - 9); g.lineTo(e + point * 11, y); g.lineTo(e, y + 9); g.fill(); g.stroke(); word(t, x + w - 8, y + 1, size, WHITE, 'right', 700); };

    function pfd(s) {
      inside('pfd', () => {
        g.fillStyle = '#10161b'; g.fillRect(112, 12, 270, 36); s.modes.forEach((m, i) => { if (m) word(m, 157 + i * 90, 31, 20, GREEN); if (i) line(GRAY, 2, [112 + i * 90, 14], [112 + i * 90, 46]); });
        horizon(247, 236, 128, s, 9.2, 26);
        tape(14, 72, 78, 330, s.knots, 10, 3.1, 2, false); readout(12, 237, 70, 42, Math.round(s.knots), 29, 1); word('GS', 53, 420, 19, GREEN); word(Math.round(s.knots), 53, 58, 21, MAGENTA);
        tape(402, 72, 72, 330, s.feet, 100, 0.42, 2, true, -400); readout(396, 237, 84, 42, Math.round(s.feet / 10) * 10, 26, -1); word('ALT', 440, 420, 18, GREEN);
        if (s.agl < 2500) word(Math.round(s.agl < 100 ? s.agl : s.agl / 10) * (s.agl < 100 ? 1 : 10), 247, 344, 25, s.agl < 1 ? GRAY : WHITE);
        g.fillStyle = '#2a3138'; g.fillRect(480, 132, 26, 210); const q = 237 - clamp(s.climb / 2000, -1, 1) * 92; line(WHITE, 3.4, [508, 237], [484, q]); if (Math.abs(s.climb) > 250) word(Math.round(s.climb / 50) * 50, 492, s.climb > 0 ? 116 : 358, 17);
        g.save(); g.beginPath(); g.rect(100, 392, 294, 116); g.clip(); g.translate(247, 640); g.fillStyle = '#2a3138'; g.beginPath(); g.arc(0, 0, 214, 0, TAU); g.fill();
        for (let d = 0; d < 360; d += 5) { const a = (d - s.heading) * Math.PI / 180; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 0.85) continue; const c = Math.sin(a), e = -Math.cos(a); line(WHITE, 2.2, [c * 214, e * 214], [c * (d % 10 ? 206 : 200), e * (d % 10 ? 206 : 200)]); if (d % 30 === 0) { g.save(); g.rotate(a); word(d / 10, 0, -184, 22); g.restore(); } }
        g.restore(); g.fillStyle = WHITE; g.beginPath(); g.moveTo(247, 427); g.lineTo(238, 412); g.lineTo(256, 412); g.fill(); word(three(s.heading) + '°', 235, 494, 20, GREEN); word('TRU', 283, 494, 17, GREEN);
      });
    }

    /* the map: runways, taxiways and the terminal as they are drawn on the page, and the aircraft around you */
    let field = null;
    function chart() {
      if (field || typeof Path2D === 'undefined') return field;
      const F = AUS.field || {}, path = (lists, close) => { const p = new Path2D(); for (const l of lists) { l.forEach(([x, z], i) => p[i ? 'lineTo' : 'moveTo'](x, z)); if (close) p.closePath(); } return p; };
      const ring = (a) => (Array.isArray(a?.[0]?.[0]) ? a[0] : a);
      return field = { taxi: path((F.taxiways || []).filter((t) => t.p?.length > 1).map((t) => t.p)), runways: (F.runways || []).map((r) => ({ ref: r.ref, w: r.width || 46, p: r.p, path: path([r.p]) })), terminal: path((AUS.data?.terminal || []).map(ring).filter((p) => p?.length > 2 && Array.isArray(p[0])), true) };
    }
    function nd(s) {
      inside('nd', (w, h) => {
        const cx = w / 2, cy = 372, R = 292, m = s.range, z = R / m, c = chart();
        g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.rect(0, cy, w, h); g.clip(); g.translate(cx, cy); g.rotate(-s.heading * Math.PI / 180); g.scale(z, z); g.translate(-s.x, -s.z); g.lineJoin = g.lineCap = 'round';
        if (c) {
          if (m < 6000) { g.strokeStyle = '#39444c'; g.lineWidth = Math.max(24, 3 / z); g.stroke(c.taxi); g.strokeStyle = '#8d7a2a'; g.lineWidth = Math.max(1.2, 1.2 / z); g.stroke(c.taxi); g.fillStyle = '#25628f'; g.fill(c.terminal); }
          g.lineCap = 'butt'; for (const r of c.runways) { g.strokeStyle = m < 6000 ? '#6f7a82' : WHITE; g.lineWidth = Math.max(r.w, 5 / z); g.stroke(r.path); if (m < 6000) { g.strokeStyle = WHITE; g.lineWidth = Math.max(1.5, 1.6 / z); g.setLineDash([36, 24]); g.stroke(r.path); g.setLineDash([]); } }
        }
        g.restore();
        g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.rect(0, cy, w, h); g.clip();
        const a = -s.heading * Math.PI / 180, to = (x, zz) => { const dx = (x - s.x) * z, dz = (zz - s.z) * z; return [cx + dx * Math.cos(a) - dz * Math.sin(a), cy + dx * Math.sin(a) + dz * Math.cos(a)]; };
        for (const r of c?.runways || []) { const names = r.ref.split('/'), e = [r.p[0], r.p.at(-1)].sort((p, q) => p[1] - q[1]); [e[0], e[1]].forEach((p, i) => { const q = to(...p), n = names.find((v) => (parseInt(v, 10) < 27 && parseInt(v, 10) > 9) === (i === 0)); if (n) { g.fillStyle = '#04070a'; g.fillRect(q[0] - 23, q[1] - 13, 46, 26); word(n, q[0], q[1] + 1, 20, WHITE, 'center', 700); } }); }
        for (const o of s.others) { const q = to(o.x, o.z); if (Math.hypot(q[0] - cx, q[1] - cy) > 420) continue; g.save(); g.translate(...q); g.rotate(Math.PI / 4); g.strokeStyle = CYAN; g.lineWidth = 2.6; g.strokeRect(-7, -7, 14, 14); if (o.near) { g.fillStyle = CYAN; g.fillRect(-7, -7, 14, 14); } g.restore(); if (o.label) word(o.label, q[0] + 14, q[1] + 1, 16, CYAN, 'left'); }
        g.restore();
        g.save(); g.translate(cx, cy); g.strokeStyle = WHITE; g.lineWidth = 2.4; g.beginPath(); g.arc(0, 0, R, -Math.PI * 0.93, -Math.PI * 0.07); g.stroke(); g.strokeStyle = 'rgba(243,246,248,0.4)'; g.beginPath(); g.arc(0, 0, R / 2, -Math.PI, 0); g.stroke();
        for (let d = 0; d < 360; d += 5) { const t = (d - s.heading) * Math.PI / 180; if (Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > 1.35) continue; g.save(); g.rotate(t); line(WHITE, 2.2, [0, -R], [0, -R + (d % 10 ? 8 : 15)]); if (d % 30 === 0) word(d / 10, 0, -R + 31, 21); g.restore(); }
        line(MAGENTA, 3, [0, -R], [0, -26]); g.restore();
        g.fillStyle = WHITE; g.beginPath(); g.moveTo(cx, cy - 20); g.lineTo(cx - 13, cy + 16); g.lineTo(cx + 13, cy + 16); g.closePath(); g.lineWidth = 3; g.strokeStyle = WHITE; g.stroke();
        g.fillStyle = '#04070a'; g.fillRect(cx - 40, 34, 80, 34); g.strokeStyle = WHITE; g.lineWidth = 2.4; g.strokeRect(cx - 40, 34, 80, 34); word(three(s.heading), cx, 52, 27, WHITE, 'center', 700); word('HDG', cx - 66, 52, 18, GREEN); word('TRU', cx + 66, 52, 18, GREEN);
        word('GS', 18, 24, 18, WHITE, 'left'); word(Math.round(s.knots), 48, 24, 24, WHITE, 'left', 700); word((m / 1852 >= 1 ? (m / 1852).toFixed(0) : (m / 1852).toFixed(1)) + ' NM', w - 16, 24, 21, WHITE, 'right'); word((m / 3704 >= 1 ? (m / 3704).toFixed(1) : (m / 3704).toFixed(2)).replace(/\.0+$/, ''), cx - R / 2 - 6, cy - 14, 17, WHITE, 'right');
        word('KAUS', 18, 492, 21, CYAN, 'left', 700); word(s.phase.slice(0, 26), w - 16, 492, 18, GREEN, 'right');
      });
    }
    function dial(x, y, r, v, top, label) {
      const a0 = Math.PI * 0.95, a = a0 + clamp(v / top, 0, 1) * Math.PI * 1.17; g.fillStyle = 'rgba(120,132,142,0.35)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a0, a); g.closePath(); g.fill();
      g.strokeStyle = WHITE; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, a0, a0 + Math.PI * 1.05); g.stroke(); g.strokeStyle = '#ff4538'; g.beginPath(); g.arc(x, y, r, a0 + Math.PI * 1.05, a0 + Math.PI * 1.17); g.stroke(); line(WHITE, 4, [x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r]);
      g.strokeStyle = WHITE; g.lineWidth = 2; g.fillStyle = '#04070a'; g.fillRect(x + 4, y - r * 0.62, r * 1.02, r * 0.44); g.strokeRect(x + 4, y - r * 0.62, r * 1.02, r * 0.44); word(v.toFixed(1), x + r * 0.98, y - r * 0.4, r * 0.36, WHITE, 'right', 700); if (label) word(label, x, y + r * 0.66, 19, CYAN);
    }
    function engines(s) {
      const n = Math.min(4, L.engines), prop = L.type === 'c208', each = 384 / Math.max(2, n), xs = n === 1 ? [192] : Array.from({ length: n }, (_, i) => each * (i + 0.5));
      inside('eng', (w) => {
        xs.forEach((x) => { dial(x, 88, 66, s.n1, prop ? 100 : 110, ''); dial(x, 222, 56, s.n1 ? 320 + s.n1 * 4.7 : 32, 1000, ''); }); word(prop ? 'TORQUE' : 'N1', w / 2, 150, 20, CYAN); word(prop ? 'ITT' : 'EGT', w / 2, 278, 20, CYAN);
        const flow = s.n1 ? (0.3 + 2.4 * (s.n1 / 100) ** 3) : 0; xs.forEach((x) => { word((s.n1 ? 58 + s.n1 * 0.4 : 0).toFixed(1), x, 318, 25); word(flow.toFixed(2), x, 352, 25); }); if (n > 1) { word(prop ? 'NG' : 'N2', w / 2, 318, 17, CYAN); word('FF', w / 2, 352, 17, CYAN); }
        const down = s.gear > 0.98, up = s.gear < 0.02; if (!up) { g.strokeStyle = down ? GREEN : AMBER; g.lineWidth = 3; g.strokeRect(18, 392, 92, 42); word(down ? 'DOWN' : 'GEAR', 64, 414, 21, down ? GREEN : AMBER); } word('FLAPS', 214, 414, 18, CYAN); word(s.flaps, 270, 414, 25, GREEN, 'left', 700); word(s.brake ? 'PARK BRK' : '', 366, 384, 16, AMBER, 'right');
      });
    }
    function rest(s) {
      inside('sys', (w) => {
        word('HYDRAULICS', w / 2, 24, 22, CYAN); for (const [x, t] of [[120, 'A'], [390, 'B']]) { word(t, x, 58, 24); g.fillStyle = '#0f2418'; g.fillRect(x - 56, 78, 112, 26); g.fillStyle = GREEN; g.fillRect(x - 56, 78, s.power ? 104 : 38, 26); word(s.power ? '3000 PSI' : '0 PSI', x, 128, 22); line(GREEN, 4, [x, 146], [x, 176], [w / 2, 176], [w / 2, 214]); }
        word('FLIGHT CONTROLS', w / 2, 238, 19, CYAN); const e = clamp(s.pitch * 3, -30, 30); for (const x of [90, 200, 312, 422]) { line(GRAY, 3, [x, 252], [x, 284]); line(GREEN, 6, [x - 11, 268 - e * 0.4], [x + 11, 268 - e * 0.4]); }
        line(GRAY, 2, [30, 300], [w - 30, 300]); word('BRAKES', w / 2, 326, 20, CYAN); for (const x of [90, 200, 312, 422]) { g.strokeStyle = WHITE; g.lineWidth = 3; g.strokeRect(x - 24, 350, 48, 62); word((0.2 + s.knots / 90).toFixed(1), x, 382, 22); }
        word('DOORS', 120, 452, 20, CYAN); word(s.parked ? 'FWD L OPEN' : 'CLOSED', 120, 482, 21, s.parked ? AMBER : GREEN); word('APU', 390, 452, 20, CYAN); word(s.parked ? 'ON' : 'OFF', 390, 482, 21, GREEN);
      });
      inside('aux', (w) => { word('FLIGHT', 18, 26, 17, CYAN, 'left'); word(s.flight.slice(0, 14), 18, 54, 26, WHITE, 'left', 700); word('ROUTE', 18, 94, 17, CYAN, 'left'); word(s.route.slice(0, 16), 18, 122, 25, WHITE, 'left', 700); word('AUSTIN TIME', 18, 162, 17, CYAN, 'left'); word(s.clock, 18, 192, 28, GREEN, 'left', 700); line(GRAY, 2, [16, 222], [w - 16, 222]); word('AIRCRAFT', 18, 246, 17, CYAN, 'left'); word(s.name.slice(0, 18), 18, 272, 21, WHITE, 'left'); word('PHASE', 18, 312, 17, CYAN, 'left'); word(s.phase.slice(0, 20), 18, 338, 20, GREEN, 'left'); });
      inside('sby', () => { horizon(128, 126, 92, s, 5.2, 16); g.fillStyle = '#04070a'; g.fillRect(0, 104, 58, 44); g.fillRect(188, 104, 68, 44); word(Math.round(s.knots), 30, 127, 28, WHITE, 'center', 700); word(Math.round(s.feet / 10) * 10, 222, 127, 25, WHITE, 'center', 700); word(three(s.heading) + '° TRU', 128, 240, 19); });
      inside('fms', (w) => { word('PROGRESS', w / 2, 22, 22, CYAN); const row = (y, a, b, c, d) => { word(a, 10, y, 15, CYAN, 'left'); word(b, w - 10, y, 15, CYAN, 'right'); word(c, 10, y + 23, 23, GREEN, 'left'); word(d, w - 10, y + 23, 23, WHITE, 'right'); }; row(54, 'FLIGHT', 'ROUTE', s.flight.slice(0, 11), s.route.slice(0, 11)); row(104, 'GND SPD', 'ALT', Math.round(s.knots) + ' KT', Math.round(s.feet / 10) * 10 + ' FT'); row(154, 'TRK', 'CLIMB', three(s.heading) + '° TRU', Math.round(s.climb / 50) * 50 + ' FPM'); line(GRAY, 2, [8, 212], [w - 8, 212]); word('KAUS', 10, 234, 20, WHITE, 'left'); });
      inside('mcp', (w) => { [['CRS', Math.cos(s.heading * Math.PI / 180) > 0 ? '359' : '179', 0.085], ['SPD', String(Math.max(110, Math.round(s.knots / 5) * 5)), 0.27], ['HDG', three(Math.round(s.heading / 5) * 5), 0.45], ['ALT', s.arriving ? '3000' : '10000', 0.645], ['V/S', Math.abs(s.climb) > 300 ? String(Math.round(s.climb / 100) * 100) : '----', 0.86]].forEach(([a, b, x]) => { word(a, x * w - 66, 40, 20, WHITE, 'right'); word(b, x * w + 62, 41, 44, '#ffd9a0', 'right', 600); }); });
    }
    let slow = 0;
    return { canvas, uv, draw(s) { pfd(s); nd(s); if (slow++ % 4 === 0) { engines(s); rest(s); } else engines(s); g.setTransform(1, 0, 0, 1, 0, 0); } };
  }
  AUS.cockpit = Object.assign(AUS.cockpit || {}, { art, screens });
})();
