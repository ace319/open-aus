/* The inside of the terminal, drawn: floors, walls, windows, ceilings, columns, gates, seats, shops, the stage, the round
   bar and a few travelers. Built once, the first time someone opens the terminal view, from inside/plan.js.

   WHAT IT IS BASED ON
     The plan, heights, windows and doors are the building's own (pieces/terminal.js). The character of each part follows
     openly licensed photographs on Wikimedia Commons: gray panel-clad columns, white ceilings and polished terrazzo on the
     west concourse (AUS-WestConcourse-a and -b), the steel deck, pipe trusses and curved window wall of the great hall
     (AUSCentralConcourse, AUSCentralConcourse2), yellow wayfinding signs, and the white hall with the round two-level bar
     of the 2019 expansion (Barbara Jordan Terminal Expansion 2021, Concourse 2021).
     The shops, restaurants, restrooms and checkpoints are the real ones, placed by inside/shops.js. Their signs are plain
     lettering, never a logo. For finishes and fixtures see docs/TERMINAL-SHOPS.md. Layouts, posters and travelers are approximate.

   THE LIGHT is worked out once for each corner of every surface: how much sky its windows give it and how much the ceiling
   lamps do. Two shared colors then turn those into light, so the inside follows the time of day and costs no lamps,
   shadows or extra passes. Sunlight on the floor is solved in the shader: from each point toward the sun, does the line
   leave through a pane? The same question, asked along the mirrored view, gives the polished floor its reflections on a
   phone. A computer also draws the inside a second time, mirrored, at half size. */
