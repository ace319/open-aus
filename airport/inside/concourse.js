/* Details along the public concourse, drawn from the walk-throughs in
   docs/TERMINAL-SHOPS.md. Fixtures go into the terminal's static mesh batches. */
(() => {
  const ink = '#20232b', bronze = '#b88453', cream = '#f3efe4', amber = '#ffdf9a';
  const sides = [-1, 1];
  window.AUS.inside.concourse = (P, kit) => {
    const { box, pipe, color, disc, lathe, show, cells, number, hold, posters, staff, art } = kit;
    const { FLOOR, deck, lowerGate } = P;
    const block = (c, x, z, w, d, y, h, mat = 'plain', a = 0) => {
      color(c); box(mat, x, z, a, w, d, y, y + h, { bottom: y > FLOOR + 0.5 });
    };
    const beam = (c, a, b, r, mat = 'gloss') => { color(c); pipe(mat, a, b, r, 8); };
    const post = (x, y, z, h, r, c) => beam(c, [x, y, z], [x, y + h, z], r);
    const round = (x, y, z, r, c) => { color(c); disc('plain', x, y, z, r, 18); };
    const nameplate = (text, bg, fg, height = 68) => cells[art('strip-' + text, 268, height, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.fillStyle = fg; g.font = 'bold 34px Arial, sans-serif'; g.textAlign = 'center';
      g.fillText(text, w / 2, h / 2 + 12, w - 24);
    })];

    // Twin escalators below the floor opening, with flush comb plates,
    // illuminated balustrades and glass guards along the open sides.
    {
      const { x, z, length, width } = lowerGate, lip = x + length / 2, back = x - length / 2;
      const side = width / 2, steel = '#a2aeba', ice = '#58eaff';
      const base = lowerGate.room.floor;
      block(ink, x, z, length, width, base - 0.25, 0.24);
      block('#525b66', back, z, 0.1, width, lowerGate.room.ceiling, FLOOR - lowerGate.room.ceiling);
      for (const s of sides) {
        const edge = z + s * side;
        block('#627582', x, edge, length, 0.11, 0.2, FLOOR - 0.16);
        kit.caseGlass.push([[back, edge], [lip, edge], FLOOR, FLOOR + 1, [0, s]]);
        for (let k = 0; k <= 6; k++) post(back + length * k / 6, FLOOR, edge, 1, 0.032, steel);
        block(steel, x, edge, length, 0.075, FLOOR + 1, 0.056, 'gloss');
        const lane = z + s * 0.77;
        block(steel, back - 0.43, lane, 0.86, 1.45, base, 0.015, 'gloss');
        block(steel, lip + 0.42, lane, 0.84, 1.45, FLOOR, 0.014, 'gloss');
        for (let k = 0; k < 20; k++) {
          const u = lip - (k + 0.5) * length / 20, top = FLOOR - Math.max(0, k - 1) * 0.195;
          block('#49525d', u, lane, length / 20, 1.45, top - 0.23, 0.23);
          block('#dfbd5e', u - 0.17, lane, 0.033, 1.37, top, 0.008);
        }
      }
      kit.caseGlass.push([[back, z - side], [back, z + side], FLOOR, FLOOR + 1, [1, 0]]);
      block(steel, back, z, 0.08, width, FLOOR + 1, 0.056, 'gloss');
      for (const offset of [-1.51, 0, 1.51]) {
        const point = (u, h) => [lip + u, FLOOR + h, z + offset];
        // Round the return end of each rubber handrail and inset the LED.
        const curve = (i, r) => point(0.33 + r * Math.sin(i * Math.PI / 10), 0.47 - r * Math.cos(i * Math.PI / 10));
        for (let i = 0; i < 10; i++) {
          beam(ink, curve(i, 0.45), curve(i + 1, 0.45), 0.052);
          beam(ice, curve(i, 0.37), curve(i + 1, 0.37), 0.034, 'glow');
        }
        const bottom = (i, r) => [back - 0.35 - r * Math.sin(i * Math.PI / 10),
          base + 0.47 - r * Math.cos(i * Math.PI / 10), z + offset];
        for (let i = 0; i < 10; i++) {
          beam(ink, bottom(i, 0.45), bottom(i + 1, 0.45), 0.052);
          beam(ice, bottom(i, 0.37), bottom(i + 1, 0.37), 0.034, 'glow');
        }
        const path = [[0.33, 0.92], [-0.39, 0.92], [-0.68, 0.86], [-length + 0.19, base - FLOOR + 0.92], [-length - 0.35, base - FLOOR + 0.92]];
        for (let i = 1; i < path.length; i++) {
          const [u, h] = path[i - 1], [v, k] = path[i];
          beam(ink, point(u, h), point(v, k), 0.052);
          beam(ice, point(u, h - 0.08), point(v, k - 0.08), 0.034, 'glow');
          beam(steel, point(u, h - 0.82), point(v, k - 0.82), 0.067);
          kit.caseGlass.push([[lip + u, z + offset], [lip + v, z + offset],
            FLOOR + h - 0.83, FLOOR + h - 0.06, [0, 1], k - h]);
        }
      }
      block('#dbd6d2', x + 2, z - 3.21, 14.7, 0.22, FLOOR, 6.38, 'panel');
      block('#fff0d2', x + 2, z - 3.07, 14.7, 0.09, FLOOR + 5.91, 0.07, 'glow');
      const pillar = lip + 1.05, wall = z - 1.94;
      block('#55575f', pillar, wall, 2.2, 0.56, FLOOR, 5.96, 'panel');
      for (const s of sides) show('sign', cells[number('13')], pillar + s * 0.095, FLOOR + 3.04, wall + 0.95, s, 0, 1.12, 1.12);
      block(ink, pillar, wall + 0.88, 0.16, 1.38, FLOOR + 3, 1.2);
      block(ink, pillar, wall + 0.32, 1.77, 0.09, FLOOR + 1.56, 0.92);
      const welcome = art('aus-welcome', 144, 68, (g, w, h) => {
        g.fillStyle = '#0876bf'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#79e3f2'; g.fillRect(0, h - 9, w, 9);
        g.fillStyle = '#ffffff'; g.font = 'bold 14px Arial'; g.fillText('Welcome to', 9, 19);
        g.font = 'bold 32px Arial'; g.fillText('AUSTIN', 8, 49);
      });
      show('sign', cells[welcome], pillar, FLOOR + 1.6, wall + 0.38, 0, 1, 1.68, 0.84);
      const sign = nameplate('Gate 13    ↓    Lower level', '#ffbf31', ink);
      for (const s of sides) post(lip, FLOOR + 3.2, z + s * 1.22, 3.2, 0.022, ink);
      block('#ffbf31', lip, z, 0.12, 3.25, FLOOR + 2.56, 0.68);
      for (const s of sides) show('sign', sign, lip + s * 0.07, FLOOR + 2.57, z, s, 0, 3.21, 0.66);
    }

    // Apron-level Gate 13. Upper and lower meshes use the same world
    // coordinates. The ceiling stops at the edge of the escalator opening.
    {
      const { room, foot, podium, seats } = lowerGate;
      const { west, east, north, south, entry, floor, ceiling } = room;
      const steel = '#b5b8bd', wall = '#f1eee6', dark = '#302f31';
      function fixture(c, x, z, w, d, h, height, mat = 'plain') {
        color(c); box(mat, x, z, 0, w, d, floor + h, floor + h + height, { bottom: h > 0.05 });
      }
      function area(x0, x1, z0, z1, mat) {
        const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
        fixture('#ffffff', x, z, x1 - x0, z1 - z0, -0.07, 0.07, mat);
        fixture('#f8f7f3', x, z, x1 - x0, z1 - z0, ceiling - floor, 0.14, 'ceil');
      }
      area(west, foot, north, entry, 'tile');
      area(west, east, entry, south, 'lounge');
      function partition(x, z, w, d, color = wall) {
        fixture(color, x, z, w, d, 0, ceiling - floor + 0.02);
        fixture(dark, x, z, w + 0.03, d + 0.03, 0, 0.13);
        fixture('#d6cfbd', x, z, w + 0.04, d + 0.04, 0.91, 0.063);
      }
      partition(west, (north + south) / 2, 0.15, south - north);
      partition((west + foot) / 2, north, foot - west, 0.15);
      partition(foot, (north + lowerGate.z - lowerGate.width / 2) / 2, 0.14, lowerGate.z - lowerGate.width / 2 - north);
      partition((foot + east) / 2, entry + 0.04, east - foot, 0.1);
      partition(east, (entry + south) / 2, 0.15, south - entry);
      partition((west + east) / 2, south, east - west, 0.15);
      for (const z of [-45.2, -42.7, -40, -36.75, -33.5, -30.25, -28.3]) {
        for (let x = west + 2.2; x < (z < entry ? foot : east); x += 4.5) {
          fixture(steel, x, z, 1.97, 0.32, 2.964, 0.041);
          fixture('#fbfeff', x, z, 1.88, 0.24, 2.948, 0.019, 'glow');
          fixture('#5e6160', x - 1.35, z, 0.11, 0.72, 2.987, 0.014);
        }
      }
      // One compact group of text panels in an existing sign-sheet row.
      const atlas = cells[art('lower-wayfinding', 600, 256, (g, w) => {
        const labels = [['↑     Gate 13     Boarding', '#ffc226', ink], ['↑     All gates', '#ffc226', ink],
          ['Do Not Enter', '#ffc226', ink], ['EXIT', '#08603f', '#a7ffbb']];
        g.textAlign = 'center'; g.font = 'bold 40px Arial, sans-serif';
        labels.forEach(([label, bg, fg], i) => {
          g.fillStyle = bg; g.fillRect(0, i * 64, w, 64);
          g.fillStyle = fg; g.fillText(label, w / 2, i * 64 + 46, w - 40);
        });
      })];
      const strip = (i, trim = 0) => {
        const [l, b, r, t] = atlas, dy = (t - b) / 4;
        return [l + trim * (r - l), t - dy * (i + 0.98), r - trim * (r - l), t - dy * (i + 0.02)];
      };
      function hanging(x, z, w, front, reverse) {
        fixture(ink, x, z, w + 0.055, 0.09, 2.33, 0.43);
        for (const s of sides) {
          post(x + s * w * 0.41, floor + 2.76, z, 0.24, 0.017, steel);
          show('sign', strip(s > 0 ? front : reverse), x, floor + 2.35, z + s * 0.05, 0, s, w, 0.39);
        }
      }
      hanging(west + 2.17, entry - 0.1, 3.55, 1, 0);
      hanging(west + 1.78, north + 1.76, 2.95, 2, 1);
      function exitDoor(x, z, dir) {
        fixture(dark, x, z, 1.38, 0.16, 0, 2.26);
        fixture('#454349', x, z + dir * 0.09, 1.24, 0.07, 0.03, 2.15);
        fixture(steel, x, z + dir * 0.14, 1.23, 0.04, 0.04, 0.31, 'gloss');
        fixture(steel, x, z + dir * 0.16, 1.17, 0.09, 1.04, 0.07, 'gloss');
        fixture('#195444', x, z, 0.55, 0.34, 2.27, 0.25);
        show('sign', strip(3, 0.38), x, floor + 2.28, z + dir * 0.18, 0, dir, 0.53, 0.23);
      }
      exitDoor(west + 1.75, north + 0.11, 1);
      exitDoor(east - 1.35, entry + 0.13, 1);
      exitDoor(west + 3.1, south - 0.1, -1);
      // Emergency cabinet and window at the tiled landing.
      fixture(steel, west + 0.16, entry - 0.96, 0.24, 0.59, 0.94, 0.64, 'gloss');
      fixture('#a02d2c', west + 0.29, entry - 0.96, 0.035, 0.46, 1.01, 0.5);
      for (const [d,h] of [[0.24,0.06],[0.06,0.24]]) fixture(cream, west + 0.32, entry - 0.96, 0.04, d, 1.26 - h / 2, h);
      fixture(ink, foot - 0.88, north + 0.11, 1.29, 0.1, 0.97, 1.16);
      fixture('#badaea', foot - 0.88, north + 0.17, 1.19, 0.03, 1.02, 1.06, 'glow');
      for (let j = 0; j < 12; j++) fixture(steel, foot - 0.88, north + 0.2, 1.19, 0.025, 1.05 + j * 0.088, 0.018);
      // Elevator doors and boarding podium. Neither leads out of the model.
      fixture(ink, -203.3, entry + 0.13, 1.84, 0.16, 0, 2.38);
      for (const s of sides) {
        fixture(steel, -203.3 + s * 0.415, entry + 0.22, 0.81, 0.04, 0.01, 2.27, 'gloss');
        fixture('#a48266', podium.x + s * 0.84, podium.z, 1.65, podium.d, 0, 1.05, 'wood');
        fixture(ink, podium.x + s * 0.85, podium.z, 0.08, 0.1, 1, 0.32);
        fixture(ink, podium.x + s * 0.85, podium.z, 0.56, 0.09, 1.23, 0.34);
      }
      fixture(dark, podium.x, podium.z, podium.w, podium.d + 0.03, 1.04, 0.08, 'gloss');
      show('sign', cells[number('13')], podium.x, floor + 1.48, entry + 0.13, 0, 1, 0.9, 0.9);
      // Contact shadows underneath the linked chair frames.
      for (const [x,,z,a] of seats) {
        color('#bdbab8'); box('lounge', x, z, a, 2.38, 0.65, floor, floor + 0.006);
      }
    }

    // Two flights of illuminated treads with a level break in the middle.
    // Keep the rails and the opening in the balcony aligned with the path.
    const { x, z, width, start, end, tread, steps, landing, y, radius } = deck;
    const half = width / 2, rise = (y - FLOOR) / steps, mid = start + steps * tread / 2;
    function rail(a, b) {
      const up = (p, dy) => [p[0], p[1] + dy, p[2]];
      beam(ink, up(a, 1.08), up(b, 1.08), 0.044);
      beam(bronze, up(a, 0.69), up(b, 0.69), 0.023);
      beam(ink, up(a, 0.32), up(b, 0.32), 0.022);
      const count = Math.ceil(Math.hypot(a[0] - b[0], a[2] - b[2]) / 1.25);
      for (let k = 0; k <= count; k++) {
        const q = a.map((v, i) => v + (b[i] - v) * k / count);
        beam(ink, q, up(q, 1.08), 0.026);
      }
    }
    const turnZ = deck.centerZ(end);
    function treadSection(u, v, h) {
      const a = deck.centerZ(u), b = deck.centerZ(v), top = FLOOR + h;
      color('#eeeae1');
      kit.quad('plain', [u, top, a + half], [v, top, b + half], [v, top, b - half], [u, top, a - half]);
      block(cream, u, a, 0.022, width, FLOOR, h);
      block('#fffaf1', u - 0.015, a, 0.02, width - 0.1, top - 0.105, 0.083, 'glow');
      for (const s of sides) {
        const p = [u, FLOOR + P.riseAt(u, a), a + s * half], q = [v, FLOOR + P.riseAt(v, b), b + s * half];
        const wall = [[u, FLOOR, p[2]], [v, FLOOR, q[2]], [v, top, q[2]], [u, top, p[2]]];
        color(cream); kit.quad('plain', ...(s > 0 ? wall : wall.reverse()));
        const up = (r, dy) => [r[0], r[1] + dy, r[2]];
        beam(cream, up(p, 1.07), up(q, 1.07), 0.05);
        beam(cream, up(p, 0.22), up(q, 0.22), 0.034);
        const posts = Math.ceil((v - u) / 0.16);
        for (let k = 0; k < posts; k++) {
          const t = k / posts, r = p.map((c, j) => c + (q[j] - c) * t);
          beam(cream, up(r, 0.18), up(r, 1.07), 0.021);
        }
      }
    }
    for (let i = 0; i < steps; i++) {
      const u = start + i * tread + (i >= steps / 2 ? landing : 0);
      treadSection(u, u + tread, (i + 1) * rise);
    }
    treadSection(mid, mid + landing, rise * steps / 2);
    block(cream, x, turnZ, width, width, FLOOR, y - FLOOR);
    block('#d7c6a5', x, (turnZ + half + z - radius) / 2, width, z - radius - turnZ - half, y - 0.24, 0.24);
    for (const s of sides) rail([x + s * half, y, turnZ + half], [x + s * half, y, z - radius + 0.1]);
    rail([end, y, turnZ - half], [x + half, y, turnZ - half]);
    rail([x + half, y, turnZ - half], [x + half, y, turnZ + half]);

    // The gap in the parapet faces the stair landing. A lower, open guard
    // leaves a view across the concourse from the tables above.
    color('#ad8465'); disc('plain', x, y, z, 7.8 * P.bar.size, 64);
    const gap = Math.asin(half / (radius + 0.45));
    const edge = (a) => [x + Math.sin(a) * (radius + 0.45), y, z - Math.cos(a) * (radius + 0.45)];
    let prev = edge(gap);
    for (let k = 1; k <= 44; k++) {
      const next = edge(gap + k * (2 * Math.PI - 2 * gap) / 44);
      rail(prev, next); prev = next;
    }
    color('#26282d'); lathe('gloss', x, z, [[1.1, y], [1.1, y + 0.78]], 26);
    round(x, y + 0.79, z, 1.15, bronze);
    // Arching fronds around the planter and warm pendants over the tables.
    round(x, y + 0.8, z, 1.04, '#48342a');
    for (let k = 0; k < 48; k++) {
      const a = k * 2.4, dx = Math.cos(a), dz = Math.sin(a), reach = 0.55 + (k % 7) * 0.1;
      const h = y + 1.9 - reach * 0.6 + k % 4 * 0.08;
      const stem = [x + dx * reach * 0.54, y + 0.8, z + dz * reach * 0.54];
      const leaf = s => [x + dx * reach * 0.81 - s * dz * 0.1, h, z + dz * reach * 0.81 + s * dx * 0.1];
      const tip = [x + dx * reach, h + 0.55 - reach * 0.54, z + dz * reach];
      color(['#48714c', '#759541', '#2f6049'][k % 3]);
      kit.quad('plain', stem, leaf(1), tip, leaf(-1));
      kit.quad('plain', stem, leaf(-1), tip, leaf(1));
    }
    for (const [tx, tz, a] of deck.tables) {
      const top = [x + Math.sin(a) * 6.8 * P.bar.size, 14.42, z - Math.cos(a) * 6.8 * P.bar.size];
      beam(ink, top, [tx, 14.42, tz], 0.034);
      post(tx, y + 2.47, tz, 14.42 - y - 2.47, 0.012, ink);
      color(bronze); lathe('gloss', tx, tz, [[0.28, y + 2.27], [0.08, y + 2.5]], 12);
      color(amber); lathe('glow', tx, tz, [[0, y + 2.2], [0.25, y + 2.27]], 12);
    }
    function diningTable(tx, ty, tz, a, fabric) {
      round(tx, ty + 0.035, tz, 0.3, ink);
      post(tx, ty, tz, 0.74, 0.065, ink);
      color(bronze); lathe('gloss', tx, tz, [[0.49, ty + 0.72], [0.49, ty + 0.78]], 18);
      round(tx, ty + 0.78, tz, 0.49, '#e4bd8a');
      block(cream, tx, tz, 0.14, 0.12, ty + 0.78, 0.17);
      for (const s of sides) {
        const dx = Math.cos(a) * s, dz = Math.sin(a) * s;
        const bx = tx + dx * 0.8, bz = tz + dz * 0.8, turn = Math.atan2(dx, dz);
        block(fabric, bx, bz, 0.47, 0.46, ty + 0.43, 0.085, 'plain', turn);
        block(fabric, bx + dx * 0.22, bz + dz * 0.22, 0.47, 0.07, ty + 0.49, 0.42, 'plain', turn);
        for (const u of sides) for (const v of sides) {
          post(bx + 0.17 * (dx * u - dz * v), ty, bz + 0.17 * (dz * u + dx * v), 0.43, 0.018, ink);
        }
        post(tx + dx * 0.27, ty + 0.78, tz + dz * 0.27, 0.14, 0.05, cream);
      }
    }
    const diners = [];
    for (const [tx, tz, a] of deck.tables) {
      diningTable(tx, y, tz, a, '#16555d');
      if (a < 4.5) diners.push([tx + Math.cos(a) * 0.8, y, tz + Math.sin(a) * 0.8, -Math.PI / 2 - a, 0.96]);
    }
    for (let k = 0; k < 12; k++) {
      const a = k * Math.PI / 6;
      if (a < 1.1 || a > 5.4) continue;
      const tx = x + 9.65 * Math.sin(a), tz = z - 9.65 * Math.cos(a);
      if (P.taken(tx, tz, 1.23) || hold(tx, tz)) continue;
      diningTable(tx, FLOOR, tz, a, '#29353a');
      P.round(tx, tz, 1.08);
    }
    // Menu stand and a row of occupied stools at the circular counter.
    const menuX = x - 8.7;
    block(ink, menuX, z + 2, 0.11, 0.72, FLOOR, 1.68);
    show('sign', cells[posters[1]], menuX - 0.07, FLOOR + 0.44, z + 2, -1, 0, 0.64, 1.17);
    P.round(menuX, z + 2, 0.38);
    for (let k = 0; k < 18; k += 3) {
      const a = k * Math.PI / 9;
      diners.push([x + Math.cos(a) * 6.45 * P.bar.size, FLOOR + 0.28, z + Math.sin(a) * 6.45 * P.bar.size, -Math.PI / 2 - a, 0.98]);
    }
    for (const a of [0.4, 2.5, 3.6, 5.5]) staff.push([x + Math.sin(a) * 5.75, FLOOR, z + Math.cos(a) * 5.75, a, 1]);

    // Leave each restaurant's central approach open. The end tables and
    // ordering stations face along the local storefront, even on the bend.
    for (const p of P.places) {
      const order = /^(diamonds|chicken)$/.test(p.design);
      if (!order && !/^(flights|vino|cellar|blues|diner|ribbed|timber)$/.test(p.design)) continue;
      const [nx, nz] = p.faces[0];
      const out = p.d / 2 + 1.46;
      for (const s of sides) {
        const u = s * p.w * 0.31;
        const tx = p.x + nx * out + nz * u, tz = p.z + nz * out - nx * u;
        if (P.taken(tx, tz, 1.13) || P.counterAt(tx, tz, 1.7) !== p || P.shopAt(tx, tz) || hold(tx, tz) || !P.indoors(tx, tz)) continue;
        if (order) {
          if (s < 0) {
            block(ink, tx, tz, 0.62, 0.46, FLOOR, 0.06, 'gloss', p.a);
            block(cream, tx, tz, 0.26, 0.17, FLOOR, 1.24, 'plain', p.a);
            block(cream, tx, tz, 0.58, 0.18, FLOOR + 0.89, 0.98, 'gloss', p.a);
            block(ink, tx + nx * 0.1, tz + nz * 0.1, 0.5, 0.05, FLOOR + 1.02, 0.8, 'plain', p.a);
            show('sign', cells['s' + p.name], tx + nx * 0.13, FLOOR + 1.64, tz + nz * 0.13, nx, nz, 0.45, 0.1);
            for (const h of [1.15, 1.33, 1.51]) {
              block(h === 1.15 ? p.accent : '#91cecd', tx + nx * 0.13, tz + nz * 0.13, 0.37, 0.01, FLOOR + h, 0.09, 'glow', p.a);
            }
            P.round(tx, tz, 0.39);
          } else {
            for (const k of sides) {
              const qx = tx + k * nx * 0.84, qz = tz + k * nz * 0.84;
              round(qx, FLOOR + 0.03, qz, 0.2, ink);
              post(qx, FLOOR, qz, 1, 0.042, ink);
            }
            block(ink, tx, tz, 0.035, 1.68, FLOOR + 0.89, 0.065, 'plain', p.a);
            P.block(tx, tz, 0.19, 1.02, p.a);
          }
        } else {
          diningTable(tx, FLOOR, tz, -p.a, p.design === 'diner' ? '#ab3124' : ink);
          P.round(tx, tz, 1.08);
          diners.push([tx + s * nz * 0.8, FLOOR, tz - s * nx * 0.8, p.a - s * Math.PI / 2, 1]);
        }
      }
    }

    // Illuminated refrigeration and vending. The case glass uses the same
    // reflection pass as the airport windows. Keep the footprint solid.
    const cases = [];
    function cooler(x, z, a, width, title, trim, stock, vending, labelHeight) {
      const nx = Math.sin(a), nz = Math.cos(a);
      const at = (u, v) => [x + nz * u + nx * v, z - nx * u + nz * v];
      const inset = vending ? 0.14 : 0;
      const shelf = width - 0.14 - inset * 2;
      const front = (u, v, w, h, bottom, c, mat = 'plain') => block(c, ...at(u, v), w, 0.05, FLOOR + bottom, h, mat, a);
      const panel = (uv, u, y, w, h) => {
        const [px, pz] = at(u, 0.401);
        show('sign', uv, px, FLOOR + y, pz, nx, nz, w, h);
      };
      block(trim, x, z, width, 0.78, FLOOR, 2.18, 'gloss', a);
      panel(nameplate(title, trim, cream, labelHeight), 0, 1.88, width - 0.05, 0.26);
      panel(kit.interiors.stock(stock), -inset, 0.34, shelf, 1.45);
      for (const s of sides) front(-inset + s * shelf / 2, 0.42, 0.028, 1.51, 0.32, '#b9f4ff', 'glow');
      for (let j = 0; j <= 4; j++) front(-inset, 0.425, shelf, 0.035, 0.32 + j * 0.365, '#242830');
      if (vending) {
        front(width / 2 - 0.19, 0.42, 0.22, 0.46, 1.05, ink);
        front(width / 2 - 0.19, 0.45, 0.16, 0.25, 1.21, '#8fe4ff', 'glow');
        front(0, 0.425, width * 0.6, 0.14, 0.1, ink);
      }
      kit.caseGlass.push([at(-inset - shelf / 2, 0.45), at(-inset + shelf / 2, 0.45), FLOOR + 0.34, FLOOR + 1.8, [nx, nz]]);
      P.block(x, z, width / 2, 0.46, a);
      cases.push([x, z]);
    }
    // Gate 13, east of the landing. The pop-up has two back bays and
    // a short return. Leave the gap between the spinner and the cases open.
    {
      const x = -190, z = -46.36, oak = '#873f24';
      cooler(x - 3.16, z, 0, 1.38, 'MOBILE ACCESSORIES', '#174365', 'tech', true, 82);
      cooler(x + 3.05, z, 0, 1.32, 'TRADING CARDS', '#832638', 'news', true, 82);
      const header = nameplate('Market [512]', '#c2c941', '#ffffff', 82);
      function bay(cx, cz, a, stock) {
        const nx = Math.sin(a), nz = Math.cos(a);
        const at = (u, v) => [cx + nz * u + nx * v, cz - nx * u + nz * v];
        const piece = (c, u, v, w, d, y, h, mat) => block(c, ...at(u, v), w, d, FLOOR + y, h, mat, a);
        const face = (uv, v, y, w, h) => {
          const [px, pz] = at(0, v);
          show('sign', uv, px, FLOOR + y, pz, nx, nz, w, h);
        };
        piece('#777879', 0, 0, 1.76, 0.51, 0, 0.14, 'gloss');
        piece(oak, 0, 0, 1.8, 0.6, 0.14, 2.36, 'wood');
        piece('#dea363', 0, 0.31, 1.62, 0.03, 0.25, 1.78);
        piece(ink, 0, 0.33, 1.69, 0.07, 2.08, 0.38);
        face(header, 0.37, 2.11, 1.63, 0.32);
        face(kit.interiors.stock(stock), 0.34, 0.28, 1.56, 1.65);
        // Stacked souvenir tumblers along the edge of the shirt displays.
        for (let j = 0; j < 4; j++) {
          const [px, pz] = at(-0.68 + j * 0.135, 0.46);
          post(px, FLOOR + 1.13, pz, 0.18, 0.055, ['#ad2320', '#263f6a', cream, '#bc3e2a'][j]);
          post(px, FLOOR + 1.31, pz, 0.018, 0.06, ink);
        }
        for (const y of [0.24, 1.08, 1.94]) {
          piece(oak, 0, 0.43, 1.64, 0.28, y, 0.05, 'wood');
          piece('#ffedbc', 0, 0.55, 1.55, 0.025, y - 0.02, 0.02, 'glow');
        }
        P.block(...at(0, 0.13), 0.9, 0.44, a);
      }
      bay(x - 0.9, z, 0, 'shirts');
      bay(x + 0.9, z, 0, 'jerseys');
      bay(x + 1.5, z + 1.48, -Math.PI / 2, 'shirts');
      const rx = x - 0.85, rz = z + 2.26;
      const souvenirs = cells[art('souvenirs', 112, 148, (g, w, h) => {
        g.fillStyle = '#23242a'; g.fillRect(0, 0, w, h);
        g.textAlign = 'center'; g.font = 'bold 12px Arial';
        g.fillStyle = cream; g.fillText('A U S T I N', w / 2, 14);
        for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
          const u = 12 + 22 * i, v = 24 + 25 * j;
          g.strokeStyle = '#c0b4a2'; g.beginPath(); g.arc(u, v, 4, 0, Math.PI * 2); g.stroke();
          g.fillStyle = ['#ae3933', '#da9935', '#408884', '#4260a2'][(i + j) % 4];
          g.fillRect(u - 8, v + 3, 16, 14);
          g.fillStyle = cream; g.fillText('★', u, v + 14);
        }
      })];
      block(ink, rx, rz, 0.62, 0.62, FLOOR, 1.55);
      for (const s of sides) {
        show('sign', souvenirs, rx, FLOOR + 0.17, rz + 0.315 * s, 0, s, 0.55, 1.32);
        show('sign', souvenirs, rx + 0.315 * s, FLOOR + 0.17, rz, s, 0, 0.55, 1.32);
      }
      P.block(rx, rz, 0.32, 0.32);
    }
    for (const p of P.places) {
      if (p.kind === 'restrooms' && p.x > P.JOIN) {
        const z = p.z + p.d / 2 + 0.47;
        cooler(p.x - 1.76, z, 0, 1.19, 'COLD DRINKS', '#1d517e', 'drinks', true);
        cooler(p.x + 1.76, z, 0, 1.19, 'SNACKS', '#ad4660', 'pantry', true);
      }
      if (p.design !== 'round') continue;
      const wall = p.x + p.w / 2;
      cooler(wall + 0.42, p.z + 0.9, Math.PI / 2, 2.36, 'HEART OF AUSTIN', '#182522', 'drinks', false);
      // Suspended festoon lights over the dining area beside Jo's.
      for (let j = 0; j < 4; j++) {
        const z = p.z + 2.4 - j * 2.85;
        const point = t => [wall + t * 10.6, FLOOR + 4 - 2.85 * t * (1 - t), z];
        const last = point(1);
        beam(ink, last, [last[0], P.roofAt(last[0], z), z], 0.014);
        for (let i = 1; i <= 14; i++) {
          const b = point(i / 14);
          beam(ink, point((i - 1) / 14), b, 0.017, 'plain');
          post(b[0], b[1] - 0.09, z, 0.09, 0.032, ink);
          color('#ffe6ad'); lathe('glow', b[0], z, [[0, b[1] - 0.22], [0.073, b[1] - 0.16], [0.03, b[1] - 0.08]], 7);
        }
      }
    }

    // Standing digital displays along the edges of the main aisle.
    const kiosks = [];
    for (const u of [-64, -49, -32, -18, 4, 19, 34]) {
      for (const side of sides) {
        const [px, pz] = P.E(u, side * 8.8);
        if (P.taken(px, pz, 0.93) || P.apron(px, pz, 1.6) || hold(px, pz) || !P.indoors(px, pz)) continue;
        block(ink, px, pz, 0.45, 1.34, FLOOR, 2.78, 'gloss');
        block('#41454e', px, pz, 0.52, 1.42, FLOOR, 0.14);
        for (const s of sides) {
          block('#9be5ff', px + s * 0.23, pz, 0.025, 1.08, FLOOR + 2.63, 0.022, 'glow');
          show('sign', cells[posters[(kiosks.length + s + 1) % 3]], px + s * 0.24,
            FLOOR + 0.39, pz, s, 0, 1.13, 2.15);
        }
        P.block(px, pz, 0.26, 0.71);
        kiosks.push([px, pz]);
        break;
      }
    }
    return { diners, kiosks, cases };
  };
})();