(() => {
  const AUS = window.AUS;
  const FLOOR = 4.2, LOW = 10.2, MOD = 1.524, BAY = 12.192;
  const TX0 = -880, TW = 1760, TSTEP = 0.5;   // the window table: a column for every half meter of x

  const SHADE = `
    varying vec3 vW; varying vec3 vN; varying vec2 vLit;
    uniform vec3 uDay, uLamp, uSun, uSunDir; uniform sampler2D uOpen;
    vec4 pane( float x, float row ) { return texture2D( uOpen, vec2( ( x - ${TX0.toFixed(1)} ) / ${(TW * TSTEP).toFixed(1)}, ( row + 0.5 ) / 4.0 ) ); }
    float through( vec3 p, vec3 d, float row, float soft ) {
      if ( abs( d.z ) < 0.02 ) return 0.0;
      float t = ( pane( p.x, row ).x - p.z ) / d.z;
      for ( int i = 0; i < 3; i ++ ) t = ( pane( p.x + d.x * clamp( t, 0.0, 400.0 ), row ).x - p.z ) / d.z;
      if ( t < 0.05 || t > 400.0 ) return 0.0;
      vec3 q = p + d * t; vec4 w = pane( q.x, row );
      float s = 0.02 + soft * t;
      float bar = abs( fract( q.x / ${MOD} ) - 0.5 ) * ${MOD};
      float in1 = smoothstep( w.y - s, w.y + s, q.y ) * ( 1.0 - smoothstep( w.z - s, w.z + s, q.y ) );
      return w.z > w.y ? in1 * ( 1.0 - 0.9 * smoothstep( ${(MOD / 2 - 0.05).toFixed(3)} - s, ${(MOD / 2 - 0.05).toFixed(3)} + s, bar ) ) : 0.0;
    }
    float openTo( vec3 p, vec3 d, float soft ) {
      float side = d.z > 0.0 ? 0.0 : 2.0;
      return max( through( p, d, side, soft ), through( p, d, side + 1.0, soft ) );
    }`;

  // Only the outgoing leg belongs on a departure board. An arriving callsign,
  // inferred aircraft position or list of possible stops is not a departure.
  const local = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
  const clock = at => Number.isFinite(at) ? local.format(at) : '—';
  const boardDate = new Intl.DateTimeFormat('en-US', {timeZone: 'America/Chicago', month: 'long', day: '2-digit', year: 'numeric'});
  const airlines = new Map(Object.values(window.AUS_PASSENGER_AIRLINES || {}).map(a => [a.iata, a]));
  const alphabetical = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  // Separate from the concourse sort. WebFIDS sometimes lists multiple stops for one service.
  AUS.inside.nextByGate = rows => {
    const next = new Map();
    for (const f of rows) {
      if (!f.gate || f.gate === '—' || /^(Canceled|Cancelled|Diverted)$/i.test(f.status)) continue;
      const first = next.get(f.gate);
      if (!first || f.at < first.at) next.set(f.gate, f);
      else if (first.number === f.number && first.at === f.at && first.to !== f.to)
        next.set(f.gate, { ...first, city: first.city + ' / ' + f.city });
    }
    return next;
  };
  AUS.inside.boardRows = (rows, now) => rows.filter(r => r.at >= Math.floor(now / 60000) * 60000).map(r => ({
    gate: r.gate || '—', number: r.number, to: r.code, city: AUS.routeData?.cities[r.code] || r.city || r.code,
    color: airlines.get(r.number.slice(0, 2))?.color || '#387ea3',
    time: clock(r.at), at: r.at, status: r.status
  }));
  AUS.inside.departure = (item) => {
    const f = item?.flight;
    if (!item?.gate || !f) return null;
    const row = f.row || {}, next = f.next;
    const to = row.outbound ? row.outboundTo : row.to || next?.to || f.to;
    const id = row.outbound || next?.partner?.number || next?.ident || f.partner?.number || f.ident;
    if (!id || !/^[A-Z]{3}$/.test(to) || to === 'AUS') return null;
    const code = id.replace(/\s/g, '').toUpperCase();
    const carrier = Object.values(window.AUS_PASSENGER_AIRLINES || {}).find(a => code.startsWith(a.icao) || code.startsWith(a.iata) && /\d/.test(code[2]));
    const number = carrier && code.startsWith(carrier.icao) ? carrier.iata + code.slice(3) : code;
    const scheduled = row.outboundAt ?? Date.parse(next ? next.out : f.live ? null : f.scheduled || f.out);
    const estimate = row.outboundEstimate ?? Date.parse(next || f.live ? null : f.estimated);
    const changed = Number.isFinite(estimate) && estimate !== scheduled;
    const onTime = row.outboundOnTime || (!next && !f.live && /^on time$/i.test(f.status));
    const status = changed ? 'Est. ' + clock(estimate) : onTime ? 'On Time' : Number.isFinite(scheduled) ? 'Scheduled' : 'Time pending';
    return {
      gate: String(item.gate), number, to, city: AUS.routeData?.cities[to] || (!next && !f.live && f.city) || to,
      color: carrier?.color || item.airline?.color || '#33618a',
      at: Number.isFinite(scheduled) ? scheduled : Number.isFinite(estimate) ? estimate : Infinity,
      time: clock(scheduled), status: row.outboundEstimated ? 'Est. route' : status
    };
  };

  function build(THREE, P, o) {
    const lite = !!o.lite, group = new THREE.Group();
    group.name = 'inside';
    let seed = 20190227;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const { nave, pod, end, west, extO } = { nave: P.outline.ext.hall, pod: P.outline.ext.pod, end: P.outline.end, west: P.outline.west, extO: P.outline.ext };
    const { SEAM, JOIN, TIP, E, H, tops } = P;

    /* ------------------------------------------------------------ painted surfaces */
    function paint(w, h, draw, rep = true) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = lite ? 2 : 8;
      if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    }
    const speck = (g, w, h, n, list, r = 1.6) => { for (let i = 0; i < n; i++) { g.fillStyle = list[Math.floor(rnd() * list.length)]; g.fillRect(rnd() * w, rnd() * h, 0.6 + rnd() * r, 0.6 + rnd() * r); } };
    const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
    const T = {
      terrazzo: paint(512, 512, (g, w, h) => {              // 3 m tile
        g.fillStyle = '#b4b3ae'; g.fillRect(0, 0, w, h);
        speck(g, w, h, 9000, ['#8d8c88', '#d8d6cf', '#9c9a95', '#efece4', '#77777a', '#a89c8e'], 2.4);
        g.fillStyle = 'rgba(70,72,76,0.5)'; g.fillRect(0, 0, w, 1.5); g.fillRect(0, 0, 1.5, h);
      }),
      lounge: paint(256, 256, (g, w, h) => {
        // Olive flecks on charcoal carpet tiles, independent of crowd placement.
        let state = 13;
        const noise = () => (state = state * 16807 % 2147483647) / 2147483647;
        g.fillStyle = '#635f5e'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 19000; i++) {
          const x = noise() * w, y = noise() * h;
          const patch = Math.sin(x * 0.15) + Math.cos(y * 0.15) + Math.sin((x + y) * 0.06);
          g.fillStyle = patch + noise() * 2 > 2 ? '#a49e6b' : noise() < 0.5 ? '#514f50' : '#77726c';
          g.fillRect(x, y, 1 + noise() * 2, 1 + noise() * 4);
        }
      }),
      carpet: paint(256, 256, (g, w, h) => {                 // 2 m tile, carpet squares of 0.5 m laid a quarter turn apart
        for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
          const k = 58 + rnd() * 14, x = c * 64, y = r * 64; g.fillStyle = `rgb(${k},${k + 17},${k + 32})`; g.fillRect(x, y, 64, 64);
          for (let i = 0; i < 32; i++) { g.fillStyle = `rgba(${rnd() < 0.18 ? '196,150,84' : rnd() < 0.5 ? '30,34,40' : '130,136,140'},${0.1 + rnd() * 0.3})`; if ((r + c) % 2) g.fillRect(x + i * 2, y, 1.3, 64); else g.fillRect(x, y + i * 2, 64, 1.3); }
        }
      }),
      panel: paint(256, 256, (g, w, h) => {                  // metal panels, 1.524 m, with their joints
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fbfbfb'); gr.addColorStop(1, '#ececec'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        speck(g, w, h, 900, ['#ffffff', '#e2e2e2'], 2);
        g.fillStyle = '#8b8d90'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); g.fillStyle = '#fff'; g.fillRect(0, 3, w, 1.5); g.fillRect(3, 0, 1.5, h);
      }),
      ceil: paint(256, 256, (g, w, h) => {                   // 2.4 m tile: a smooth ceiling with reveals
        g.fillStyle = '#f4f3ef'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#c4c3be'; g.fillRect(0, 0, w, 3); g.fillStyle = '#d8d7d2'; g.fillRect(0, 128, w, 1.5); g.fillRect(0, 0, 1.5, h);
        // Flush downlights and slotted air returns, baked into the repeating ceiling.
        g.fillStyle = '#83878a';
        for (let i = 0; i < 4; i++) g.fillRect(84, 182 + i * 4, 88, 2);
        for (const [r, ink] of [[12, '#b4b6b7'], [10, '#565962'], [8, '#fffef3']]) {
          g.fillStyle = ink; g.beginPath(); g.arc(128, 64, r, 0, 7); g.fill();
        }
      }),
      deck: paint(128, 128, (g, w, h) => {                   // ribbed steel deck, 1.2 m tile
        for (let i = 0; i < 8; i++) { const gr = g.createLinearGradient(i * 16, 0, i * 16 + 16, 0); gr.addColorStop(0, '#8f9294'); gr.addColorStop(0.5, '#c9cbcc'); gr.addColorStop(0.62, '#6f7274'); gr.addColorStop(1, '#a3a6a8'); g.fillStyle = gr; g.fillRect(i * 16, 0, 16, h); }
      }),
      wood: paint(512, 256, (g, w, h) => {                   // slatted oak, 2.4 x 1.2 m
        for (let i = 0; i < 16; i++) {
          const k = rnd() * 22, x = i * 32; g.fillStyle = `rgb(${206 + k},${172 + k * 0.8},${130 + k * 0.7})`; g.fillRect(x, 0, 30, h);
          for (let j = 0; j < 26; j++) { g.fillStyle = `rgba(120,82,46,${rnd() * 0.14})`; g.fillRect(x + rnd() * 29, 0, 0.7 + rnd(), h); }
          g.fillStyle = '#7a5b3e'; g.fillRect(x + 30, 0, 2, h);
        }
      }),
      brick: paint(256, 256, (g, w, h) => {
        g.fillStyle = '#b9ab9c'; g.fillRect(0, 0, w, h);
        for (let r = 0; r < 12; r++) for (let c = -1; c < 5; c++) { const k = rnd() * 40; g.fillStyle = `rgb(${142 + k},${84 + k * 0.7},${62 + k * 0.5})`; g.fillRect(c * 56 + (r % 2) * 28 + 2, r * 21.33 + 2, 52, 18); }
      }),
    };

    /* one sheet for every sign that never changes */
    const SW = 2048, SH = 3072, cells = {}, todo = [];
    let used = 0; const rows = [];                              // rows of about one height each, so little is wasted
    function sign(key, width, height, draw) {
      if (cells[key]) return key;
      // Keep distant gate directions and close-up reading material sharp.
      // Draw the other panels at 3/4 scale within the same 2048 × 3072 sheet.
      const scale = /^(way:|n[0-9]|ashop-books|ashop-news)/.test(key) ? 1 : 0.75;
      const w = Math.round(width * scale), h = Math.round(height * scale);
      let row = rows.find((q) => h <= q.h && h > q.h * 0.8 && q.x + w <= SW);
      if (!row) { row = { x: 0, y: used, h }; rows.push(row); used += h + 2; }
      cells[key] = [row.x / SW, 1 - (row.y + h) / SH, (row.x + w) / SW, 1 - row.y / SH];
      todo.push([row.x, row.y, w, h, (g) => {
        g.scale(w / width, h / height);
        draw(g, width, height);
      }]);
      row.x += w + 2;
      return key;
    }
    const YEL = '#f0b429', INK = '#17181b';
    const arrow = (g, x, y, r, turn) => { g.save(); g.translate(x, y); g.fillStyle = INK; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.rotate(turn); g.strokeStyle = YEL; g.lineWidth = r * 0.24; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, r * 0.55); g.lineTo(0, -r * 0.5); g.moveTo(-r * 0.42, -r * 0.08); g.lineTo(0, -r * 0.52); g.lineTo(r * 0.42, -r * 0.08); g.stroke(); g.restore(); };
    const wayfind = (text, sub) => sign('way:' + text + sub, 406, 82, (g, w, h) => {
      g.scale(0.8, 0.8); w /= 0.8; h /= 0.8;
      g.fillStyle = YEL; g.fillRect(0, 0, w, h); arrow(g, 50, h / 2, 32, 0); arrow(g, w - 50, h / 2, 32, 0);
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${sub ? 42 : 48}px ${FONT}`; g.fillText(text, w / 2, sub ? 38 : h / 2 + 3);
      if (sub) { g.font = `500 22px ${FONT}`; g.fillText(sub, w / 2, 77); }
    });
    const number = (ref) => sign('n' + ref, 126, 126, (g, w, h) => {
      g.fillStyle = Number(ref) <= 12 ? '#191921' : '#383952'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 78px ${FONT}`; g.fillText(ref, w / 2, h / 2 + 5);
    });
    const shopSign = (name, bg, fg, font, design) => sign('s' + name, 404, 90, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      // The pale fascia over the bar is distinct from the black projecting sign.
      if (name === 'Second Bar + Kitchen') {
        g.fillStyle = '#b5ac9f'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#fffefa'; g.shadowColor = '#574e45'; g.shadowBlur = 3; g.shadowOffsetY = 2;
        g.font = 'bold 49px ' + FONT; g.fillText('S E C O N D', w / 2, 31, 268);
        g.font = 'bold 19px ' + FONT; g.fillText('B A R   +   K I T C H E N', w / 2, 68, 248);
        return;
      }
      // Central hall landmarks. Keep the same atlas cells for aisle and end signs.
      if (design === 'lattice') {
        g.fillStyle = '#202839'; g.fillRect(0, 0, w, h);
        g.font = 'bold 46px Georgia'; g.fillStyle = '#ffedbe';
        g.fillText('A u s t i n  ★  A r t i c l e', w / 2, 46, w - 26);
        return;
      }
      if (/^(greens|citrus|lounge|checks)$/.test(design)) {
        g.fillStyle = '#fffaf1'; g.fillRect(0, 0, w, h);
        const [left, right, split, a, b, sub] = {
          greens: ['MAD', 'greens', 169, '#653885', '#73aa23', 'EAT BETTER'],
          citrus: ['Juice', 'Land', 215, '#ed7827', '#ea7021', 'JUICE BAR'],
          lounge: ['departure', 'lounge', 238, '#db6619', '#262536', 'BREWS, WINES & PROVISIONS'],
          checks: ['Berry', 'Austin', 195, '#cb267c', '#b17b04', 'YOGURT • SMOOTHIES • BOWLS'],
        }[design];
        g.font = (design === 'lounge' ? '42px ' : 'bold 55px ') + FONT;
        g.textAlign = 'right'; g.fillStyle = a; g.fillText(left, split - 3, 33, split - 20);
        g.textAlign = 'left'; g.fillStyle = b; g.fillText(right, split + 3, 33, w - split - 20);
        g.textAlign = 'center'; g.font = 'bold 17px ' + FONT; g.fillStyle = '#292935';
        g.fillText(sub, w / 2, 73, w - 24);
        return;
      }
      const neon = /blues|drafts|scoops|diner/.test(design);
      const title = design === 'truss' ? 'BOOK   PEOPLE' : /diamonds|sports|dots|maple|gold|duty|lattice|roaster/.test(design) ? name.toUpperCase() : name;
      let px = design === 'blues' ? 48 : 54;
      do { g.font = font.replace('$', px); px -= 2; } while (px > 20 && g.measureText(title).width > w - 30);
      if (design === 'blues') {
        g.fillStyle = '#fff4dc'; g.fillRect(18, 61, w - 36, 24);
        g.save(); g.fillStyle = '#cf321c'; g.font = 'bold 17px ' + FONT;
        g.fillText('H O M E   O F   T H E   B L U E S', w / 2, 74); g.restore();
      }
      if (neon) {
        g.shadowBlur = 10; g.shadowColor = fg; g.strokeStyle = fg; g.lineWidth = 4;
        g.strokeText(title, w / 2, design === 'blues' ? 31 : 49);
        g.fillStyle = '#fffafa';
      }
      if (design === 'truss') {
        g.strokeStyle = fg; g.lineWidth = 4.5; g.strokeText(title, w / 2, 49); g.fillStyle = '#f2f2ff';
      }
      g.fillText(title, w / 2, design === 'blues' ? 31 : 49);
    });
    const art = (key, w, h, draw) => sign('a' + key, w, h, draw);

    /* ------------------------------------------------------------ materials */
    const U = {
      uDay: { value: new THREE.Color(0.8, 0.85, 1) }, uLamp: { value: new THREE.Color(1, 0.9, 0.76) }, uSun: { value: new THREE.Color(0, 0, 0) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uOpen: { value: null }, uGlow: { value: 1 },
      uMirror: { value: null }, uMirrorM: { value: new THREE.Matrix4() }, uFoot: { value: null }, uSky: { value: new THREE.Color(1, 1, 1) },
    };
    const mirrored = !lite && !o.software;
    function material(kind, opts = {}) {
      const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, ...opts });
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, U);
        const person = kind === 'person';
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
          attribute vec2 lit; varying vec3 vW; varying vec3 vN; varying vec2 vLit; ${person ? 'attribute vec3 iTop, iLeg, iSkin, iHair, iCase;' : ''}`)
          .replace('#include <color_vertex>', '#include <color_vertex>' + (person ? `
          float part = floor( color.r * 8.0 + 0.5 );
          vColor.rgb = ( part < 1.5 ? iTop : part < 2.5 ? iLeg : part < 3.5 ? iSkin : part < 4.5 ? iHair : part > 5.5 ? iCase : vec3( 0.09, 0.09, 0.1 ) ) * color.g;` : ''))
          .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 wp = vec4( transformed, 1.0 ); vec3 wn = normal;
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp; wn = mat3( instanceMatrix ) * wn;
          #endif
          vW = wp.xyz; vN = wn; vLit = lit;`);
        const floor = kind === 'floor';
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>' + SHADE + `
          uniform float uGlow; uniform sampler2D uFoot, uMirror; uniform mat4 uMirrorM; uniform vec3 uSky;`)
          .replace('#include <color_fragment>', '#include <color_fragment>' + (kind === 'glow' ? `
            diffuseColor.rgb *= uGlow;` : `
            vec3 N = normalize( vN ); ${opts.side === THREE.DoubleSide ? 'if ( ! gl_FrontFacing ) N = - N;' : ''}
            vec3 light = vLit.x * uDay + vLit.y * uLamp;
            float facing = dot( N, uSunDir );
            if ( vW.y >= 4.1 && facing > 0.0 && uSun.r > 0.001 ) light += uSun * facing * openTo( vW + N * 0.03, uSunDir, 0.006 );
            ${floor || kind === 'carpet' ? `
            float foot = texture2D( uFoot, vec2( ( vW.x + 880.0 ) / 880.0, ( vW.z + 66.0 ) / 104.0 ) ).r; light *= foot;` : ''}
            ${floor ? `
            // Cross bands in the terrazzo, with dark inlays at each end.
            // Follow the turn of the eastern concourse and soften distant edges.
            vec2 local = vW.x < ${JOIN.toFixed(1)} ? vW.xz : mat2(
              ${P.L(1, 0).map((x,i) => (x - P.L(0,0)[i]).toFixed(6)).join(', ')},
              ${P.L(0, 1).map((x,i) => (x - P.L(0,0)[i]).toFixed(6)).join(', ')}
            ) * (vW.xz - vec2(${extO.o.map(x => x.toFixed(4)).join(', ')}));
            float across = abs(fract(local.x / 9.144 + 0.5) - 0.5) * 9.144;
            float aa = clamp(fwidth(local.x), 0.01, 0.5);
            float band = 1.0 - smoothstep(0.35-aa, 0.35+aa, across);
            float inset = (1.0 - smoothstep(0.14-aa, 0.14+aa, across)) *
                smoothstep(1.5, 1.56, mod(local.y, 6.0)) * (1.0-smoothstep(4.48, 4.54, mod(local.y, 6.0)));
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.49, 0.46, 0.42), band) * (1.0 - 0.8 * inset);` : ''}
            diffuseColor.rgb *= light;
            ${floor ? `
            vec3 view = normalize( vW - cameraPosition ); float graze = 1.0 - clamp( - view.y, 0.0, 1.0 );
            float shine = 0.05 + 0.5 * graze * graze * graze * graze;
            vec3 up = vec3( view.x, - view.y, view.z );
            ${mirrored ? `
            vec4 mp = uMirrorM * vec4( vW, 1.0 ); vec2 muv = mp.xy / mp.w;
            vec2 jit = ( sampledDiffuseColor.rg - 0.45 ) * 0.006;
            vec3 seen = texture2D( uMirror, muv + jit, 1.4 ).rgb * 0.62 + texture2D( uMirror, muv + vec2( 0.0, 0.006 ), 3.6 ).rgb * 0.38;` : `
            vec3 seen = uSky * openTo( vW, up, 0.03 ) + vLit.y * uLamp * 0.5;`}
            diffuseColor.rgb = mix( diffuseColor.rgb, min( seen, vec3( 3.0 ) ), shine );` : ''}
            ${kind === 'gloss' ? `
            vec3 v2 = normalize( vW - cameraPosition ), r2 = reflect( v2, N ); float f2 = pow( 1.0 - abs( dot( v2, N ) ), 4.0 );
            diffuseColor.rgb += ( 0.03 + 0.3 * f2 ) * ( uSky * openTo( vW, r2, 0.08 ) * 0.8 + uLamp * 0.25 );` : ''}`));
      };
      m.customProgramCacheKey = () => 'inside-' + kind + (mirrored ? 'm' : '') + (opts.side || 0);
      return m;
    }
    const M = {
      tile: material('gloss', { map: T.terrazzo }), lounge: material('matte', { map: T.lounge }),
      floor: material('floor', { map: T.terrazzo }), carpet: material('carpet', { map: T.carpet }),
      panel: material('gloss', { map: T.panel }), ceil: material('matte', { map: T.ceil }), deck: material('matte', { map: T.deck }),
      wood: material('matte', { map: T.wood }), brick: material('matte', { map: T.brick }),
      plain: material('matte'), gloss: material('gloss'), sign: material('glow'), glow: material('glow'), seat: material('gloss'), person: material('person'),
      screen: material('glow'), board: material('glow'),
    };
    // Where two finishes end on one plane, the wall panel shows, then wood, then ceiling.
    [M.wood, M.ceil].forEach((m, i) => { m.polygonOffset = true; m.polygonOffsetFactor = m.polygonOffsetUnits = (i + 1) / 2; });
    const TILE = { tile: 0.6, lounge: 2.4, floor: 3, carpet: 2, panel: 1.524, ceil: 2.4, deck: 1.2, wood: 2.4, brick: 1.4 };

    /* ------------------------------------------------------------ the light at a point: [sky, lamps] */
    const panes = [];
    const addPane = (cx, cy, cz, nx, nz, area) => panes.push([cx, cy, cz, nx, nz, area]);
    let shelves = null;
    function bucket() { shelves = new Map(); for (const p of panes) for (let k = Math.floor((p[0] - 34) / 8); k <= Math.floor((p[0] + 34) / 8); k++) { if (!shelves.has(k)) shelves.set(k, []); shelves.get(k).push(p); } }
    function lightAt(x, y, z, nx, ny, nz, out) {
      if (y < FLOOR - 0.26) {
        out[0] = 0.045;
        out[1] = (ny < -0.5 ? 0.82 : 1.08) * Math.min(1, 0.76 + 0.22 * (y - P.lowerGate.room.floor));
        return out;
      }
      let sky = 0;
      for (const [cx, cy, cz, mx, mz, area] of shelves.get(Math.floor(x / 8)) || []) {
        const dx = x - cx, dy = y - cy, dz = z - cz, d2 = dx * dx + dy * dy + dz * dz + 0.3, d = Math.sqrt(d2);
        const from = (dx * mx + dz * mz) / d; if (from <= 0) continue;
        const face = -(dx * nx + dy * ny + dz * nz) / d;
        sky += (area * from * Math.max(0.04, face * 0.92 + 0.08)) / (3.2 * d2 + area);
      }
      sky = 0.035 + 0.95 * sky / (1 + 0.55 * sky);
      let lamp = ny > 0.5 ? 0.5 : ny < -0.5 ? 0.3 : 0.36;
      const h = y - FLOOR;
      if (Math.abs(ny) < 0.5) lamp *= 0.72 + 0.28 * Math.min(1, h / 1.2);        // walls darken toward the floor
      if (h > 7) lamp *= Math.max(0.45, 1 - (h - 7) * 0.045);
      lamp *= 0.92 + 0.08 * Math.sin(x * 0.52) * Math.sin(z * 0.61);
      out[0] = sky; out[1] = lamp;
      return out;
    }

    /* ------------------------------------------------------------ geometry, gathered by material and by part of the building */
    const bins = {}, zoneOf = (x) => (x < -690 ? 0 : x < -585 ? 1 : x < -455 ? 2 : x < SEAM ? 3 : x < JOIN ? 4 : 5);
    let tint = [1, 1, 1];
    const color = (hex) => { const c = new THREE.Color(hex); tint = [c.r, c.g, c.b]; };
    const bin = (name, x) => { const k = name + '|' + zoneOf(x); return bins[k] || (bins[k] = { name, p: [], n: [], u: [], c: [], i: [] }); };
    function quad(name, a, b, c, d, uv, n) {   // counterclockwise from its front
      if (!n) { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l); }
      const g = bin(name, (a[0] + c[0]) / 2), k = g.p.length / 3; uv = uv || [0, 0, 1, 1];
      g.p.push(...a, ...b, ...c, ...d); g.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
      for (let q = 0; q < 4; q++) { g.n.push(...n); g.c.push(...tint); }
      g.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    /** an upright face from p to q (seen with p on the left), split so the light has corners to sit on */
    function face(name, p, q, y0, y1, step = 4) {
      if (y1 - y0 < 0.01) return;
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]), nu = Math.max(1, Math.ceil(len / step)), nv = Math.max(1, Math.ceil((y1 - y0) / 3)), s = TILE[name] || 1;
      const at = (f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = at(i / nu), b = at((i + 1) / nu), l0 = y0 + ((y1 - y0) * j) / nv, l1 = y0 + ((y1 - y0) * (j + 1)) / nv;
        quad(name, [a[0], l0, a[1]], [b[0], l0, b[1]], [b[0], l1, b[1]], [a[0], l1, a[1]], [(i / nu) * len / s, l0 / s, ((i + 1) / nu) * len / s, l1 / s]);
      }
    }
    /** a face along a wall of the plan, looking into the building */
    const inner = (w, s0, s1, y0, y1, name, off = 0) => {
      const at = (s) => [w.a[0] + w.t[0] * s + w.n[0] * off, w.a[1] + w.t[1] * s + w.n[1] * off];
      const right = w.t[1] * w.n[0] - w.t[0] * w.n[1];   // which way round the wall was drawn
      if (right > 0) face(name, at(s1), at(s0), y0, y1); else face(name, at(s0), at(s1), y0, y1);
    };
    /** level ground or ceiling between two curves over x */
    function sheet(name, xs, f0, f1, y, down, depth = 3.2) {
      const s = TILE[name] || 1;
      for (let i = 1; i < xs.length; i++) {
        const a = xs[i - 1], b = xs[i], a0 = f0(a, 1), a1 = f1(a, 1), b0 = f0(b, -1), b1 = f1(b, -1), n = Math.max(1, Math.ceil(Math.max(a1 - a0, b1 - b0) / depth));
        if (a1 - a0 < 0.02 && b1 - b0 < 0.02) continue;
        for (let j = 0; j < n; j++) {
          const za0 = a0 + ((a1 - a0) * j) / n, za1 = a0 + ((a1 - a0) * (j + 1)) / n, zb0 = b0 + ((b1 - b0) * j) / n, zb1 = b0 + ((b1 - b0) * (j + 1)) / n;
          const g = bin(name, (a + b) / 2), k = g.p.length / 3, ny = down ? -1 : 1;
          for (const [x, z] of [[a, za0], [b, zb0], [b, zb1], [a, za1]]) { g.p.push(x, y, z); g.n.push(0, ny, 0); g.c.push(...tint); g.u.push(x / s, z / s); }
          if (down) g.i.push(k, k + 1, k + 2, k, k + 2, k + 3); else g.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
        }
      }
    }
    /** the same in the expansion's frame */
    function slab(name, u0, u1, v0, v1, y, down, step = 4) {
      const s = TILE[name] || 1, nu = Math.max(1, Math.ceil((u1 - u0) / step)), nv = Math.max(1, Math.ceil((v1 - v0) / step));
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = u0 + ((u1 - u0) * i) / nu, b = u0 + ((u1 - u0) * (i + 1)) / nu, c = v0 + ((v1 - v0) * j) / nv, d = v0 + ((v1 - v0) * (j + 1)) / nv;
        const g = bin(name, E(a, c)[0]), k = g.p.length / 3, ny = down ? -1 : 1;
        for (const [u, v] of [[a, c], [b, c], [b, d], [a, d]]) { const p = E(u, v); g.p.push(p[0], y, p[1]); g.n.push(0, ny, 0); g.c.push(...tint); g.u.push(u / s, v / s); }
        if (down) g.i.push(k, k + 1, k + 2, k, k + 2, k + 3); else g.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
    }
    const stations = (x0, x1, extra = [], step = 5) => { const s = new Set([x0, x1]); for (let x = Math.ceil(x0 / step) * step; x < x1; x += step) s.add(x); for (const x of extra) if (x > x0 && x < x1) s.add(x); return [...s].sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 0.05); };
    /** a box turned by `a` (its width runs along [cos a, -sin a]). faces: which to draw, 'a' for all but the underside */
    function box(name, x, z, a, w, d, y0, y1, opt = {}) {
      const c = Math.cos(a), s = Math.sin(a), hw = w / 2, hd = d / 2, t = TILE[name] || 1, q = (u, v) => [x + u * c + v * s, z - u * s + v * c];
      const A = q(-hw, hd), B = q(hw, hd), C = q(hw, -hd), D = q(-hw, -hd);
      for (const [p, r, l] of [[A, B, w], [B, C, d], [C, D, w], [D, A, d]]) quad(name, [p[0], y0, p[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [p[0], y1, p[1]], [0, y0 / t, l / t, y1 / t]);
      if (!opt.noTop) quad(name, [A[0], y1, A[1]], [B[0], y1, B[1]], [C[0], y1, C[1]], [D[0], y1, D[1]], [0, 0, w / t, d / t], [0, 1, 0]);
      if (opt.bottom) quad(name, [D[0], y0, D[1]], [C[0], y0, C[1]], [B[0], y0, B[1]], [A[0], y0, A[1]], [0, 0, w / t, d / t], [0, -1, 0]);
    }
    /** a round bar between two points */
    function pipe(name, a, b, r, n = 6, r2 = r) {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, e = d.map((v) => v / l), h = Math.abs(e[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let s = [e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]]; const sl = Math.hypot(...s); s = s.map((v) => v / sl);
      const t = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], g = bin(name, (a[0] + b[0]) / 2), k = g.p.length / 3;
      for (let i = 0; i <= n; i++) {
        const q = (i / n) * Math.PI * 2, m = [0, 1, 2].map((v) => s[v] * Math.cos(q) + t[v] * Math.sin(q));
        for (const [p, R] of [[a, r], [b, r2]]) { g.p.push(p[0] + m[0] * R, p[1] + m[1] * R, p[2] + m[2] * R); g.n.push(...m); g.c.push(...tint); g.u.push(i / n, R === r ? 0 : 1); }
        if (i < n) { const j = k + i * 2; g.i.push(j, j + 2, j + 1, j + 1, j + 2, j + 3); }
      }
    }
    /** a ring swept round a center from a profile of [radius, height] points, seen from outside or below */
    function lathe(name, cx, cz, prof, n = 40, a0 = 0, a1 = Math.PI * 2) {
      const g = bin(name, cx);
      for (let j = 1; j < prof.length; j++) {
        const [r0, y0] = prof[j - 1], [r1, y1] = prof[j], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l, k = g.p.length / 3, t = TILE[name] || 1;
        for (let i = 0; i <= n; i++) {
          const q = a0 + ((a1 - a0) * i) / n, c = Math.cos(q), s = Math.sin(q);
          for (const [r, y, v] of [[r0, y0, 0], [r1, y1, l]]) { g.p.push(cx + c * r, y, cz + s * r); g.n.push(c * nr, ny, s * nr); g.c.push(...tint); g.u.push((q * Math.max(r0, r1)) / t, v / t); }
          if (i < n) { const m = k + i * 2; g.i.push(m, m + 1, m + 2, m + 1, m + 3, m + 2); }
        }
      }
    }
    const disc = (name, x, y, z, r, n = 14) => { const g = bin(name, x), k = g.p.length / 3; g.p.push(x, y, z); g.n.push(0, 1, 0); g.c.push(...tint); g.u.push(0.5, 0.5); for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; g.p.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r); g.n.push(0, 1, 0); g.c.push(...tint); g.u.push(0.5, 0.5); if (i < n) g.i.push(k, k + 2 + i, k + 1 + i); } };
    /** a picture from the sign sheet on an upright plane centered at x, z, facing [nx, nz] */
    function show(name, uv, x, y, z, nx, nz, w, h) {
      const l = Math.hypot(nx, nz) || 1, sx2 = (nz / l) * (w / 2), sz2 = (-nx / l) * (w / 2);
      const keep = tint; tint = [1, 1, 1];
      quad(name, [x - sx2, y, z - sz2], [x + sx2, y, z + sz2], [x + sx2, y + h, z + sz2], [x - sx2, y + h, z - sz2], uv, [nx / l, 0, nz / l]);
      tint = keep;
    }

    /* ============================================================ THE SHELL */
    const uh = (f) => (x, side) => f(x + (side || 0) * 0.02);
    const breaks = [end.south[0][0], P.outline.end.south[P.outline.end.south.length - 1][0], end.x1, -820.4, TIP[0], -584.3, SEAM, -300, -273.4, -260.5, ...west.spines.flat(),
      ...[P.outline.hall.out, P.outline.hall.arc, P.outline.hall.shops, west.south, west.north, P.outline.old.bay, P.outline.old.bayWest].flat().map((p) => p[0]), -268.9, -266.3, -263.7, -262.7, -262.1];
    const zones = [];
    const zS = uh(P.southEdge), zN0 = uh(P.northEdge);
    const all = stations(-871, JOIN, breaks);
    color('#ffffff');
    // Stop the terrazzo at the four edges of the Gate 13 escalator well.
    const well = P.lowerGate, left = well.x - well.length / 2, right = well.x + well.length / 2;
    sheet('floor', [...all.filter(x => x < left), left], zN0, zS, FLOOR);
    const span = [left, ...all.filter(x => x > left && x < right), right];
    sheet('floor', span, zN0, () => well.z - well.width / 2, FLOOR);
    sheet('floor', span, () => well.z + well.width / 2, zS, FLOOR);
    sheet('floor', [right, ...all.filter(x => x > right)], zN0, zS, FLOOR);
    slab('floor', pod.u0 - 0.6, pod.u1, -pod.v, pod.v, FLOOR);
    for (const [list, v0, v1] of [[extO.north, extO.nodeN, -pod.v], [extO.south, pod.v, extO.nodeS]]) for (const [a, b] of list) slab('floor', a, b, v0, v1, FLOOR);
    /* carpet by the windows, where people wait */
    const CY = FLOOR + 0.012, seams = [];
    const clip = (f, lo, hi) => (x, s) => Math.max(lo(x, s), Math.min(hi(x, s), f(x, s)));
    const rug = (x0, x1, f0, f1) => { sheet('carpet', stations(x0, x1, breaks), clip(f0, zN0, zS), clip(f1, zN0, zS), CY); };
    rug(-870.9, -820.4, zN0, () => -28.6); rug(-869.4, -819.3, () => 3, zS);
    // The long west aisle narrows between banks of seats beyond Gate 28.
    color('#b7b2ad');
    rug(-813, -758, zN0, () => -24.55); rug(-813, -758, () => -16.95, zS);
    color('#ffffff');
    rug(-758, -606, zN0, () => -28); rug(-758, -602, () => -13.6, zS);
    rug(-588, SEAM - 0.5, (x) => P.zA(x) + 1.2, zS);
    rug(SEAM + 0.5, JOIN - 1, (x) => P.upper(x) - 4.2, zS);
    slab('carpet', -82, pod.u1 - 0.1, 10.2, pod.v, CY); slab('carpet', -82, pod.u1 - 0.1, -pod.v, -10.2, CY); slab('carpet', 73, pod.u1 - 0.1, -10.2, 10.2, CY);
    for (const [list, v0, v1] of [[extO.north, extO.nodeN, -pod.v], [extO.south, pod.v, extO.nodeS]]) for (const [a, b] of list) slab('carpet', a, b, v0, v1, CY);

    /* walls and panes */
    const glassAt = [];
    const pane = (a, b, y0, y1, n) => {
      glassAt.push([a, b, y0, y1, n]);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(len / 5));
      for (let i = 0; i < k; i++) { const f = (i + 0.5) / k; addPane(a[0] + (b[0] - a[0]) * f, (y0 + y1) / 2, a[1] + (b[1] - a[1]) * f, n[0], n[1], (len / k) * (y1 - y0)); }
    };
    for (const w of P.walls) {
      const at = (s) => [w.a[0] + w.t[0] * s, w.a[1] + w.t[1] * s];
      const skin = w.kind === 'shops' ? 'wood' : 'panel', y1 = w.top;
      color(w.kind === 'shops' ? '#d9d3ca' : w.zone === 'east' ? '#e9e8e4' : '#b9bdc1');
      // cut the panes round the doors
      const cuts = (w.doors || []).map((s) => [s - 1.95, s + 1.95]);
      let spans = w.win.map((q) => q.slice());
      const low = [];
      for (const [d0, d1] of cuts) spans = spans.flatMap(([s0, s1, a, b]) => { if (s1 <= d0 || s0 >= d1) return [[s0, s1, a, b]]; const r = []; if (d0 - s0 > 0.2) r.push([s0, d0, a, b]); if (s1 - d1 > 0.2) r.push([d1, s1, a, b]); if (b > 7.7) r.push([Math.max(s0, d0), Math.min(s1, d1), 7.5, b]); return r; });
      spans.sort((a, b) => a[0] - b[0]);
      let s = 0;
      for (const [s0, s1, a, b] of spans) {
        if (s0 - s > 0.01) inner(w, s, s0, FLOOR, y1, skin);
        inner(w, s0, s1, FLOOR, a, skin); inner(w, s0, s1, b, y1, skin);
        pane(at(s0), at(s1), a, b, w.n);
        s = Math.max(s, s1);
      }
      if (w.len - s > 0.01) inner(w, s, w.len, FLOOR, y1, skin);
      if (w.kind !== 'shops') { color('#5b5f64'); inner(w, 0, w.len, FLOOR, FLOOR + 0.14, 'plain', 0.03); }
    }

    /* ceilings. The low one runs over the seats; the wells rise above it to the roof with glass in their sides. */
    const lampRow = (x0, z0, x1, z1, y, w = 0.16) => { const l = Math.hypot(x1 - x0, z1 - z0) || 1, sx3 = (-(z1 - z0) / l) * w / 2, sz3 = ((x1 - x0) / l) * w / 2, keep = tint; color('#fff1d8'); const g = [[x0 - sx3, y, z0 - sz3], [x1 - sx3, y, z1 - sz3], [x1 + sx3, y, z1 + sz3], [x0 + sx3, y, z0 + sz3]]; quad('glow', g[0], g[1], g[2], g[3], null, [0, -1, 0]); quad('glow', g[3], g[2], g[1], g[0], null, [0, -1, 0]); tint = keep; };
    color('#ffffff');
    const low = (x0, x1, f0, f1, y = LOW) => sheet('ceil', stations(x0, x1, breaks), f0, f1, y, true);
    low(-871, end.x1, zN0, () => end.z0); low(-871, end.x1, () => end.z1, zS);
    const [sz0, sz1] = west.sz, spines = west.spines;
    { let x = end.x1; for (const [a, b] of spines) { if (a - x > 0.1) low(x, a, zN0, zS); low(a, b, zN0, () => sz0); low(a, b, () => sz1, zS); x = b; } low(x, TIP[0], zN0, zS); }
    low(TIP[0], SEAM, zN0, (x) => Math.max(P.northEdge(x), P.zN(x))); low(TIP[0], SEAM, (x) => P.zA(x), zS);
    low(SEAM, JOIN, uh(P.upper), zS, 8.4);
    slab('ceil', pod.u0 - 0.6, nave.u0, -pod.v, pod.v, LOW, true); slab('ceil', nave.u1, pod.u1, -pod.v, pod.v, LOW, true);
    slab('ceil', nave.u0, nave.u1, -pod.v, -nave.v, LOW, true); slab('ceil', nave.u0, nave.u1, nave.v, pod.v, LOW, true);
    for (const [list, v0, v1, vp] of [[extO.north, extO.nodeN, -pod.v, -pod.v], [extO.south, pod.v, extO.nodeS, pod.v]]) for (const [a, b] of list) {
      slab('ceil', a, b, v0, v1, 11.2, true); color('#e9e8e4');
      if (vp < 0) face('panel', E(b, vp), E(a, vp), LOW, 11.2); else face('panel', E(a, vp), E(b, vp), LOW, 11.2);
      color('#ffffff');
    }
    /** the side of a well along a line: fascia, glass from g0 to g1, and what is left above. The inside is on the side of n. */
    function side(a, b, y0, g0, g1, top, n, o2 = {}) {
      const flip = (b[0] - a[0]) * n[1] - (b[1] - a[1]) * n[0] < 0, p = flip ? b : a, q = flip ? a : b;
      face(o2.skin || 'panel', p, q, y0, g0); face(o2.skin || 'panel', p, q, g1, top);
      if (g1 > g0) { if (o2.panes) { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); let s = 0; const at = (d) => [a[0] + ((b[0] - a[0]) * d) / len, a[1] + ((b[1] - a[1]) * d) / len]; const put = (s0, s1) => { const u = at(s0), v = at(s1); face('panel', flip ? v : u, flip ? u : v, g0, g1); }; for (const [s0, s1] of o2.panes) { if (s0 > s) put(s, s0); pane(at(s0), at(s1), g0, g1, n); s = s1; } if (len > s) put(s, len); } else pane(a, b, g0, g1, n); }
    }
    const run = (rows, x0, x1) => P.within(rows.slice().sort((a, b) => a[0] - b[0]), x0, x1);
    color('#d5d8da');
    side([end.x0, end.z0], [end.x0, end.z1], LOW, LOW, H.end - 0.3, H.end, [1, 0]);
    side([end.x0, end.z0], [end.x1, end.z0], LOW, 13.2, H.end - 0.3, H.end, [0, 1]); side([end.x0, end.z1], [end.x1, end.z1], LOW, 13.2, H.end - 0.3, H.end, [0, -1]);
    side([end.x1, end.z0], [end.x1, end.z1], LOW, H.end, H.end, H.end, [-1, 0]);
    color('#ffffff'); sheet('ceil', stations(end.x0, end.x1), () => end.z0, () => end.z1, H.end, true);
    for (const [a, b] of spines) {
      color('#eceae4');
      side([a, sz0], [b, sz0], LOW, tops.west + 0.9, H.spine - 0.3, H.spine, [0, 1]); side([a, sz1], [b, sz1], LOW, tops.west + 0.9, H.spine - 0.3, H.spine, [0, -1]);
      side([a, sz0], [a, sz1], LOW, H.spine, H.spine, H.spine, [1, 0]); side([b, sz0], [b, sz1], LOW, H.spine, H.spine, H.spine, [-1, 0]);
      color('#ffffff'); sheet('ceil', stations(a, b), () => sz0, () => sz1, H.spine, true);
    }
    /* the great hall */
    const HTOP = H.hall;
    // Tall, two-sided banners hung from the truss bays. Original dusk skyline.
    const banner = art('skyline', 244, 512, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#102646'); sky.addColorStop(0.53, '#b04952'); sky.addColorStop(0.78, '#ffba56');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffda83'; g.beginPath(); g.arc(167, 305, 52, 0, 7); g.fill();
      g.fillStyle = '#112442';
      for (const [x, y, width] of [[0, 342, 44], [39, 291, 24], [61, 354, 40], [92, 254, 31], [104, 221, 5], [121, 320, 28], [148, 376, 55], [194, 330, 50]]) {
        g.fillRect(x, y, width, h - y);
      }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'italic 42px Georgia, serif';
      g.fillText('Welcome to', w / 2, 85);
      g.font = 'bold 55px ' + FONT; g.fillText('AUSTIN', w / 2, 150);
      g.font = 'bold 24px ' + FONT; g.fillText('T E X A S', w / 2, 465);
    });
    {
      const arc = run(P.outline.hall.arc, TIP[0], SEAM), nor = run(P.outline.hall.north, TIP[0], SEAM);
      color('#767b82');
      for (let i = 1; i < arc.length; i++) {
        const a = arc[i - 1], b = arc[i];
        side(a, b, LOW, tops.strip + 0.8, HTOP - 0.6, HTOP, [0, -1]);
        // Follow the curved clerestory with the red fascia and its silver lip.
        const edge = ([x, z]) => [x, z - 0.15];
        color('#ac372d'); face('plain', edge(b), edge(a), LOW - 0.18, LOW + 0.42);
        color('#d1d4d6'); face('plain', edge(b), edge(a), LOW - 0.24, LOW - 0.18);
        color('#767b82');
      }
      color('#dedad2'); for (let i = 1; i < nor.length; i++) side(nor[i - 1], nor[i], LOW, tops.link + 0.8, HTOP - 0.6, HTOP, [0, 1]); color('#767b82');
      side([SEAM, -17], [SEAM, P.zA(SEAM)], H.old, tops.old + 1.4, HTOP - 0.6, HTOP, [-1, 0]);
      face('panel', [SEAM, 12.6], [SEAM, P.zA(SEAM)], 8.4, LOW);   // where the lower old concourse begins
      color('#8d9298'); sheet('deck', stations(TIP[0], SEAM, breaks), P.zN, P.zA, HTOP, true, 6);
      color('#565b61');                                             // pipe trusses across the hall and the lines that tie them
      const tied = [0.2, 0.5, 0.8];
      let last = null;
      for (let x = -588, bay = 0; x < SEAM - 1; x += 9.6, bay++) {
        const z0 = P.zN(x), z1 = P.zA(x), n = Math.max(2, Math.round((z1 - z0) / 3.2)), hi = HTOP - 0.35, lo = HTOP - 2.9;
        if (z1 - z0 < 3) continue;
        pipe('plain', [x, hi, z0], [x, hi, z1], 0.1); pipe('plain', [x, lo, z0], [x, lo, z1], 0.1);
        for (let k = 0; k < n; k++) { const a = z0 + ((z1 - z0) * k) / n, b = z0 + ((z1 - z0) * (k + 1)) / n, m = (a + b) / 2; pipe('plain', [x, lo, a], [x, hi, m], 0.055, 5); pipe('plain', [x, hi, m], [x, lo, b], 0.055, 5); }
        const now = tied.map((f) => [x, z0 + (z1 - z0) * f]);
        if (last) for (let k = 0; k < tied.length; k++) { pipe('plain', [last[k][0], lo, last[k][1]], [now[k][0], lo, now[k][1]], 0.05, 5); pipe('plain', [last[k][0], hi, last[k][1]], [now[k][0], lo, now[k][1]], 0.035, 4); }
        last = now;
        if (bay % 5 === 2 && z1 - z0 > 18) {
          const z = z1 - 5;
          for (const s of [-1, 1]) show('board', cells[banner], x, lo - 5.8, z, s, 0, 2.75, 5.8);
          color('#353d46'); pipe('plain', [x, lo - 5.8, z - 1.42], [x, lo - 5.8, z + 1.42], 0.04, 4);
          color('#565b61');
        }
        for (const f of tied) {
          const z = z0 + (z1 - z0) * f, y = lo - 1.25;
          pipe('plain', [x, lo, z], [x, y, z], 0.026, 4);
          color('#c4c7ca'); lathe('plain', x, z, [[0.51, y - 0.32], [0.15, y]], 8);
          color('#fff3d9'); lathe('glow', x, z, [[0, y - 0.45], [0.51, y - 0.32]], 8);
          color('#565b61');
        }
      }
    }
    /* the old concourse */
    {
      const tall = H.old > 13;                                    // a clerestory over the seats, or only a slot under a low roof
      const inside = [...run(P.outline.old.southWest, SEAM, -300), ...run(P.outline.old.south, -300, JOIN).slice(1)];
      color('#d9dadb');
      for (let i = 1; i < inside.length; i++) {
        const a = inside[i - 1], b = inside[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 9.144)), m = len / n;
        side(a, b, H.bay, tall ? 10.8 : 10.25, tall ? H.old - 0.4 : H.old, H.old, [0, -1], { panes: Array.from({ length: n }, (_, k) => [k * m + 0.7, (k + 1) * m - 0.7]) });
      }
      side([SEAM, -17], [SEAM, 12.6], LOW, H.old, H.old, H.old, [1, 0]);
      const back = L2(JOIN, -47)[1], fore = L2(JOIN, P.southEdge(JOIN - 0.1))[1];
      face('panel', E(pod.u0, fore), E(pod.u0, back), LOW, H.old);
      color('#ffffff'); sheet('ceil', stations(SEAM, JOIN, breaks), zN0, uh(P.upper), H.old, true);
      for (const w of P.walls) if (tall && w.zone === 'old' && w.top > 13 && w.len > 60) for (let k = 0; k < 8; k++) { const s = w.len - (4 + k * 9.4); const p = [w.a[0] + w.t[0] * s, w.a[1] + w.t[1] * s], q = [p[0] - w.t[0] * 6.5, p[1] - w.t[1] * 6.5]; addPane((p[0] + q[0]) / 2, 12.9, p[1], w.n[0], w.n[1], 22); }
    }
    function L2(x, z) { return P.L(x, z); }
    /* the expansion's nave */
    {
      const { u0, u1, v } = nave, top = H.nave;
      color('#f0efeb');
      side(E(u0, -v), E(u1, -v), LOW, 10.85, top - 0.25, top, [0, 1]); side(E(u0, v), E(u1, v), LOW, 10.85, top - 0.25, top, [0, -1]);
      side(E(u0, -v), E(u0, v), LOW, 10.85, top - 0.25, top, [1, 0]); side(E(u1, -v), E(u1, v), LOW, 10.85, top - 0.25, top, [-1, 0]);
      color('#ffffff'); slab('deck', u0, u1, -v, v, top, true, 6);
      color('#eeefee');
      const line = (a, b, r, n) => { const p = E(a[0], a[2]), q = E(b[0], b[2]); pipe('plain', [p[0], a[1], p[1]], [q[0], b[1], q[1]], r, n); };
      for (let k = -6; k <= 6; k++) {
        const u = 0.4 + BAY * k, hi = top - 0.35, lo = top - 2.55, n = 8;
        // Blue window fins above the white columns in the nine-gate expansion.
        for (const s of [-1, 1]) {
          const p = E(u, s * (v - 0.24));
          color('#42678b'); box('plain', ...p, extO.th, 0.23, 0.84, 16.9, hi, { bottom: true });
        }
        color('#eeefee');
        line([u, hi, -v], [u, hi, v], 0.13, 6); line([u, lo, -v], [u, lo, v], 0.13, 6);
        for (let j = 0; j < n; j++) { const a = -v + (2 * v * j) / n, b = -v + (2 * v * (j + 1)) / n, m = (a + b) / 2; line([u, lo, a], [u, hi, m], 0.06, 5); line([u, hi, m], [u, lo, b], 0.06, 5); }
        if (k < 6) for (const w of [-10, -5, 0, 5, 10]) line([u, lo, w], [u + BAY, lo, w], 0.055, 5);
        if (k < 6) for (const w of [-7.5, 7.5]) { color('#fff0d6'); for (const f of [0.25, 0.75]) { const p = E(u + BAY * f, w); box('glow', p[0], p[1], extO.th, 1.5, 0.12, 16.6, 16.64, { bottom: true }); } color('#eeefee'); }
      }
    }
    // Recessed cove lights under the glass of the eastern concourse.
    for (const s of [-1, 1]) {
      const { u0, u1, v } = nave;
      const strip = (offset, y, h, c) => {
        color(c);
        box('glow', ...E((u0 + u1) / 2, s * (v - offset)), extO.th, u1 - u0, 0.12, y, y + h, { bottom: true });
      };
      strip(0.1, LOW + 0.12, 0.48, s < 0 ? '#86e9d7' : '#ff9484');
      strip(0.16, LOW + 0.04, 0.2, s < 0 ? '#00f8ce' : '#ff3439');
    }
    // A lower soffit over the side seating leaves the high central spine exposed.
    for (const s of [-1, 1]) {
      const z = s < 0 ? sz0 : sz1, edge = z + s * 4;
      color('#b7b6b3'); box('ceil', -785, edge, 0, 54, 8, 9.04, LOW, { bottom: true });
      color('#60646a'); box('plain', -785, z, 0, 54, 0.12, 9, 9.34, { bottom: true });
      color('#494850'); box('plain', -785.5, s < 0 ? -24.4 : -17.1, 0, 55, 0.31, FLOOR, FLOOR + 0.015);
      for (let i = 0; i < 14; i++) {
        const x = -810 + i * 3.8;
        lampRow(x, edge - 2.75, x, edge + 2.75, 9.02, 0.19);
      }
    }
    /* lamps in the low ceilings, in lines across the way you walk */
    const yl = LOW - 0.012;
    for (let x = -866; x < -820; x += 6) { lampRow(x, P.northEdge(x) + 2, x, end.z0 - 1.2, yl); lampRow(x, end.z1 + 1.2, x, P.southEdge(x) - 1.5, yl); }
    for (let x = -812; x < -600; x += 4.572) { const n = P.northEdge(x), s2 = P.southEdge(x), sp = spines.some(([a, b]) => x > a && x < b); if (sp) { lampRow(x, n + 1.6, x, sz0 - 1.4, yl); lampRow(x, sz1 + 1.4, x, s2 - 1.4, yl); } else lampRow(x, n + 1.6, x, s2 - 1.4, yl); }
    for (let x = -582; x < SEAM - 2; x += 4.8) { const a = P.zA(x) + 1.4, b = P.southEdge(x) - 1.2; if (b - a > 2) lampRow(x, a, x, b, yl); lampRow(x, P.northEdge(x) + 5.9, x, P.zN(x) - 0.8, yl); }
    for (let x = SEAM + 3; x < JOIN; x += 4.572) { lampRow(x, P.upper(x) + 0.5, x, P.southEdge(x) - 0.4, 8.388); lampRow(x, P.northEdge(x) + 6, x, P.upper(x) - 1, 15.388, 0.3); }
    for (let u = -82; u < 84; u += 4.064) for (const s of [-1, 1]) { const a = E(u, s * (nave.v + 0.7)), b = E(u, s * (pod.v - 0.8)); lampRow(a[0], a[1], b[0], b[1], yl); }

    /* ============================================================ COLUMNS */
    const columns = [];
    const column = (x, z, w, y1, hex, a = 0) => {
      if (P.taken(x, z, w / 2) || P.shopAt(x, z, w / 2)) return;
      columns.push({x,z,w});
      color(hex); box('panel', x, z, a, w, w, FLOOR, y1, { noTop: true });
      color('#33373c'); box('plain', x, z, a, w + 0.05, w + 0.05, FLOOR, FLOOR + 0.18);
      P.block(x, z, w / 2, w / 2, a);
    };
    const steelGray = '#83898f';
    for (let x = -811; x < -604; x += 9.144) { if (P.northEdge(x) < -30) column(x, sz0 - 0.55, 0.92, LOW, steelGray); column(x, sz1 + 0.55, 0.92, LOW, steelGray); }
    for (let x = -862; x < -818; x += 10.5) for (const z of [end.z0 - 0.5, end.z1 + 0.5]) column(x, z, 0.92, LOW, steelGray);
    for (let x = -575; x < SEAM - 3; x += 9.6) { column(x, P.zA(x) + 0.1, 0.8, LOW + 2.2, '#656b72'); if (x > -560) column(x, P.zN(x) - 0.1, 0.8, tops.link + 0.9, '#656b72'); }
    {
      const line = [...run(P.outline.old.southWest, SEAM, -300), ...run(P.outline.old.south, -300, JOIN).slice(1)];
      for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 9.144)); for (let k = i === 1 ? 1 : 0; k < n; k++) column(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n - 0.1, 0.85, 10.6, steelGray, -Math.atan2(b[1] - a[1], b[0] - a[0])); }
    }
    for (let k = -6; k <= 6; k++) for (const s of [-1, 1]) { const p = E(0.4 + BAY * k, s * (nave.v - 0.1)); column(p[0], p[1], 0.62, 17, '#efeeea', extO.th); }

    /* ============================================================ THE GATES */
    P.settle();
    const keepClear = P.gates.map((g) => { const l = P.lookout(g, o.planeAt?.(g.ref)); return l && [l.x, l.z]; }).filter(Boolean);
    keepClear.push([P.lowerGate.mouth, P.lowerGate.z], P.lowerGate.view, [P.deck.start - 3.7, P.deck.stairZ], [P.deck.start - 1.3, P.deck.stairZ]);
    const hold = (x, z) => keepClear.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.7);
    const displays = [], staff = [];
    const posters = [['lake', ['#0f3f5c', '#2f8f9d', '#bfe3c8'], 'Swim', 'at the springs'], ['music', ['#2a1238', '#b03a5b', '#f7a452'], 'Listen', 'to live music'], ['bats', ['#1d2348', '#7b3f73', '#f0905c'], 'Look up', 'for the bats']].map(([key, sky, word, line2]) => art('poster' + key, 254, 512, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); sky.forEach((c, i) => gr.addColorStop(i / 2, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      if (key === 'lake') { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3; for (let y = 250; y < h; y += 22) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.06 + y) * 5); g.stroke(); } }
      if (key === 'music') { g.strokeStyle = '#ffe3b8'; g.lineWidth = 2.5; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(80 + i * 18, 200); g.lineTo(80 + i * 18, h); g.stroke(); } g.beginPath(); g.arc(125, 380, 62, 0, 7); g.fillStyle = '#2a1238'; g.fill(); }
      if (key === 'bats') { g.fillStyle = '#14162c'; for (let i = 0; i < 46; i++) { const x = rnd() * w, y = 170 + rnd() * 250, r = 4 + rnd() * 8; g.beginPath(); g.moveTo(x - r * 2, y - r * 0.6); g.quadraticCurveTo(x - r, y - r, x, y); g.quadraticCurveTo(x + r, y - r, x + r * 2, y - r * 0.6); g.quadraticCurveTo(x + r, y, x, y + r * 0.7); g.quadraticCurveTo(x - r, y, x - r * 2, y - r * 0.6); g.fill(); } g.fillRect(0, h - 60, w, 60); }
      g.fillStyle = '#fff'; g.font = 'italic 700 58px Georgia, serif'; g.fillText(word, 20, 84); g.font = `600 27px ${FONT}`; g.fillText(line2, 22, 122);
    }));
    const yaw = (n) => Math.atan2(n[0], n[1]);     // a box whose front (its +v side) looks along n
    // Shared details fit beside the existing artwork on the static sign sheet.
    const doors = art('boarding', 300, 256, (g, w, h) => {
      g.fillStyle = '#252e37'; g.fillRect(0, 0, w, h);
      const glass = g.createLinearGradient(0, 0, 65, h);
      for (const [stop, ink] of [[0, '#344659'], [0.28, '#90a9b9'], [0.46, '#c7d4cf'], [0.47, '#748995'], [1, '#283541']]) glass.addColorStop(stop, ink);
      for (const x of [5, 154]) {
        g.fillStyle = glass; g.fillRect(x, 6, 141, 216);
        g.fillStyle = '#59636a'; g.fillRect(x, 225, 141, 23);
        g.fillStyle = '#d7e4e7'; g.fillRect(x, 139, 141, 12);
        g.fillStyle = '#252e37'; g.fillRect(x, 151, 141, 4);
        g.fillStyle = '#e7a737'; g.fillRect(x, 128, 141, 5);
        g.fillStyle = '#202833'; g.fillRect(x + 38, 85, 65, 26);
        g.fillStyle = '#fff'; g.font = 'bold 10px ' + FONT; g.textAlign = 'center';
        g.fillText('RESTRICTED', x + 70, 96); g.fillText('ACCESS', x + 70, 107);
      }
    });
    const deskPlate = art('desk', 248, 126, (g) => {
      const w = 350, h = 90;
      g.scale(248 / w, 126 / h);
      g.fillStyle = '#172c41'; g.fillRect(0, 0, w, h);
      g.fillStyle = YEL; g.fillRect(0, 83, w, 7);
      g.fillStyle = '#fff'; g.font = 'bold 56px ' + FONT; g.fillText('AUS', 13, 61);
      g.font = '500 25px ' + FONT; g.fillText('Gate assistance', 149, 49);
    });
    // Original star emblem in the spirit of the cast medallions above AUS fountains.
    const medal = art('star', 126, 126, (g) => {
      g.fillStyle = '#bbbdbf'; g.fillRect(0, 0, 126, 126);
      g.translate(63, 63);
      for (const [r, ink] of [[62, '#40332b'], [59, '#ddbb78'], [54, '#805638'], [50, '#49392c']]) {
        g.fillStyle = ink; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
      }
      for (let k = 0; k < 5; k++) {
        for (const s of [-1, 1]) {
          g.fillStyle = s > 0 ? '#bc834b' : '#ffe3a1';
          g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -47); g.lineTo(12 * s, -16); g.fill();
        }
        g.rotate(2 * Math.PI / 5);
      }
    });
    for (const g of P.gates) {
      const [px, pz] = g.p, [nx, nz] = g.n, [tx, tz] = g.t, a = yaw(g.n), at = (along, out) => [px + tx * along + nx * out, pz + tz * along + nz * out];
      // the door: a dark frame, two glazed leaves, the lit way to the bridge behind them
      color('#2b2f34');
      for (const s of [-1.72, 1.72]) { const p = at(s, 0.1); box('gloss', p[0], p[1], a, 0.46, 0.3, FLOOR, 7.5); }
      { const p = at(0, 0.1); box('gloss', p[0], p[1], a, 3.9, 0.3, 6.75, 7.5, { bottom: true }); const q = at(0, 0.02); box('gloss', q[0], q[1], a, 0.12, 0.1, FLOOR, 6.75); }
      const door = at(0, 0.06); // in front of the wall infill, behind the center stile
      show('board', cells[doors], door[0], FLOOR, door[1], nx, nz, 3, 2.55);
      color('#c6ccd0');
      for (const s of [-1, 1]) box('gloss', ...at(s * 0.18, 0.12), a, 0.044, 0.09, 5.08, 5.69);
      // Gate 3 reference: a numbered charcoal surround, two monitors,
      // pale modular desks and a separate pass reader beside the door.
      // Keep the centre of the doorway open and the window views accessible.
      // The structural bay at 16 cuts through the negative side of the desk.
      // At 7 the opposite approach ends in the retail display.
      const available = g.ref === '16' ? [1] : g.ref === '7' ? [-1] : [1, -1];
      const sideOf = available.find(s => [2.55, 4, 5.45].every(u =>
        P.free(...at(s * u, 3.4)) && !P.taken(...at(s * u, 2.25), 0.18)) &&
        !hold(...at(s * 4, 3.4))) || available.find(s => P.free(...at(s * 4, 3.4))) || available[0];
      const centre = sideOf * 4, d = at(centre, 3.3);
      const fixture = (c, u, v, w, depth, lo, hi, mat = 'plain') => {
        color(c); box(mat, ...at(u, v), a, w, depth, FLOOR + lo, FLOOR + hi, {bottom:lo > 0.6});
      };
      const graphite = '#212631', metal = '#a6acb2', stone = '#eee9df';
      if (P.free(...d)) {
        const east = g.zone === 'east', width = 3.24;
        // The backing and desk share a footprint, including the staff aisle.
        P.block(...at(centre, 2.78), 1.68, 0.96, a);
        fixture(graphite, centre, 1.98, 3.42, 0.25, 0, 3.85, 'gloss');
        fixture('#11151c', centre, 2.13, 3.36, 0.08, 1.83, 2.97);
        const numberAt = at(centre, 2.12);
        show('sign', cells[number(g.ref)], numberAt[0], FLOOR + 2.99, numberAt[1], nx, nz, 0.82, 0.82);
        for (const s of [-1, 1]) {
          const u = centre + s * 0.81;
          fixture(east ? YEL : '#c8d9e6', u, 2.18, 0.85, 0.025, 1.85, 1.88, 'glow');
          fixture(graphite, u, 3.26, 1.61, 0.74, 0.03, 1.02);
          fixture(east ? stone : '#bd946d', u, 3.64, 1.54, 0.06, 0.12, 0.95, east ? 'plain' : 'wood');
          fixture('#d5e6e6', u, 3.68, 1.5, 0.03, 0.86, 0.92, 'glow');
          fixture(stone, u, 3.68, 1.55, 0.17, 0.79, 0.85, 'gloss');
          // Swivel monitor and base, boarding pass scanner and status light.
          fixture(metal, u, 3.21, 0.09, 0.09, 1.08, 1.44, 'gloss');
          fixture(graphite, u, 3.21, 0.56, 0.085, 1.24, 1.57);
          fixture('#434b52', u, 3.27, 0.19, 0.04, 1.31, 1.48);
          fixture(graphite, u, 3.18, 0.33, 0.23, 1.08, 1.115);
          fixture(graphite, u + s * 0.46, 3.45, 0.23, 0.29, 1.08, 1.23, 'gloss');
          fixture('#92def0', u + s * 0.46, 3.6, 0.17, 0.015, 1.17, 1.19, 'glow');
        }
        fixture('#c2bfb9', centre, 3.28, 3.32, 0.88, 1.02, 1.08, 'gloss');
        const plate = at(centre, 3.69);
        show('board', cells[deskPlate], plate[0], FLOOR + 0.27, plate[1], nx, nz, 1.38, 0.36);
        const agent = at(centre, 2.54);
        staff.push([agent[0], FLOOR, agent[1], a, 0.96]);
        // Keep the reader inside the desk-side jamb and clear of the boarding lane.
        const u = sideOf * 1.74, reader = at(u, 2.5);
        const hasReader = P.free(...reader) && !P.taken(...reader, 0.43);
        if (hasReader) {
          P.block(...reader, 0.4, 0.38, a);
          fixture(graphite, u, 2.5, 0.74, 0.57, 0.04, 1.04);
          fixture(stone, u, 2.8, 0.68, 0.04, 0.13, 1.03);
          fixture(metal, u, 2.5, 0.82, 0.71, 1.04, 1.09, 'gloss');
          fixture(graphite, u, 2.5, 0.09, 0.1, 1.09, 1.37);
          fixture(graphite, u, 2.5, 0.49, 0.09, 1.24, 1.57);
          fixture(graphite, u, 2.72, 0.25, 0.22, 1.09, 1.19);
          fixture('#68d7c5', u, 2.84, 0.18, 0.02, 1.14, 1.16, 'glow');
        }
        // Reserve the desk approach as well as the window before seating
        // and passengers fill the remaining space.
        keepClear.push(at(centre, 8.3));
        const f = at(centre, 2.19);
        displays.push({ gate: g, x: f[0], y: FLOOR + 1.94, z: f[1], w: width, h: 0.97,
          reader: hasReader ? at(u, 2.553) : null });
      }
      // Older concourses use projecting signs. Match the gate to a real column
      // along the aisle, retaining a hanging sign when there isn't one nearby.
      const deep = g.zone === 'west' ? 8.6 : g.zone === 'hall' ? Math.max(4, pz - P.zA(px) - 0.4) :
        g.zone === 'old' ? 4.6 : g.zone === 'east' ? (Math.abs(nz) > 0.5 ? Math.max(5, Math.abs(P.L(px, pz)[1]) - 12.2) : 9) : 7;
      const [qx, qz] = at(-sideOf * 3.2, deep);
      const sideways = Math.abs(nx) > 0.7 ? [0, 1] : [1, 0];
      const angle = yaw(sideways);
      const faces = (kind, cell, x, z, y, width, height, off) => {
        for (const s of [-1, 1]) show(kind, cells[cell], x + sideways[0] * s * off, y,
          z + sideways[1] * s * off, sideways[0] * s, sideways[1] * s, width, height);
      };
      if (g.zone === 'east') {
        // Both sides of the tall Gate 7 style cabinet face along the aisle.
        const spot = [-3.2, -4.6, -1.8, 3.2, 4.6].map(k => at(k * sideOf, deep))
          .find(([x,z]) => P.free(x,z) && !P.taken(x,z,0.57) && !hold(x,z));
        if (spot) {
          const [x,z] = spot;
          color('#17171c'); box('gloss', x, z, angle, 1.12, 0.36, FLOOR, 7.9);
          P.block(x, z, 0.56, 0.18, angle);
          faces('sign', number(g.ref), x, z, 7.1, 0.76, 0.76, 0.19);
          color('#35333d'); box('plain', x, z, angle, 0.91, 0.39, 5.45, 7.04);
          for (const s of [-1, 1]) {
            const poster = posters[(Number(g.ref) + (s > 0 ? 1 : 0)) % posters.length];
            show('board', cells[poster], x + sideways[0] * s * 0.2, 5.5, z + sideways[1] * s * 0.2,
              sideways[0] * s, sideways[1] * s, 0.81, 1.49);
          }
          continue;
        }
      } else {
        const [ax,az] = at(0,deep);
        const distance = c => Math.hypot(c.x - ax, c.z - az);
        const pier = columns.filter(c => !c.sign && distance(c) < 7).sort((a,b) => distance(a) - distance(b))[0];
        if (pier) {
          pier.sign = true;
          const reach = pier.w / 2 + 0.55, x = pier.x + nx * reach, z = pier.z + nz * reach;
          color('#954f37'); box('plain', x, z, angle, 1.14, 0.1, 7.18, 8.48, { bottom: true });
          faces('sign', number(g.ref), x, z, 7.2, 1.11, 1.26, 0.06);
          continue;
        }
      }
      if (P.indoors(qx,qz)) {
        const y = g.zone === 'old' ? 6.7 : 7.7;
        color('#2b2f34'); box('gloss', qx, qz, angle, 1.2, 0.16, y, y + 1.2, { bottom: true });
        pipe('plain', [qx, y + 1.2, qz], [qx, g.zone === 'old' ? 8.4 : LOW, qz], 0.03);
        faces('sign', number(g.ref), qx, qz, y + 0.05, 1.1, 1.1, 0.09);
      }
    }

    /* ============================================================ WAYFINDING: yellow signs over the walkway */
    const nums = P.gates.map((g) => [Number(g.ref), g.p[0]]);
    const mid = (x) => (x < end.x1 ? -13 : x < -596 ? (sz0 + sz1) / 2 : x < SEAM ? P.zA(x) - 5 : x < -290 ? P.upper(x) - 8 : x < JOIN ? P.upper(x) - 9 : E(0, 0)[1]), way = (x) => (x > JOIN ? E(P.L(x, -40)[0], -6.6)[1] : mid(x));
    for (const x of [-822, -760, -700, -640, -560, -518, -420, -365, -318, -285, -235, -206, -158, -94, -57]) {
      const z = way(x), y = 7.4, hang = x > SEAM && x < JOIN ? H.old : x < TIP[0] && x > end.x1 ? (spines.some(([a, b]) => x > a && x < b) ? H.spine : LOW) : x >= JOIN ? 17 : H.hall - 2.9;
      color('#2b2f34'); box('plain', x, z, Math.PI / 2, 4.6, 0.12, y - 0.04, y + 0.96, { bottom: true });
      for (const s of [-1.9, 1.9]) pipe('plain', [x, y + 0.9, z + s], [x, hang, z + s], 0.025, 5);
      for (const dir of [1, -1]) {                             // read while walking east (1) or west (-1)
        const ahead = nums.filter(([, gx]) => (gx - x) * dir > 4).map(([n]) => n).sort((a, b) => a - b);
        if (!ahead.length) continue;
        const text = 'Gates ' + ahead[0] + ' – ' + ahead[ahead.length - 1], out = x < SEAM - 60 ? dir > 0 : dir < 0;
        show('sign', cells[wayfind(text, out ? 'Exit · Baggage claim' : '')], x - dir * 0.07, y, z, -dir, 0, 4.6, 0.92);
      }
    }

    /* ============================================================ SHOPS: the real ones, where they really are */
    const SERIF = 'Georgia, serif', FACES = { food: '800 $px ' + FONT, coffee: '600 $px ' + SERIF, bar: 'italic 700 $px ' + SERIF, books: '700 $px ' + SERIF, clothes: '700 $px ' + FONT, toys: '800 $px ' + FONT };
    const label = (p, at, a, n, wide, y) => {                   // a sign on a dark box, facing n
      const q = at(0, 0); color(p.ground); box('plain', q[0], q[1], a, wide + 0.12, 0.12, y - 0.05, y + wide * 0.2228 + 0.05, { bottom: true });
      show('sign', cells['s' + p.name], q[0] + n[0] * 0.07, y, q[1] + n[1] * 0.07, n[0], n[1], wide, wide * 0.2228);
    };
    const caseGlass = [];
    const interiors = AUS.inside.shopBuilder({ FLOOR, cells, art, color, box, lathe, pipe, quad, show, caseGlass, staff, label });
    /** one open front: x, z is the middle of its back, n points out into the concourse */
    function shop(p, x, z, n, width, depth) {
      const a = yaw(n), t = [n[1], -n[0]], at = (along, out) => [x + t[0] * along + n[0] * out, z + t[1] * along + n[1] * out];
      interiors.build(p, at, a, n, width, depth);
      // Second's projecting sign reads downwards from either approach.
      // Keep the artwork horizontal in the shared atlas and turn each face.
      if (p.name === 'Second Bar + Kitchen') {
        const uv = cells[sign('second-blade', 240, 78, (g, w, h) => {
          g.fillStyle = '#171619'; g.fillRect(0, 0, w, h);
          g.fillStyle = '#fffaf2'; g.textAlign = 'center';
          g.font = 'bold 43px ' + FONT; g.fillText('S E C O N D', w / 2, 46, w - 18);
          g.font = 'bold 15px ' + FONT; g.fillText('B A R   +   K I T C H E N', w / 2, 67);
        })];
        const q = at(-width / 2 + 0.12, depth + 0.48);
        color('#171619');
        box('plain', q[0], q[1], a, 0.13, 0.58, 6.5, 8.24, { bottom: true });
        box('plain', q[0], q[1], a, 0.08, 1, 8.24, 8.31);
        color('#ffffff');
        for (const s of [-1, 1]) {
          const [nx, nz] = t.map(v => v * s);
          const corner = (u, y) => [q[0] + nx * 0.07 + nz * u, y, q[1] + nz * 0.07 - nx * u];
          quad('sign', corner(-0.29, 8.24), corner(-0.29, 6.5), corner(0.29, 6.5), corner(0.29, 8.24), uv, [nx, 0, nz]);
        }
        return;
      }
      if (p.wall) for (const s of [-1, 1]) {                    // and one that hangs across the way you walk
        const q = at(-width / 2 + 0.12, depth + 0.95), side2 = [t[0] * s, t[1] * s];
        if (s > 0) { color(p.ground); box('plain', q[0], q[1], a, 0.1, 1.86, 6.28, 6.76, { bottom: true }); color('#2b2f34'); box('plain', q[0], q[1], a, 0.06, 1.9, 6.76, 6.82); }
        show('sign', cells['s' + p.name], q[0] + side2[0] * 0.06, 6.31, q[1] + side2[1] * 0.06, side2[0], side2[1], 1.8, 0.41);
      }
    }
    /** a plain closed box: the back of a shop, a checkpoint, restrooms */
    const solid = (kind, hex, p, y1, inset = 0, y0 = FLOOR) => { color(hex); box(kind, p.x, p.z, p.a, p.w - inset, p.d - inset, y0, y1); };
    const blue = (text) => sign('room' + text, 404, 90, (g, w, h) => { g.fillStyle = '#1f5fa8'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 46px ${FONT}`; g.fillText(text, w / 2, h / 2 + 4); });
    P.places.forEach((p) => {
      const n = p.faces[0], t = [n[1], -n[0]], from = (m, along, out) => { const k = [m[1], -m[0]]; return [p.x + k[0] * along + m[0] * out, p.z + k[1] * along + m[1] * out]; };
      if (p.kind === 'restrooms') {
        const east = p.x > JOIN;
        solid('panel', east ? '#373b40' : '#d9dadb', p, east ? 8.46 : 7.7);
        if (east) for (const s of [-1, 1]) {
          const u = s * p.w * 0.27;
          color('#fffae8');
          for (const edge of [-1, 1]) box('glow', ...from(n, u + edge * 1.14, p.d / 2 + 0.1), p.a, 0.095, 0.15, FLOOR, FLOOR + 2.77);
          box('glow', ...from(n, u, p.d / 2 + 0.1), p.a, 2.37, 0.15, FLOOR + 2.75, FLOOR + 2.85);
        }
        const wall = p.d / 2, emblem = from(n, 0, wall + 0.03);
        show('board', cells[medal], emblem[0], 5.27, emblem[1], ...n, 0.62, 0.62);
        for (const s of [-1, 1]) {
          const y = FLOOR + (s < 0 ? 0.76 : 0.94);
          color('#646f79'); box('plain', ...from(n, s * 0.32, wall + 0.1), p.a, 0.52, 0.2, y - 0.42, y);
          color('#cdd2d6'); box('gloss', ...from(n, s * 0.32, wall + 0.22), p.a, 0.55, 0.44, y - 0.12, y);
          color('#434950'); box('plain', ...from(n, s * 0.32, wall + 0.22), p.a, 0.42, 0.29, y, y + 0.01);
        }
        P.block(...from(n, 0, wall + 0.22), 0.62, 0.22, p.a);
        for (const s of [-1, 1]) { const q = from(n, s * p.w * 0.27, p.d / 2 + 0.02); color('#30353b'); box('plain', q[0], q[1], p.a, 2.2, 0.06, FLOOR, FLOOR + 2.5); color('#fff0d6'); box('glow', q[0] + n[0] * 0.05, q[1] + n[1] * 0.05, p.a, 1.9, 0.03, FLOOR + 2.32, FLOOR + 2.38); }
        const q = from(n, 0, p.d / 2 + 0.1), base = east ? FLOOR + 2.76 : 6;
        color('#1f5fa8'); box('plain', ...q, p.a, 3.7, 0.12, base, base + 0.9, { bottom: true });
        show('sign', cells[blue('Restrooms')], q[0] + n[0] * 0.07, base + 0.05, q[1] + n[1] * 0.07, ...n, 3.58, 0.8);
        return;
      }
      if (p.kind === 'checkpoint') {                            // frosted glass on a low wall, and doors that only open outward
        solid('panel', '#c9cdd0', p, FLOOR + 1.1); solid('plain', '#dfe9ec', p, 7.3, 0.12); solid('plain', '#3a4047', p, 7.62, -0.06, 7.3);
        const name = p.name.replace(/ (West|East)$/, '');
        for (const m of p.d > 3 ? [n, t, [-t[0], -t[1]]] : [n]) {
          const across = Math.abs(m[0] * n[0] + m[1] * n[1]) > 0.7, w = across ? p.w : p.d, out = (across ? p.d : p.w) / 2, a = yaw(m);
          color('#5d666e'); for (let s = -Math.floor(w / 5) * 2.5; s <= w / 2 - 0.2; s += 2.5) { const q = from(m, s, out + 0.01); if (P.indoors(...q)) box('plain', q[0], q[1], a, 0.09, 0.08, FLOOR + 1.1, 7.3); }
          if (w < 7) continue;
          if (across) { const q = from(m, 0, out + 0.03); color('#22262b'); box('gloss', q[0], q[1], a, 3.4, 0.1, FLOOR, FLOOR + 2.7); }
          const q = from(m, across ? 0 : p.d * 0.2, out + 0.12); if (!P.indoors(...q)) continue;
          color('#2b2f34'); box('plain', q[0], q[1], a, 4.7, 0.12, 6.2, 7.2, { bottom: true }); show('sign', cells[wayfind(name, 'Exit from security')], q[0] + m[0] * 0.07, 6.24, q[1] + m[1] * 0.07, m[0], m[1], 4.58, 0.92);
        }
        return;
      }
      const font = /truss|gold|duty/.test(p.design) ? '400 $px ' + FONT : /scoops|diner|peach/.test(p.design) ? FACES.bar : p.design === 'triangles' ? FACES.books : FACES[p.kind] || '600 $px ' + FONT;
      shopSign(p.name, p.ground, p.ink, font, p.design);
      const { both, deep } = p;
      { const q = from(n, 0, p.d / 2 - deep); shop(p, q[0], q[1], n, p.w, deep); }
      if (both) shop(p, p.x, p.z, [-n[0], -n[1]], p.w, deep);
      else if (p.d > deep + 0.3) { const q = from(n, 0, -deep / 2); color('#cfc8bb'); box('panel', q[0], q[1], p.a, p.w, p.d - deep, FLOOR, 8.2); }   // its kitchen
      if (!p.wall || p.faces[0][0]) { color('#4a3a2b'); const q = from(n, 0, both ? 0 : -p.d / 2 + 0.03); box('wood', q[0], q[1], p.a, p.w, 0.06, FLOOR, 8.2); }
      if (!p.wall) for (const m of [t, [-t[0], -t[1]]]) {     // its name on every end that people walk past
        if (p.design === 'round' && m[0] > 0.9) continue; // the refrigerated case
        if ([0.8, 2].some((o2) => { const q = from(m, 0, p.w / 2 + o2); return P.taken(q[0], q[1], 0.2) || !P.indoors(...q); })) continue;
        const wide = Math.min(p.d * 0.72, 5); label(p, () => from(m, 0, p.w / 2 + 0.1), yaw(m), m, wide, 5.9);
      }
    });
    /* a painted wall where the west concourse turns off the hall */
    { const w = P.walls.find((q) => q.kind === 'shops' && q.zone === 'west'); if (w) { art('mural', 1024, 256, (g, W, H) => {
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#1f3a5f'); gr.addColorStop(0.45, '#8d4a6b'); gr.addColorStop(0.75, '#e98a54'); gr.addColorStop(1, '#f6c27a'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffe9bd'; g.beginPath(); g.arc(790, 176, 38, 0, 7); g.fill(); g.fillStyle = '#5b2f4a'; g.beginPath(); g.moveTo(0, 216); for (let x = 0; x <= W; x += 32) g.lineTo(x, 200 + Math.sin(x * 0.011) * 18 + Math.sin(x * 0.031) * 7); g.lineTo(W, H); g.lineTo(0, H); g.fill();
      g.fillStyle = '#2c1b33'; for (const [x, bw, bh] of [[470, 20, 60], [494, 26, 92], [524, 18, 74], [546, 30, 112], [580, 22, 66], [606, 26, 98], [636, 16, 56]]) g.fillRect(x, 226 - bh, bw, bh + 30); g.fillRect(0, 226, W, 30);
      g.fillStyle = '#fff4dc'; g.font = 'italic 700 92px Georgia, serif'; g.fillText('Austin, Texas', 40, 122); }); const m = [(w.a[0] + w.b[0]) / 2 + w.n[0] * 0.06, (w.a[1] + w.b[1]) / 2 + w.n[1] * 0.06]; show('board', cells.amural, m[0], 5.2, m[1], w.n[0], w.n[1], 16, 4); } }

    /* ============================================================ THE STAGE, in the great hall */
    {
      const { x } = P.stage, z = P.zN(x) + 3.6, wide = 8.4;
      color('#ffffff'); box('wood', x, z, 0, wide, 5, FLOOR, FLOOR + 0.42); color('#1f2125'); box('plain', x, z + 2.53, 0, wide, 0.06, FLOOR + 0.3, FLOOR + 0.42);
      P.block(x, z, wide / 2 + 0.15, 2.65);
      color('#26282d'); box('plain', x, z - 2.2, 0, wide, 0.16, FLOOR + 0.42, 8.3);
      art('stage', 1024, 512, (g, w, h) => {
        g.fillStyle = '#1a1722'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5; i++) { const gr = g.createRadialGradient(100 + i * 206, h, 0, 100 + i * 206, h, 330); gr.addColorStop(0, i % 2 ? 'rgba(230,90,60,0.55)' : 'rgba(90,120,220,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
        g.shadowColor = '#ff7a4d'; g.shadowBlur = 34; g.strokeStyle = '#ffd9b8'; g.lineWidth = 7; g.font = 'italic 700 150px Georgia, serif'; g.textAlign = 'center'; g.strokeText('Live Music', w / 2, 200); g.shadowColor = '#5aa7ff'; g.fillStyle = '#cfe6ff'; g.font = `600 44px ${FONT}`; g.fillText(P.stage.name.toUpperCase(), w / 2, 296);
      });
      show('board', cells.astage, x, FLOOR + 0.8, z - 2.02, 0, 1, wide - 0.3, 3.1);
      const amp = (dx, dz, w, h) => { color('#1b1c1f'); box('plain', x + dx, z + dz, 0, w, 0.45, FLOOR + 0.42, FLOOR + 0.42 + h); color('#4a4d52'); box('plain', x + dx, z + dz + 0.23, 0, w - 0.1, 0.02, FLOOR + 0.5, FLOOR + 0.36 + h); };
      amp(-3.4, -1.2, 0.8, 1.1); amp(3.4, -1.2, 0.8, 1.1); amp(-1.3, 2.1, 0.7, 0.32); amp(1.3, 2.1, 0.7, 0.32);
      color('#b9bdc2'); for (const dx of [-1.6, 0, 1.6]) { pipe('gloss', [x + dx, FLOOR + 0.42, z + 1.2], [x + dx, FLOOR + 1.85, z + 1.2], 0.016, 5); pipe('gloss', [x + dx, FLOOR + 1.85, z + 1.2], [x + dx, FLOOR + 1.92, z + 1.05], 0.035, 6); color('#2b2d31'); lathe('plain', x + dx, z + 1.2, [[0.2, FLOOR + 0.42], [0.18, FLOOR + 0.45], [0.02, FLOOR + 0.46]], 12); color('#b9bdc2'); }
      const drum = (dx, dz, r, y0, y1, hex) => { color(hex); lathe('gloss', x + dx, z + dz, [[r, FLOOR + 0.42 + y0], [r, FLOOR + 0.42 + y1]], 16); color('#efece4'); disc('plain', x + dx, FLOOR + 0.42 + y1, z + dz, r, 16); };
      drum(0.1, -1.0, 0.27, 0.05, 0.5, '#a22f26'); drum(-0.5, -0.8, 0.18, 0.5, 0.68, '#c9ccd0'); drum(0.65, -0.9, 0.23, 0.2, 0.62, '#a22f26'); drum(0.0, -1.35, 0.16, 0.62, 0.84, '#a22f26');
      color('#d2aa4a'); for (const [dx, dz, y] of [[-0.75, -1.2, 1.1], [0.8, -1.3, 1.25]]) { disc('gloss', x + dx, FLOOR + 0.42 + y, z + dz, 0.24, 14); pipe('gloss', [x + dx, FLOOR + 0.42, z + dz], [x + dx, FLOOR + 0.42 + y, z + dz], 0.012, 4); }
      // a guitar on its stand
      for (const [dx, hex] of [[-2.4, '#c9762f'], [2.5, '#5a2018']]) { color(hex); lathe('gloss', x + dx, z + 0.3, [[0.02, FLOOR + 0.62], [0.2, FLOOR + 0.68], [0.22, FLOOR + 0.8], [0.15, FLOOR + 0.95], [0.18, FLOOR + 1.06], [0.06, FLOOR + 1.16]], 14); color('#3a2417'); pipe('plain', [x + dx, FLOOR + 1.1, z + 0.3], [x + dx, FLOOR + 1.75, z + 0.24], 0.028, 5); }
    }

    /* tables in the middle of the hall, and in the old concourse */
    const tableTop = '#8f8074', stools = [];
    const table = (x, z, r = 0.42) => { if (P.taken(x, z, 1.1) || P.apron(x, z, 3.4) || !P.indoors(x, z)) return; color(tableTop); lathe('wood', x, z, [[0.02, FLOOR + 0.7], [r, FLOOR + 0.71], [r, FLOOR + 0.75]], 16); disc('plain', x, FLOOR + 0.75, z, r, 16); color('#2b2d31'); pipe('gloss', [x, FLOOR, z], [x, FLOOR + 0.7, z], 0.04); disc('gloss', x, FLOOR + 0.02, z, 0.26, 12); P.round(x, z, r + 0.32); const a0 = rnd() * 3; for (let k = 0; k < 3; k++) { const a = a0 + (k * Math.PI * 2) / 3; stools.push([x + Math.cos(a) * 0.72, z + Math.sin(a) * 0.72, a]); } };
    for (let x = -538; x < -340; x += 3.1) for (let r = 0; r < 3; r++) { const z = P.zN(x) + 2.4 + r * 2.7 + (Math.round(x) % 2) * 0.5; if (z < P.zA(x) - 11.5 && Math.abs(x - P.stage.x) > 7.5 && !(x > -412 && x < -374)) table(x, z); }
    for (let x = -536; x < -344; x += 12) { const z = P.zN(x) + 1; if (Math.abs(x - P.stage.x) > 9 && !P.taken(x, z, 1.4)) { color('#33373c'); box('plain', x, z, 0, 1.8, 0.5, FLOOR, FLOOR + 0.6); for (let k = 0; k < 7; k++) { color(['#3f6b35', '#4d7c3c', '#2f5a2e'][k % 3]); lathe('plain', x - 0.75 + k * 0.25, z, [[0.02, FLOOR + 1.35 + rnd() * 0.4], [0.2, FLOOR + 0.95], [0.05, FLOOR + 0.55]].reverse(), 6); } P.block(x, z, 0.95, 0.3); } }

    /* ============================================================ PARKSIDE, the round building by Gate 3: a bar below and a deck above, after Austin's moonlight towers */
    {
      const { x, z, size: R } = P.bar;
      color('#ffffff'); lathe('brick', x, z, [[5.6 * R, FLOOR], [5.6 * R, FLOOR + 1.0]], 48); color('#2c2e33'); lathe('gloss', x, z, [[5.55 * R, FLOOR + 0.98], [5.95 * R, FLOOR + 1.0], [5.95 * R, FLOOR + 1.08], [5.1 * R, FLOOR + 1.09]], 48);
      P.round(x, z, 6.0 * R);
      color('#fff6eb'); lathe('ceil', x, z, [[1.7 * R, FLOOR], [1.7 * R, 8.9]], 24);
      for (let k = 0; k < 10; k++) {
        const a = k * Math.PI / 5, n = [Math.cos(a), Math.sin(a)];
        const place = (r) => [x + n[0] * r * R, z + n[1] * r * R];
        const [cx, cz] = place(1.8);
        color('#35221b'); box('plain', ...place(1.7), yaw(n), 1.12 * R, 0.18, FLOOR + 1.03, FLOOR + 2.45);
        show('board', interiors.stock('beer', k % 2), cx, FLOOR + 1.08, cz, ...n, 1.07 * R, 1.31);
        if (k % 2) {
          color('#18171a'); box('gloss', ...place(1.74), yaw(n), 1.7, 0.16, FLOOR + 2.53, FLOOR + 3.46);
          const [tx, tz] = place(1.84);
          show('sign', interiors.screen(false), tx, FLOOR + 2.59, tz, ...n, 1.59, 0.81);
        }
      }
      color('#26282d'); const legs = 14;
      for (let k = 0; k < legs; k++) { const a = (k / legs) * Math.PI * 2; if (k % 2) pipe('gloss', [x + Math.cos(a) * 5.2 * R, FLOOR + 1.05, z + Math.sin(a) * 5.2 * R], [x + Math.cos(a) * 6.2 * R, 9.1, z + Math.sin(a) * 6.2 * R], 0.12, 8, 0.09); pipe('gloss', [x + Math.cos(a) * 7.7 * R, 10.3, z + Math.sin(a) * 7.7 * R], [x + Math.cos(a) * 6.8 * R, 14.4, z + Math.sin(a) * 6.8 * R], 0.07, 6); }
      color('#f6f3ec'); lathe('plain', x, z, [[5.6 * R, 9.35], [6.6 * R, 9.02], [8.3 * R, 9.3], [8.75 * R, 9.75], [8.3 * R, 10.2], [7.8 * R, 10.35]], 64);
      color('#1b1c20'); lathe('plain', x, z, [[1.7 * R, 9.7], [5.6 * R, 9.7]], 40); lathe('plain', x, z, [[5.6 * R, 9.7], [5.6 * R, 9.35]].reverse(), 40);
      color('#ffe6bd'); lathe('glow', x, z, [[5.62 * R, 9.34], [5.8 * R, 9.27]], 48);
      color('#2b2d31'); lathe('gloss', x, z, [[6.8 * R, 14.35], [6.85 * R, 14.55], [6.76 * R, 14.55], [6.76 * R, 14.35], [6.8 * R, 14.35]], 56);
      for (let k = 0; k < 22; k++) { const a = (k / 22) * Math.PI * 2, r = (2.4 + (k % 3) * 1.1) * R, y = 7.1 + (k % 4) * 0.32; color('#3a3c41'); pipe('plain', [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(a) * r, 9.7, z + Math.sin(a) * r], 0.012, 4); color('#fff0d2'); lathe('glow', x + Math.cos(a) * r, z + Math.sin(a) * r, [[0.02, y - 0.24], [0.1, y - 0.22], [0.1, y]], 8); }
      for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; stools.push([x + Math.cos(a) * 6.45 * R, z + Math.sin(a) * 6.45 * R, a, 0.76]); }
      P.round(x, z, 6.8 * R);
      shopSign('Parkside', '#fff8ef', '#be3332', FACES.bar);
      for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2, n = [Math.cos(a), Math.sin(a)], q = [x + n[0] * 5.7 * R, z + n[1] * 5.7 * R]; label({ name: 'Parkside', ground: '#be3332' }, () => q, yaw(n), n, 3.8, 7.9); }
    }

    const { diners, kiosks, cases } = AUS.inside.concourse(P, {
      box, pipe, color, disc, lathe, quad, show, cells, number, hold, posters, staff, art, caseGlass, interiors
    });

    /* ============================================================ SEATS */
    const lits = [], tmp = [0, 0], X = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
    const shapes = (list) => {                                   // a small model from boxes: [x, y, z, w, h, d, color, tilt]
      const g = { p: [], n: [], c: [], i: [] }, col = new THREE.Color();
      for (const [x, y, z, w, h, d, hex, tilt = 0] of list) {
        const b = new THREE.BoxGeometry(w, h, d); b.rotateX(tilt); b.translate(x, y, z); col.set(hex);
        const k = g.p.length / 3; g.p.push(...b.attributes.position.array); g.n.push(...b.attributes.normal.array); for (let q = 0; q < b.attributes.position.count; q++) g.c.push(col.r, col.g, col.b); g.i.push(...[...b.index.array].map((v) => v + k));
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3)); geo.setIndex(g.i);
      return geo;
    };
    const people = new THREE.Group(); people.name = 'inside-people'; group.add(people);   // a layer of their own: hide it and the building stays
    const many = [], chunks = [];
    const CHUNK = 44, NEAR = 62;
    /** copies of a model at [x, y, z, turn, scale], lit where they stand. Each stretch of the building has two versions:
        the model itself for whoever is close, and a plain one for far off (nearTo swaps them). */
    function copies(geo, mat, spots, name, extra, plain) {
      const by = new Map();
      for (const s of spots) { const k = Math.floor((s[0] + 880) / CHUNK); if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
      for (const [chunk, mine] of by) {
        const lit = new THREE.InstancedBufferAttribute(new Float32Array(mine.length * 2), 2), pair = [];
        mine.forEach((s, k) => many.push([lit.array, k * 2, s[0], s[1] + 0.7, s[2]]));
        let worn = null;
        for (const model of plain ? [geo, plain] : [geo]) {
          const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'color']) g.setAttribute(a, model.attributes[a]); g.setIndex(model.index);
          const mesh = new THREE.InstancedMesh(g, mat, mine.length);
          if (pair[0]) mesh.instanceMatrix = pair[0].instanceMatrix; else mine.forEach((s, k) => mesh.setMatrixAt(k, X.compose(V.set(s[0], s[1], s[2]), Q.setFromAxisAngle(UP, s[3]), ONE.setScalar(s[4] || 1))));
          g.setAttribute('lit', lit);
          if (extra) { if (!worn) worn = extra(mine.length); for (const n in worn) g.setAttribute(n, worn[n]); }
          mesh.name = 'inside-' + name + chunk; mesh.computeBoundingSphere(); (extra ? people : group).add(mesh); pair.push(mesh);
        }
        if (plain) { pair[0].visible = false; chunks.push([mine.reduce((t, s) => t + s[0], 0) / mine.length, mine.reduce((t, s) => t + s[2], 0) / mine.length, ...pair]); }
      }
    }
    function nearTo(x, z) { for (const [cx, cz, full, plain] of chunks) { const close = Math.hypot(cx - x, cz - z) < NEAR; full.visible = close; plain.visible = !close; } }
    const SEATS = 4, SP = 0.6, bench = [];
    const black = '#23262b', chrome = '#a9adb2', half = ((SEATS - 1) * SP) / 2;
    for (let k = 0; k < SEATS; k++) { const x = -half + k * SP; bench.push([x, 0.44, 0.02, 0.52, 0.07, 0.48, black, 0.08], [x, 0.74, -0.27, 0.52, 0.56, 0.06, black, -0.2]); }
    for (let k = 0; k <= SEATS; k++) { const x = -half - SP / 2 + k * SP; bench.push([x, 0.63, 0.0, 0.045, 0.035, 0.42, chrome], [x, 0.52, 0.16, 0.035, 0.2, 0.035, chrome]); }
    bench.push([0, 0.36, -0.04, SEATS * SP, 0.05, 0.08, chrome]);
    for (const x of [-half * 0.72, half * 0.72]) bench.push([x, 0.18, -0.04, 0.06, 0.36, 0.06, chrome], [x, 0.02, -0.04, 0.06, 0.035, 0.6, chrome]);
    const benches = [], sit = [];
    const putBench = (x, z, dir) => {
      const len = SEATS * SP, side2 = [dir[1], -dir[0]];
      for (const f of [-0.5, 0, 0.5]) { const X2 = x + side2[0] * len * f, Z2 = z + side2[1] * len * f; if (!P.indoors(X2 + dir[0] * 0.5, Z2 + dir[1] * 0.5) || !P.indoors(X2 - dir[0] * 0.4, Z2 - dir[1] * 0.4) || hold(X2, Z2) || P.taken(X2, Z2, 0.42) || P.apron(X2, Z2)) return false; }
      benches.push([x, FLOOR, z, yaw(dir)]);
      for (let k = 0; k < SEATS; k++) if (rnd() < 0.36) sit.push([x + side2[0] * (-half + k * SP) + dir[0] * 0.02, z + side2[1] * (-half + k * SP) + dir[1] * 0.02, yaw(dir)]);
      return true;
    };
    // Preserve the cross aisles, gaps at columns and access to each boarding lane.
    for (const s of [-1, 1]) {
      const z = s < 0 ? -25.2 : -16.3;
      for (let x = -811; x < -759; x += 2.6) {
        if (displays.some(d => Math.abs(x - d.x) < 4 && Math.abs(z - d.z) < 11)) continue;
        if (putBench(x, z, [0, -s])) P.block(x, z, SEATS * SP / 2, 0.46);
      }
    }
    for (const g of P.gates) {
      const [nx, nz] = g.n, [tx, tz] = g.t, reach = g.zone === 'hall' ? P.southEdge(g.p[0]) - P.zA(g.p[0]) - 2.2 : g.zone === 'old' ? 6.4 : g.zone === 'west' ? 7.4 : g.zone === 'end' ? 12.5 : 9.5;
      for (let along = -16.5; along <= 16.5; along += 3.3) {
        if (Math.abs(along) < 3.4) continue;
        for (let out = 3.1; out + 0.9 < reach; out += 3.1) {
          const x = g.p[0] + tx * along + nx * out, z = g.p[1] + tz * along + nz * out;
          const a = putBench(x - nx * 0.36, z - nz * 0.36, [-nx, -nz]), b = putBench(x + nx * 0.36, z + nz * 0.36, [nx, nz]);
          if (a || b) P.block(x, z, (SEATS * SP) / 2, 0.68, yaw(g.n));
        }
      }
    }
    benches.push(...P.lowerGate.seats);
    copies(shapes(bench), M.seat, benches, 'seats', null, shapes([[0, 0.44, 0.02, SEATS * SP - 0.06, 0.07, 0.48, black], [0, 0.74, -0.27, SEATS * SP - 0.06, 0.56, 0.06, black, -0.2], [-0.65, 0.2, -0.04, 0.06, 0.4, 0.4, chrome], [0.65, 0.2, -0.04, 0.06, 0.4, 0.4, chrome]]));
    copies(shapes([[0, 0.45, 0, 0.36, 0.05, 0.36, '#9a8876'], [0, 0.22, 0, 0.05, 0.42, 0.05, '#33363b'], [0, 0.02, 0, 0.3, 0.03, 0.3, '#33363b']]), M.seat, stools.map(([x, z, a, h]) => [x, FLOOR + (h ? 0.28 : 0), z, -a]), 'stools');
    // Keep bins and stationary travelers out of the approach to the counters.
    const inQueue = (x, z) => displays.some(d => {
      const [nx, nz] = d.gate.n, dx = x - d.x, dz = z - d.z, depth = dx * nx + dz * nz;
      return depth > 0 && depth < 6.8 && Math.abs(dx * nz - dz * nx) < 1.85;
    });
    const bins2 = []; for (let x = -800; x < -20; x += 31) { const z = x < JOIN ? mid(x) + 4.6 : E(P.L(x, 0)[0], 9.6)[1]; if (P.indoors(x, z) && !inQueue(x, z) && !P.taken(x, z, 0.5) && !P.shopAt(x, z, 0.5)) { bins2.push([x, FLOOR, z, 0]); P.round(x, z, 0.4); } }
    copies(shapes([[-0.24, 0.5, 0, 0.44, 1, 0.5, '#3c6b8f'], [0.24, 0.5, 0, 0.44, 1, 0.5, '#4a4d52'], [0, 1.02, 0, 0.94, 0.06, 0.54, '#c5c8cb']]), M.seat, bins2, 'bins');

    /* ============================================================ TRAVELERS: still figures, so the floor reads as an airport's */
    function figure(sitting, bag) {
      const g = { p: [], n: [], c: [], i: [] };
      const part = (id, shade, geo, m) => { if (m) m(geo); const k = g.p.length / 3; g.p.push(...geo.attributes.position.array); g.n.push(...geo.attributes.normal.array); for (let q = 0; q < geo.attributes.position.count; q++) g.c.push(id / 8, shade, 0); g.i.push(...[...geo.index.array].map((v) => v + k)); };
      const limb = (id, a, b, r0, r1, shade = 1) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), c = new THREE.CylinderGeometry(r1, r0, l, 7, 1); c.translate(0, l / 2, 0); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); c.translate(...a); part(id, shade, c); part(id, shade, new THREE.SphereGeometry(r1, 7, 5).translate(...b)); };
      const hip = sitting ? 0.52 : 0.92, z0 = sitting ? -0.08 : 0;
      for (const s of [-1, 1]) {
        if (sitting) { limb(2, [s * 0.1, hip, z0], [s * 0.11, 0.5, 0.4], 0.088, 0.07); limb(2, [s * 0.11, 0.5, 0.4], [s * 0.11, 0.1, 0.44], 0.066, 0.05); part(5, 1, new THREE.BoxGeometry(0.1, 0.08, 0.26).translate(s * 0.11, 0.05, 0.5)); }
        else { const f = s * 0.05; limb(2, [s * 0.1, hip, 0], [s * 0.11, 0.5, f * 0.6], 0.09, 0.066); limb(2, [s * 0.11, 0.5, f * 0.6], [s * 0.115, 0.1, f - 0.02], 0.062, 0.048); part(5, 1, new THREE.BoxGeometry(0.1, 0.08, 0.27).translate(s * 0.115, 0.05, f + 0.03)); }
      }
      const pts = [[0.02, -0.02], [0.155, 0], [0.165, 0.1], [0.15, 0.24], [0.185, 0.42], [0.18, 0.5], [0.075, 0.585], [0.055, 0.62], [0.02, 0.625]].map(([r, y]) => new THREE.Vector2(r, y));
      part(1, 1, new THREE.LatheGeometry(pts, 12), (q) => { q.scale(1.08, 1, 0.66); q.translate(0, hip, z0); });
      const sh = hip + 0.5, phone = !bag;
      for (const s of [-1, 1]) {
        const el = phone || sitting ? [s * 0.25, sh - 0.26, z0 + 0.08] : [s * 0.25, sh - 0.27, z0 - 0.03], ha = phone || sitting ? [s * 0.08, sh - 0.2, z0 + 0.3] : [s * 0.27, sh - 0.52, z0 + (s > 0 ? -0.12 : 0.05)];
        limb(1, [s * 0.19, sh - 0.03, z0], el, 0.056, 0.045, 0.94); limb(3, el, ha, 0.04, 0.032); part(3, 1, new THREE.SphereGeometry(0.042, 7, 5).translate(...ha));
      }
      if (phone) part(5, 1, new THREE.BoxGeometry(0.075, 0.14, 0.012).rotateX(-0.6).translate(0, sh - 0.16, z0 + 0.32));
      limb(3, [0, hip + 0.58, z0], [0, hip + 0.68, z0 + 0.01], 0.05, 0.048);
      const hy = hip + 0.79, hz = z0 + 0.025;
      part(3, 1, new THREE.SphereGeometry(0.1, 12, 9), (q) => { q.scale(0.88, 1.15, 0.98); q.translate(0, hy, hz); });
      part(4, 1, new THREE.SphereGeometry(0.108, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.56), (q) => { q.rotateX(-0.38); q.scale(0.92, 1.14, 1.02); q.translate(0, hy + 0.015, hz - 0.012); });
      if (bag) {
        // Spinner suitcase with recessed ribs, contrasting corners and a telescoping handle.
        const piece = (id, shade, x, y, z, w, h, d) =>
          part(id, shade, new THREE.BoxGeometry(w, h, d).translate(x, y, z));
        piece(6, 1, 0.33, 0.34, -0.23, 0.37, 0.53, 0.24);
        for (const x of [0.22, 0.33, 0.44]) piece(6, 0.62, x, 0.34, -0.355, 0.026, 0.41, 0.012);
        for (const x of [0.23, 0.43]) {
          piece(5, 5, x, 0.755, -0.15, 0.018, 0.34, 0.018);
          for (const z of [-0.32, -0.14]) piece(5, 0.55, x, 0.045, z, 0.052, 0.085, 0.07);
        }
        piece(5, 0.6, 0.33, 0.921, -0.15, 0.235, 0.035, 0.04);
        piece(5, 9, 0.425, 0.68, -0.165, 0.065, 0.11, 0.01);
        piece(6, 0.8, 0, 1.235, -0.175, 0.31, 0.425, 0.15);
        piece(6, 0.58, 0, 1.19, -0.26, 0.26, 0.17, 0.055);
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3)); geo.setIndex(g.i);
      return geo;
    }
    const pick = (list) => new THREE.Color(list[Math.floor(rnd() * list.length)]);
    const TOP = ['#2f4a6d', '#8e3b32', '#d9d4c7', '#3d4148', '#5b7a5c', '#c98a3d', '#7a8fa8', '#e6e2da', '#1f2226', '#6e4a63', '#2c6e73', '#bb5a3c'], LEG = ['#24304a', '#33363b', '#6f6350', '#1d1f23', '#49566b', '#8a7c66'], SKIN = ['#f0c8a4', '#d9a57c', '#b67c52', '#8d5a3a', '#5e3b26', '#e6b58e'], HAIR = ['#1c1512', '#3b2618', '#6d4a2a', '#a88552', '#8b8b8b', '#241a16'];
    const dress = (count) => Object.fromEntries([['iTop', TOP], ['iLeg', LEG], ['iSkin', SKIN], ['iHair', HAIR], ['iCase', ['#253c54', '#d3a32f', '#792831', '#426a66', '#3e4046', '#191c27', '#8e98a4']]].map(([name, list]) => { const a = new Float32Array(count * 3); for (let k = 0; k < count; k++) pick(list).toArray(a, k * 3); return [name, new THREE.InstancedBufferAttribute(a, 3)]; }));
    const small = (sitting) => { const g = { p: [], n: [], c: [], i: [] }; for (const [id, x, y, z, w, h, d] of sitting ? [[2, 0, 0.5, 0.18, 0.32, 0.14, 0.5], [2, 0, 0.26, 0.43, 0.3, 0.46, 0.11], [1, 0, 0.8, -0.08, 0.4, 0.56, 0.22], [3, 0, 1.28, -0.06, 0.17, 0.2, 0.18], [4, 0, 1.38, -0.08, 0.19, 0.12, 0.2]] : [[2, 0, 0.47, 0, 0.3, 0.92, 0.16], [1, 0, 1.18, 0, 0.44, 0.54, 0.22], [3, 0, 1.66, 0.02, 0.17, 0.22, 0.18], [4, 0, 1.77, 0, 0.19, 0.12, 0.2]]) { const b = new THREE.BoxGeometry(w, h, d).translate(x, y, z), k = g.p.length / 3; g.p.push(...b.attributes.position.array); g.n.push(...b.attributes.normal.array); for (let q = 0; q < 24; q++) g.c.push(id / 8, 1, 0); g.i.push(...[...b.index.array].map((v) => v + k)); } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3)); geo.setIndex(g.i); return geo; };
    P.settle();
    const stand = staff, roll = [];
    const place = (x, z, a, list) => { if (!P.taken(x, z, 0.38) && !P.riseAt(x, z) && P.free(x, z) && !inQueue(x, z) && !P.apron(x, z, 0.9) && !hold(x, z) && !keepClear.some((p) => Math.hypot(p[0] - x, p[1] - z) < 2.4)) { list.push([x, FLOOR, z, a, 0.93 + rnd() * 0.12]); P.round(x, z, list === roll ? 0.43 : 0.28); } };
    const crowd = lite ? 0.65 : 1;
    for (const g of P.gates) for (let k = 0; k < Math.round((3 + rnd() * 4) * crowd); k++) { const s = (rnd() - 0.5) * 9, d = 4.5 + rnd() * 5; place(g.p[0] + g.t[0] * s + g.n[0] * d, g.p[1] + g.t[1] * s + g.n[1] * d, yaw([-g.n[0], -g.n[1]]) + (rnd() - 0.5) * 1.6, rnd() < 0.5 ? stand : roll); }
    for (let x = -850; x < -25; x += (lite ? 6.8 : 4.2)) { const z = mid(x) + (rnd() - 0.5) * 8, ahead = rnd() < 0.5 ? 1 : -1; place(x + rnd() * 3, z, (ahead * Math.PI) / 2 + (rnd() - 0.5) * 0.9, rnd() < 0.72 ? roll : stand); if (rnd() < 0.46) place(x + 0.9, z + 0.5, rnd() * 6.3, stand); }
    for (let k = 0; k < 9; k++) place(P.stage.x - 2.8 + (k % 5) * 1.3 + rnd() * 0.5, P.zN(P.stage.x) + 8.2 + Math.floor(k / 5) * 2.6 + rnd() * 1.4, Math.PI + (rnd() - 0.5) * 0.7, stand);
    copies(figure(false, false), M.person, stand, 'standing', dress, small(false)); copies(figure(false, true), M.person, roll, 'walking', dress, small(false));
    const seated = sit.filter(() => rnd() < crowd).map(([x, z, a]) => [x, FLOOR - 0.02, z, a, 0.95 + rnd() * 0.08]);
    seated.push(...diners);
    copies(figure(true, false), M.person, seated, 'seated', dress, small(true));
    P.settle();

    /* ============================================================ FLIGHT BOARDS and gate screens: drawn again as flights change */
    const DW = 2048, DH = 2048, dc = document.createElement('canvas'); dc.width = DW; dc.height = DH;
    const dg = dc.getContext('2d'), live = new THREE.CanvasTexture(dc); live.colorSpace = THREE.SRGBColorSpace; live.anisotropy = 4;
    M.screen.map = live;
    // Pack the desk pair and the door strip above the existing departures board.
    // The reader reuses the flight panel, so all three change in the same frame.
    // Three rows of seven, then rows of five.
    const GW = 292, GH = 132;
    const gateCell = i => i < 21 ? [i % 7 * GW, Math.floor(i / 7) * GH] :
      [(i - 21) % 5 * GW, (3 + Math.floor((i - 21) / 5)) * GH];
    const uvOf = (x, y, w, h) => [x / DW, 1 - (y + h) / DH, (x + w) / DW, 1 - y / DH];
    displays.forEach((d, i) => {
      const [x, y] = gateCell(i), [nx, nz] = d.gate.n, [px, pz] = d.gate.p;
      show('screen', uvOf(x + 2, y + 2, GW - 4, 92), d.x, d.y, d.z, nx, nz, d.w, d.h);
      show('screen', uvOf(x + 2, y + 98, GW - 4, 32), px + nx * 0.27, 6.86, pz + nz * 0.27, nx, nz, 3.34, 0.49);
      if (d.reader) show('screen', uvOf(x + 2, y + 2, 156, 92), d.reader[0], FLOOR + 1.26, d.reader[1], nx, nz, 0.45, 0.28);
    });
    // Seven portrait panels share the top strip, six shorter panels share the bottom.
    // Only the flight area changes. Posters use the existing static texture.
    const overhead = { x: 0, y: 800, cols: 4, rows: 24, width: 292, height: 730 };
    const wall = { x: 1168, y: 800, cols: 3, rows: 24, width: 292, height: 730 };
    const wide = { x: 0, y: 1536, cols: 6, rows: 14, width: 340, height: 512 };
    const banks = [overhead, wall, wide];
    const boardFace = (bank, x, z, nx, nz, y, w, h) => {
      const { cols, width, height } = bank;
      show('screen', uvOf(bank.x, bank.y, width * cols, height), x, y, z, nx, nz, w, h);
      for (const s of bank === wall ? [-1] : [-1, 1]) {
        const offset = s * (w + w / cols) / 2;
        show('board', cells[posters[s < 0 ? 0 : 2]], x + nz * offset, y, z - nx * offset, nx, nz, w / cols - 0.02, h);
      }
    };
    // Panel beside the doorway on a broad concourse wall.
    for (const p of P.places) {
      if (p.kind !== 'restrooms' || p.w < 18) continue;
      const [nx, nz] = p.faces[0], out = p.d / 2 + 0.04;
      const x = p.x + nx * out + nz * p.w * 0.41, z = p.z + nz * out - nx * p.w * 0.41;
      color('#161722'); box('gloss', x, z, p.a, 2.24, 0.08, 5.17, 6.55);
      boardFace(wall, x + nx * 0.05 + nz * 0.26, z + nz * 0.05 - nx * 0.26, nx, nz, 5.24, 1.56, 1.24);
    }
    // Double-sided bank above the west concourse aisle.
    {
      const x = -681, z = mid(x), top = spines.some(([a, b]) => a < x && x < b) ? H.spine : LOW;
      color('#191c26'); box('gloss', x, z, Math.PI / 2, 6.88, 0.24, 6.96, 8.78, { bottom: true });
      for (const s of [-1, 1]) {
        box('plain', x, z + s * 2.7, 0, 0.09, 0.09, 8.78, top);
        boardFace(wide, x + s * 0.14, z, s, 0, 7.03, 5.04, 1.68);
      }
    }
    // Suspended bank in the bay east of the Gate 20 column, facing the hall.
    const gate20 = P.gates.find(g => g.ref === '20');
    if (gate20) {
      const x = gate20.p[0] + 4.8, z = P.zA(x) - 0.48;
      color('#282a32');
      box('gloss', x, z, 0, 4.4, 0.24, 6.65, 8.94, { bottom: true });
      box('plain', x, z, 0, 5.2, 0.35, 8.94, 9.1);
      for (const s of [-1, 1]) box('plain', x + s * 2.45, z, 0, 0.13, 0.25, 8.94, LOW + 0.5);
      boardFace(overhead, x, z - 0.14, 0, -1, 6.72, 2.8, 2.15);
      const marker = sign('split20', 404, 82, (g, w, h) => {
        g.fillStyle = YEL; g.fillRect(0, 0, w, h);
        g.fillStyle = INK; g.fillRect(w / 2, 6, 1, h - 12); g.font = 'bold 26px ' + FONT;
        g.fillText('← Gates 1–20', 12, 51); g.fillText('Gates 21–37 →', 214, 51, 180);
      });
      color('#e7e2d4'); box('panel', x, z + 0.16, 0, 4.84, 0.23, 9.04, LOW);
      color('#34343a'); box('plain', x, z, 0, 3.2, 0.18, 9.32, 10.01);
      show('sign', cells[marker], x, 9.35, z - 0.1, 0, -1, 3.12, 0.63);
    }
    let shown = '';
    function screens(info, rows, turn = 0, empty = 'No departures matched to gates', now = Date.now()) {
      const gates = displays.map(d => info(d.gate.ref));
      const ordered = rows.slice().sort((a, b) => (a.city === 'Pending') - (b.city === 'Pending') || alphabetical.compare(a.city, b.city) ||
        a.at - b.at || alphabetical.compare(a.number, b.number));
      const page = size => {
        const start = turn % Math.max(1, Math.ceil(ordered.length / size)) * size;
        return ordered.slice(start, start + size);
      };
      const panels = banks.map(b => page(b.cols * b.rows));
      const stamp = AUS.live?.replay && !rows.length ? 'Replay' :
        (AUS.live?.replay ? 'Replay · ' : '') + boardDate.format(now) + '   ' + clock(now);
      const key = JSON.stringify([gates, panels, empty, stamp]);
      if (key === shown) return false;
      shown = key;
      const rect = (x, y, w, h, ink) => { dg.fillStyle = ink; dg.fillRect(x, y, w, h); };
      const text = (s, x, y, px, width, ink = '#fff', weight = 600) => {
        dg.fillStyle = ink; dg.font = weight + ' ' + px + 'px ' + FONT;
        dg.fillText(s, x, y, width);
      };
      // Several stops go on two lines when one would squeeze the letters.
      const cities = (s, x, y, px, width, ink, weight) => {
        dg.font = weight + ' ' + px + 'px ' + FONT;
        const names = s.split(' / '), wide = t => dg.measureText(t).width;
        if (names.length < 2 || wide(s) <= width * 1.2) return text(s, x, y, px, width, ink, weight);
        const splits = names.slice(1).map((_, i) => [names.slice(0, i + 1).join(' / ') + ' /', names.slice(i + 1).join(' / ')]);
        const [a, b] = splits.sort((p, q) => Math.max(...p.map(wide)) - Math.max(...q.map(wide)))[0];
        const small = Math.max(px * 0.58, Math.min(px * 0.74, px * width / Math.max(wide(a), wide(b))));
        text(a, x, y - small * 0.52, small, width, ink, weight);
        text(b, x, y + small * 0.52, small, width, ink, weight);
      };
      dg.textBaseline = 'middle';
      rect(0, 0, DW, DH, '#091728');
      displays.forEach((d, i) => {
        const [x, y] = gateCell(i), f = gates[i], gate = d.gate.ref;
        const accent = f?.color || '#2977a2', carrier = f && airlines.get(f.number.slice(0, 2));
        const status = f?.status || '', time = f?.time && f.time !== '—' ? f.time : '';
        const alert = /delay|cancel|divert|^est\./i.test(status);
        // The left LCD is also visible on the pass reader. Keep the
        // destination large and the estimated time distinct from scheduled.
        rect(x, y, GW, 96, '#090f19');
        rect(x + 1, y + 1, 158, 94, '#0a3264');
        rect(x + 1, y + 1, 158, 5, accent);
        rect(x + 162, y + 1, 129, 94, '#f1f6fa');
        rect(x + 162, y + 1, 129, 5, accent);
        rect(x, y + 97, GW, 34, '#101d2e');
        rect(x + 2, y + 98, 49, 32, '#ffc642');
        text(gate, x + 12, y + 115, 23, 34, '#111b2a', 800);
        if (!f) {
          text('GATE ' + gate, x + 10, y + 24, 15, 132, '#b8dcff');
          text('Awaiting flight', x + 10, y + 50, 19, 139);
          text('details', x + 10, y + 72, 19, 139);
          text('AUS', x + 179, y + 38, 36, 94, '#173458', 800);
          text('Austin-Bergstrom', x + 172, y + 70, 13, 108, '#25476b');
          text('Gate information', x + 62, y + 115, 18, 209);
          return;
        }
        text(f.number, x + 9, y + 21, 19, 82, '#fff', 750);
        if (f.to && f.to !== f.city && !f.city.includes(' / ')) text(f.to, x + 109, y + 21, 16, 43, '#b8dcff');
        cities(f.city, x + 9, y + 48, 24, 141, '#fff', 700);
        text(time || 'Time pending', x + 9, y + 77, 19, 141, YEL);
        text(carrier?.name || f.number, x + 170, y + 33, 19, 112, '#152e50', 700);
        rect(x + 171, y + 51, 111, 2, accent);
        text(status === 'Time pending' && !time ? 'Departure' : status, x + 170, y + 73, 16, 112, alert ? '#923516' : '#13445c');
        text(f.number, x + 61, y + 115, 19, 72);
        cities(f.city, x + 142, y + 115, 19, 140, '#cde6ff', 600);
      });
      // Fill each column downwards before continuing on the next panel.
      banks.forEach((bank, index) => {
        const flights = panels[index], blue = bank === wall, compact = bank === wide;
        const { width, height, cols, rows: count, y } = bank;
        const rowH = compact ? 29 : 26, size = compact ? 17 : 14;
        const fields = compact ? [6, 60, 183, 229, 302] : [6, 99, 137, 173, 223, 246];
        const titles = compact ? ['AIRLINE', 'DESTINATION', 'FLIGHT', 'TIME', 'GATE'] :
          ['DESTINATION', 'AIRLINE', 'FLIGHT', 'TIME', 'GATE', 'STATUS'];
        const accent = blue ? '#fff' : '#ffda57';
        for (let col = 0; col < cols; col++) {
          const x = bank.x + col * width + 3, w = width - 6;
          rect(x, y, w, height, '#101328');
          if (blue) rect(x, y, w, 52, '#2051b7');
          else rect(x + 4, y + 4, 65, 44, '#355fa3');
          text('✈', x + 16, y + 27, 36, 44, accent);
          text('DEPARTURES', x + 78, y + 28, 28, w - 87, accent, 700);
          titles.forEach((title, i) => text(title, x + fields[i], y + 63, 11,
            (fields[i + 1] ?? w) - fields[i] - 4, accent));
          for (let i = 0; i < count; i++) {
            const f = flights[col * count + i], top = y + 74 + i * rowH, cy = top + rowH / 2;
            rect(x, top, w, rowH, i % 2 ? '#123b99' : '#2058c5');
            if (!f) continue;
            const badge = x + fields[compact ? 0 : 1], badgeW = compact ? 49 : 34;
            rect(badge, cy - 9, badgeW, 18, '#f4f6ff');
            const code = f.number.slice(0, 2);
            text(compact ? airlines.get(code)?.name.replace(/ Air Lines| Airlines/g, '') || code : code,
              badge + 2, cy, 13, badgeW - 4, '#122956', 800);
            text(f.city, x + fields[compact ? 1 : 0], cy, size, compact ? 119 : 89);
            text(f.number.slice(2), x + fields[2], cy, size, compact ? 42 : 32);
            text(compact && f.status === 'Est. +1 day' ? f.time + ' +1' : f.time, x + fields[3], cy, size, compact ? 69 : 46);
            text(f.gate, x + fields[4], cy, size, compact ? 28 : 19);
            if (!compact) text(f.status, x + fields[5], cy, 12, 37, /cancel|delay|est/i.test(f.status) ? '#ffdb64' : '#fff');
          }
          if (!flights.length) text(empty, x + 20, y + height / 2, 19, w - 40);
          text(stamp, x + (w - 206) / 2, y + height - 16, 16, 206, accent);
        }
      });
      live.needsUpdate = true;
      return true;
    }

    /* ============================================================ finish: signs, the light, the meshes */
    const sheetC = paint(SW, SH, (g, w, h) => { g.fillStyle = '#222'; g.fillRect(0, 0, w, h); for (const [x, y, cw, ch, draw] of todo) { g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip(); g.translate(x, y); draw(g, cw, ch); g.restore(); } }, false);
    M.sign.map = M.board.map = sheetC; if (used > SH) console.warn('inside: the sign sheet is full, ' + used + ' of ' + SH);
    M.board.color.setScalar(0.72);
    bucket();
    let triangles = 0;
    for (const key in bins) {
      const b = bins[key], g = new THREE.BufferGeometry(), n = b.p.length / 3, lit = new Float32Array(n * 2);
      if (!/^(glow|sign|screen|board)$/.test(b.name)) for (let k = 0; k < n; k++) { lightAt(b.p[k * 3] + b.n[k * 3] * 0.2, b.p[k * 3 + 1] + b.n[k * 3 + 1] * 0.2, b.p[k * 3 + 2] + b.n[k * 3 + 2] * 0.2, b.n[k * 3], b.n[k * 3 + 1], b.n[k * 3 + 2], tmp); lit[k * 2] = tmp[0]; lit[k * 2 + 1] = tmp[1]; }
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setAttribute('lit', new THREE.BufferAttribute(lit, 2)); g.setIndex(b.i);
      const m = new THREE.Mesh(g, M[b.name]); m.name = 'inside-' + key; group.add(m); triangles += b.i.length / 3;
    }
    for (const [arr, k, x, y, z] of many) { lightAt(x, y, z, 0, 0.6, 0, tmp); arr[k] = tmp[0] * 0.9; arr[k + 1] = tmp[1] * 0.86; }

    /* the glass itself: a faint sheen that grows at a slant */
    {
      const p = [], n = [], ix = [];
      for (const [a, b, y0, y1, m, rise = 0] of glassAt.concat(caseGlass)) {
        const k = p.length / 3, dx = m[0] * 0.02, dz = m[1] * 0.02;
        p.push(a[0] + dx, y0, a[1] + dz, b[0] + dx, y0 + rise, b[1] + dz,
          b[0] + dx, y1 + rise, b[1] + dz, a[0] + dx, y1, a[1] + dz);
        for (let q = 0; q < 4; q++) n.push(m[0], 0, m[1]);
        ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix);
      const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U,
        vertexShader: 'varying vec3 vP, vM; void main() { vP = position; vM = normal; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: `varying vec3 vP, vM; uniform vec3 uLamp, uDay; void main() { vec3 v = normalize( cameraPosition - vP ); float f = pow( 1.0 - abs( dot( v, normalize( vM ) ) ), 3.0 );
          gl_FragColor = vec4( uLamp * 0.24 + uDay * 0.1, 0.05 + 0.4 * f ); #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }`.replace('; #include <tone', ';\n #include <tone') });
      const m = new THREE.Mesh(g, mat); m.name = 'inside-panes'; m.renderOrder = 6; group.add(m);
    }

    /* the window table the shader reads: for each half meter of x, where the glass stands and from what height to what */
    {
      const d = new Float32Array(TW * 4 * 4);
      const put = (row2, x, z, y0, y1) => { const i = Math.floor((x - TX0) / TSTEP); if (i < 0 || i >= TW) return; const k = (row2 * TW + i) * 4; if (y1 <= y0 && d[k + 2] > d[k + 1]) return; d[k] = z; d[k + 1] = y0; d[k + 2] = y1; };
      for (let i = 0; i < TW; i++) { const x = TX0 + (i + 0.5) * TSTEP, xx = Math.max(-870.9, Math.min(-12, x)); const r = xx < JOIN ? [P.southEdge(xx), P.northEdge(xx)] : [E(P.L(xx, 0)[0], pod.v)[1], E(P.L(xx, 0)[0], -pod.v)[1]]; put(0, x, r[0], 1, 0); put(2, x, r[1], 1, 0); put(1, x, r[0], 1, 0); put(3, x, r[1], 1, 0); }
      for (const [a, b, y0, y1, n] of glassAt) {
        if (Math.abs(b[0] - a[0]) < 0.6) continue;
        const up = y0 > 9.9, row2 = (n[1] < 0 ? 0 : 2) + (up ? 1 : 0), lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
        for (let x = Math.ceil((lo - TX0) / TSTEP - 0.5) * TSTEP + TX0 + TSTEP / 2; x <= hi; x += TSTEP) put(row2, x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]), y0, y1);
      }
      const t = new THREE.DataTexture(d, TW, 4, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; U.uOpen.value = t;
    }
    /* soft shade on the floor round everything that stands on it */
    U.uFoot.value = (() => {
      const w = lite ? 2048 : 4096, h = Math.round((w * 104) / 880), k = w / 880, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      for (const [grow, a] of [[0.5, 0.1], [0.28, 0.14], [0.08, 0.2]]) for (const b of P.blocks) {
        g.save(); g.translate((b.x + 880) * k, (b.z + 66) * k); g.fillStyle = `rgba(0,0,0,${a})`;
        if (b.round) { g.beginPath(); g.arc(0, 0, Math.max(0.6, (b.r * 0.85 + grow) * k), 0, 7); g.fill(); } else { g.rotate(-Math.atan2(b.s, b.c)); g.fillRect(-(b.hu + grow) * k, -(b.hv + grow) * k, 2 * (b.hu + grow) * k, 2 * (b.hv + grow) * k); }
        g.restore();
      }
      const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
    })();
    group.traverse((m) => { m.castShadow = m.receiveShadow = false; m.matrixAutoUpdate = false; });

    /* ============================================================ the hour, and the mirrored floor */
    const c1 = new THREE.Color();
    function light(sun, hemi, dir, sky) {
      U.uDay.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.95).add(c1.copy(sun.color).multiplyScalar(sun.intensity * 0.2));
      U.uSun.value.copy(sun.color).multiplyScalar(sun.intensity * 0.42); U.uSunDir.value.copy(dir).normalize();
      if (sky) U.uSky.value.copy(sky);
      const day = Math.min(1, sun.intensity / 2.2);
      U.uLamp.value.setRGB(1.0, 0.86, 0.68).multiplyScalar(0.94 - 0.16 * day); U.uGlow.value = 1.15;
    }
    const eye = new THREE.PerspectiveCamera(), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), look = new THREE.Vector3();
    let target = null;
    function mirror(renderer, scene, camera, hidden) {
      if (!mirrored) return;
      const w = Math.max(64, Math.round(renderer.domElement.width / 2)), h = Math.max(64, Math.round(renderer.domElement.height / 2));
      if (!target) target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      else if (target.width !== w || target.height !== h) target.setSize(w, h);
      U.uMirror.value = target.texture;
      camera.getWorldDirection(look);
      eye.position.set(camera.position.x, 2 * FLOOR - camera.position.y, camera.position.z); eye.up.set(0, -1, 0);
      eye.lookAt(eye.position.x + look.x, eye.position.y - look.y, eye.position.z + look.z);
      eye.projectionMatrix.copy(camera.projectionMatrix); eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse); eye.updateMatrixWorld(); eye.matrixWorldInverse.copy(eye.matrixWorld).invert();
      U.uMirrorM.value.copy(bias).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
      const was = hidden.map((g) => g.visible), shadows = renderer.shadowMap.needsUpdate, back = renderer.getRenderTarget(), floors = group.children.filter((m) => /inside-(floor|carpet)/.test(m.name));
      for (const g of hidden) g.visible = false; for (const m of floors) m.visible = false;
      renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, eye); renderer.setRenderTarget(back);
      hidden.forEach((g, i) => { g.visible = was[i]; }); for (const m of floors) m.visible = true;
      renderer.shadowMap.needsUpdate = shadows;
    }
    return { group, used, light, mirror, nearTo, screens, displays, triangles, benches: benches.length, kiosks, cases, suitcases: roll.length, people: stand.length + roll.length + seated.length, uniforms: U };
  }
  AUS.inside.build = build;
})();
