/* The inside of the Barbara Jordan Terminal, as a plan: where the floor is, where the walls and windows are, where each
   gate's door opens, and where a visitor can walk. No drawing here, so the tests can check it on its own.

   Every outline comes from pieces/terminal.js (AUS.terminal.outline and .doors), in the airport's own meters, so the
   windows inside are the windows outside and an aircraft seen through one is where the aerial view has it.

   West of x = -181.7 the building is one long ribbon, so its floor is a north and a south edge for each x. The 2019
   expansion east of that is a slab in its own slightly turned frame (u along it, v across it).

   HEIGHTS in meters above the apron: floor 4.2, the low ceiling over the gate seats 10.2, and "wells" where the roof is
   higher and light comes in from the side: the west end, two spines on the west concourse, the great hall, the old
   concourse and the expansion's nave. */
(() => {
  const AUS = (window.AUS = window.AUS || {});
  const FLOOR = 4.2, LOW = 10.2, EYE = 1.62, CELL = 0.5, REACH = 0.42;
  const GX0 = -873, GX1 = -8, GZ0 = -100, GZ1 = 34, NX = (GX1 - GX0) / CELL, NZ = (GZ1 - GZ0) / CELL;

  const byX = (rows) => rows.slice().sort((a, b) => a[0] - b[0]);
  function lerpAt(rows, x) {
    if (x <= rows[0][0]) return rows[0][1];
    for (let i = 1; i < rows.length; i++) if (x <= rows[i][0]) {
      const a = rows[i - 1], b = rows[i];
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
    }
    return rows[rows.length - 1][1];
  }

  function plan(outline, doors) {
    const { ext, old, hall, west, end } = outline;
    const TIP = hall.arc[0], SEAM = -327, JOIN = -181.7;
    const c0 = Math.cos(ext.th), s0 = Math.sin(ext.th);
    const E = (u, v) => [ext.o[0] + u * c0 + v * s0, ext.o[1] - u * s0 + v * c0];
    const L = (x, z) => { const dx = x - ext.o[0], dz = z - ext.o[1]; return [dx * c0 - dz * s0, dx * s0 + dz * c0]; };

    /* ---- the ribbon: north and south edges */
    const nCon = byX(west.north), sCon = byX(west.south), diag = byX(west.diag), nEnd = byX(end.north), sEnd = byX(end.south);
    const shops = byX(hall.shops), arc = byX(hall.arc), north = byX(hall.north), out = byX(hall.out);
    const bayW = byX(old.bayWest), bay = byX(old.bay), upW = byX(old.southWest), up = byX(old.south);
    const DRUM = [[-273.4, -29.0], [-268.9, -32.9], [-266.3, -35.5], [-263.7, -38.7], [-262.7, -41.9], [-262.1, -46.45], [-260.5, -47]];
    const joinZ = lerpAt(sCon, end.x1), corner = end.south[end.south.length - 1];
    function northEdge(x) {
      if (x < nEnd[nEnd.length - 1][0]) return lerpAt(nEnd, x);
      if (x < -615.4) return lerpAt(nCon, x);
      if (x < -584.3) return lerpAt(diag, x);
      if (x < SEAM) return lerpAt(shops, x);
      if (x < -273.4) return -17 - 0.5 * Math.min(1, (x - SEAM) / 27);
      return x < -260.5 ? lerpAt(DRUM, x) : -47;
    }
    function southEdge(x) {
      if (x < -869.5) return end.z1;
      if (x < corner[0]) return lerpAt(sEnd, x);
      if (x < end.x1) return end.z1;
      if (x < TIP[0]) return lerpAt(sCon, x);
      if (x < SEAM) return lerpAt(out, x);
      return x < -300 ? lerpAt(bayW, x) : lerpAt(bay, x);
    }
    const upper = (x) => (x < -300 ? lerpAt(upW, x) : lerpAt(up, x));   // the old concourse's inner, taller wall
    const zA = (x) => lerpAt(arc, x), zN = (x) => lerpAt(north, x);

    /* ---- the expansion */
    const { pod, hall: nave } = ext;
    const inNode = (u, v) => (v > 0 ? ext.south : ext.north).some(([a, b]) => u > a && u < b);
    function inExt(u, v) {
      if (u < pod.u0 || u > pod.u1) return false;
      if (Math.abs(v) < pod.v) return true;
      return inNode(u, v) && v > ext.nodeN && v < ext.nodeS;
    }
    function indoors(x, z) {
      if (x > -871 && x < JOIN) return z > northEdge(x) && z < southEdge(x);
      return x >= JOIN - 1.5 && inExt(...L(x, z));
    }
    /* ceilings hang just under the roofs, wherever the building puts them */
    const { tops } = outline, H = { end: tops.end - 1.4, spine: tops.spine - 0.5, hall: tops.hall - 0.8, old: tops.old - 0.6, nave: tops.nave - 1.45, node: 11.2, bay: 8.4 };
    /** how high the inside goes here */
    function roofAt(x, z) {
      if (x >= JOIN) { const [u, v] = L(x, z); return Math.abs(v) < nave.v && u > nave.u0 && u < nave.u1 ? H.nave : Math.abs(v) > pod.v ? H.node : LOW; }
      if (x < end.x1) return z > end.z0 && z < end.z1 && x > end.x0 ? H.end : LOW;
      if (x < TIP[0]) return z > west.sz[0] && z < west.sz[1] && west.spines.some(([a, b]) => x > a && x < b) ? H.spine : LOW;
      if (x < SEAM) return z > zN(x) && z < zA(x) ? H.hall : LOW;
      return z < upper(x) ? H.old : H.bay;
    }
    const zoneAt = (x) => (x < end.x1 ? 'end' : x < TIP[0] ? 'west' : x < SEAM ? 'hall' : x < JOIN ? 'old' : 'east');

    /* ---- the outer walls. win: panes along the wall as [from, to, sill, head] */
    const walls = [];
    function wall(a, b, win = [], o = {}) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.08) return;
      const t = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let n = [-t[1], t[0]];
      if (!indoors(m[0] + n[0] * 0.6, m[1] + n[1] * 0.6)) n = [-n[0], -n[1]];
      const top = o.top || LOW;
      walls.push({ a, b, len, t, n, top, zone: o.zone || zoneAt(m[0]), kind: o.kind || (win.length ? 'glass' : 'solid'),
        win: (win === 'full' ? [[0.05, len - 0.05, o.sill, o.head]] : win).map((w) => [w[0], w[1], Math.max(w[2], FLOOR + 0.04), Math.min(w[3], top)]) });
    }
    const chain = (pts, win, o) => { for (let i = 1; i < pts.length; i++) wall(pts[i - 1], pts[i], typeof win === 'function' ? win(pts[i - 1], pts[i]) : win, o); };
    const within = (rows, x0, x1) => [[x0, lerpAt(rows, x0)], ...rows.filter((p) => p[0] > x0 + 0.05 && p[0] < x1 - 0.05), [x1, lerpAt(rows, x1)]];
    const ribbon = { sill: 4.5, head: 9.7 };
    // the west end
    chain(nEnd, 'full', ribbon); wall([-820.4, -43.9], [-820.4, -33.3]);
    wall([-871.4, -42.6], [-871.4, end.z0], 'full', ribbon);
    wall([end.x0, end.z0], [end.x0, end.z1], 'full', { sill: 4.4, head: 9.6 });
    wall([-869.5, end.z1], [-869.5, 11.3], 'full', ribbon);
    chain(sEnd, 'full', ribbon);
    chain([corner, [corner[0], end.z1], [end.x1, end.z1], [end.x1, joinZ]], 'full', ribbon);
    // the west concourse
    chain(nCon, 'full', ribbon); chain(within(sCon, end.x1, TIP[0]), 'full', ribbon);
    chain(diag, [], { kind: 'shops' });
    // the great hall
    chain(within(out, TIP[0], SEAM), 'full', { sill: 4.6, head: 9.0 });
    chain(within(shops, -584.3, SEAM), [], { kind: 'shops' });
    wall([SEAM, lerpAt(shops, SEAM)], [SEAM, -17]);
    // the old concourse: a pane to every 9.1 m
    const panes = (a, b) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 9.144)), m = len / n; return Array.from({ length: n }, (_, k) => [k * m + 0.55, (k + 1) * m - 0.55, 5.0, 7.9]); };
    wall([SEAM, 12.6], [SEAM, lerpAt(bayW, SEAM)], [], { top: 8.4, zone: 'old' });
    chain(bayW, panes, { top: 8.4 }); chain(within(bay, -300, JOIN), panes, { top: 8.4 });
    chain([[SEAM, -17], [-300, -17.5], [-273.4, -17.5]], [], { kind: 'shops', top: H.old });
    chain([[-273.4, -17.5], ...DRUM], [], { top: H.old });
    wall([-260.5, -47], [JOIN, -47], [], { kind: 'shops', top: H.old });
    // the expansion
    const eastWall = (u0, v0, u1, v1, win, o = {}) => wall(E(u0, v0), E(u1, v1), win, { zone: 'east', ...o });
    for (const [a, b] of [[-pod.v, L(JOIN, -47)[1]], [L(JOIN, lerpAt(bay, JOIN))[1], pod.v]]) if (b - a > 0.1) eastWall(pod.u0, a, pod.u0, b, []);
    const side = (nodes, v, vNode, glass) => {
      let u = pod.u0;
      const run = (a, b) => { const len = b - a; if (len > 0.05) eastWall(a, v, b, v, len > 5 ? (Math.abs(b - pod.u1) < 0.1 ? [[0.25, len - 0.25, FLOOR, 10.2]] : [[1.2, len - 1.2, 5.0, 8.2]]) : Math.abs(b - pod.u1) < 0.1 ? [[0.25, len - 0.25, FLOOR, 10.2]] : []); };
      nodes.forEach(([a, b], i) => {
        run(u, a);
        eastWall(a, v, a, vNode, []); eastWall(b, vNode, b, v, []);
        const g = i === 2 && glass;
        eastWall(a, vNode, b, vNode, g ? [[...(v > 0 ? g : [b - a - g[1], b - a - g[0]]), 4.3, 11.1]] : [], { top: 11.2 });
        u = b;
      });
      run(u, pod.u1);
    };
    side(ext.north, -pod.v, ext.nodeN, [13.7, 35.7]); side(ext.south, pod.v, ext.nodeS, [10, 31]);
    eastWall(pod.u1, -pod.v, pod.u1, pod.v, [[0.2, 2 * pod.v - 0.2, FLOOR, 10.2]]);

    /* ---- the gates */
    const gates = [];
    for (const d of doors) {
      let best = null;
      for (const w of walls) {
        const rx = d.wall[0] - w.a[0], rz = d.wall[1] - w.a[1], along = rx * w.t[0] + rz * w.t[1], off = Math.abs(rx * w.n[0] + rz * w.n[1]);
        const s = Math.max(0, Math.min(w.len, along)), far = Math.hypot(along - s, off) + 3 * (1 + w.n[0] * d.out[0] + w.n[1] * d.out[1]) + (w.len < 2 ? 2 : 0);
        if (!best || far < best.far) best = { w, s, far };
      }
      if (!best || best.far > 9) continue;
      const { w } = best, s = w.len > 4.2 ? Math.max(2, Math.min(w.len - 2, best.s)) : w.len / 2;
      const p = [w.a[0] + w.t[0] * s, w.a[1] + w.t[1] * s];
      gates.push({ ref: String(d.ref), p, n: w.n, t: w.t, wall: w, s, zone: w.zone });
      (w.doors || (w.doors = [])).push(s);
    }
    gates.sort((a, b) => Number(a.ref) - Number(b.ref));

    /* ---- where you can walk: a half meter grid, less what stands on it */
    const open = new Uint8Array(NX * NZ), blocks = [];
    const at = (x, z) => { const i = Math.floor((x - GX0) / CELL), j = Math.floor((z - GZ0) / CELL); return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i; };
    const center = (k) => [GX0 + ((k % NX) + 0.5) * CELL, GZ0 + (Math.floor(k / NX) + 0.5) * CELL];
    /** something solid on the floor: a turned rectangle, half sizes hu along `a` and hv across it */
    const block = (x, z, hu, hv, a = 0) => blocks.push({ x, z, hu, hv, c: Math.cos(a), s: Math.sin(a), r: Math.hypot(hu, hv) });
    const round = (x, z, r) => blocks.push({ x, z, r, round: true });
    const over = (b, x, z, m) => { const dx = x - b.x, dz = z - b.z; if (b.round) return dx * dx + dz * dz < (b.r + m) ** 2; return Math.abs(dx * b.c - dz * b.s) < b.hu + m && Math.abs(dx * b.s + dz * b.c) < b.hv + m; };
    const taken = (x, z, m = 0.3) => blocks.some((b) => Math.abs(b.x - x) < b.r + m && Math.abs(b.z - z) < b.r + m && over(b, x, z, m));
    // shops, restrooms and the round bar stand where they really do
    const places = AUS.inside.places(northEdge, southEdge), bar = AUS.inside.parkside;
    for (const p of places) {
      const n = p.faces[0];
      p.a = Math.atan2(n[0], n[1]);
      p.both = p.faces.some((m) => m[0] * n[0] + m[1] * n[1] < -0.7);
      p.deep = p.both ? p.d / 2 : Math.min(p.d, 5.4);
      if (!/gifts|books|clothes|tech|news|toys/.test(p.kind)) {
        block(p.x, p.z, p.w / 2, p.d / 2, p.a);
        continue;
      }
      // Keep the center aisle open up to the rear cabinets on each stocked face.
      p.aisle = Math.min(2.6, p.w * 0.39);
      const side = (p.w - p.aisle) / 4, reach = p.deep - 0.87;
      for (const s of [-1, 1]) {
        const u = s * (p.aisle / 2 + side);
        block(p.x + n[1] * u, p.z - n[0] * u, side, p.d / 2, p.a);
      }
      const v = p.both ? 0 : -reach / 2;
      block(p.x + n[0] * v, p.z + n[1] * v, p.aisle / 2, p.d / 2 - (p.both ? reach : reach / 2), p.a);
    }
    const retail = places.filter((p) => p.aisle);
    const shopAt = (x, z, margin = 0) => retail.find((p) => {
      const [nx, nz] = p.faces[0], dx = x - p.x, dz = z - p.z;
      return Math.abs(dx * nz - dz * nx) < p.w / 2 + margin && Math.abs(dx * nx + dz * nz) < p.d / 2 + margin;
    });
    round(bar.x, bar.z, 6.8 * bar.size);
    // The upper concourse and the waiting room share X/Z coordinates.
    // Each has a separate walk grid, connected only at the two escalator mouths.
    const lowerGate = { x: -201.2, z: -43.6, ref: '13', length: 7.6, width: 3.4 };
    block(lowerGate.x, lowerGate.z, lowerGate.length / 2, lowerGate.width / 2);
    block(lowerGate.x + lowerGate.length / 2 + 1.05, lowerGate.z - 1.94, 1.1, 0.28);
    block(lowerGate.x + 2, lowerGate.z - 3.21, 7.35, 0.11);
    for (const offset of [-1.51, 0, 1.51]) {
      block(lowerGate.x + lowerGate.length / 2 + 0.39, lowerGate.z + offset, 0.43, 0.06);
    }
    lowerGate.view = [lowerGate.x + 8.1, lowerGate.z + 3.5];

    const lip = lowerGate.x + lowerGate.length / 2, foot = lip - lowerGate.length;
    const room = { west: foot - 4.5, east: lip + 5.9, north: -46.5, south: -27.5,
      entry: lowerGate.z + lowerGate.width / 2, floor: FLOOR - 3.51, ceiling: FLOOR - 0.51 };
    // The seat transforms are also used for rendering the banks of linked chairs.
    const seats = [], furniture = [];
    for (const z of [-37.25, -33.75, -30.25]) {
      for (const x of [-202.5, -200, -197.5]) for (const sign of [-1, 1]) {
        seats.push([x, room.floor, z + sign * 0.38, sign < 0 ? Math.PI : 0]);
      }
      furniture.push({ x: -200, z, w: 7.5, d: 1.62 });
    }
    for (const x of [room.west + 0.55, room.east - 0.55]) {
      for (const z of [-36, -33.5, -31]) {
        seats.push([x, room.floor, z, x < -200 ? Math.PI / 2 : -Math.PI / 2]);
        furniture.push({ x, z, w: 0.84, d: 2.4 });
      }
    }
    const podium = { x: -196, z: -40.85, w: 3.4, d: 0.86 };
    furniture.push(podium);
    const lanes = [-44.25, -42.75], mouth = lip + 1.15;
    const below = new Uint8Array(open.length);
    for (let x = room.west + CELL / 2; x < room.east; x += CELL) {
      for (let z = room.north + CELL / 2; z < room.south; z += CELL) {
        const landing = x < foot - REACH && z > room.north + REACH;
        const lounge = z > room.entry + REACH;
        const escalator = x <= mouth && lanes.includes(z);
        const inside = x > room.west + REACH && x < room.east - REACH && z < room.south - REACH;
        if (!inside || !(landing || lounge || escalator)) continue;
        if (!lounge && x > foot - 1.2 && x < foot && !escalator) continue;
        if (furniture.some(b => Math.abs(x - b.x) < b.w / 2 + REACH && Math.abs(z - b.z) < b.d / 2 + REACH)) continue;
        below[at(x, z)] = 1;
      }
    }
    Object.assign(lowerGate, { room, seats, podium, lip, foot, lanes, mouth,
      destination: [room.west + 3.25, room.entry + 2.15] });

    // Parkside's stair turns onto the north edge of the deck. The restaurant
    // and stair enclosure already occupy the entire footprint below, so each
    // walkable grid cell has only one possible floor height.
    const deck = { x: bar.x, z: bar.z, y: 10.35, radius: 7.45, steps: 36, tread: 0.29, landing: 1.45,
      width: 2.4, stairZ: bar.z - 12.7, tables: [] };
    deck.start = deck.x - deck.width / 2 - deck.steps * deck.tread - deck.landing;
    deck.end = deck.x - deck.width / 2;
    for (let k = 1; k < 10; k++) {
      const a = k * Math.PI / 5;
      deck.tables.push([deck.x + 5.5 * Math.sin(a), deck.z - 5.5 * Math.cos(a), a]);
    }
    const top = deck.x + deck.width / 2, ramp = deck.stairZ;
    // The tread ends, rail, camera height and navigation grid follow
    // the same bend. The last tread meets the level turning platform.
    deck.centerZ = x => {
      const t = Math.max(0, Math.min(1, (x - deck.start) / (deck.end - deck.start)));
      return ramp + 1.45 * t * t;
    };
    const turnZ = deck.centerZ(deck.end);
    for (let i = 0; i < 12; i++) {
      const w = (deck.end - deck.start) / 12, x = deck.start + (i + 0.5) * w;
      block(x, deck.centerZ(x), w / 2, deck.width / 2 + 0.13);
    }
    block(deck.x, turnZ + 1.5, deck.width / 2, 1.5 + deck.width / 2);
    const onStairs = (x, z) => x >= deck.start && x <= top && Math.abs(z - deck.centerZ(x)) <= deck.width / 2;
    const onBridge = (x, z) => Math.abs(x - deck.x) <= deck.width / 2 && z >= turnZ && z < deck.z;
    function riseAt(x, z, lower = false) {
      if (lower) {
        // Interpolate the eye between the level comb plates and the last tread.
        const onRamp = Math.abs(z - lowerGate.z) < lowerGate.width / 2 && x >= foot;
        const descent = onRamp ? Math.max(0, Math.min(1, (lip - 0.57 - x) / 6.84)) : 1;
        return (room.floor - FLOOR) * descent;
      }
      if (x < deck.start || x > deck.x + deck.radius) return 0;
      if (onStairs(x, z)) {
        const run = x - deck.start, half = deck.steps * deck.tread / 2;
        const travel = Math.min(run, half) + Math.max(0, run - half - deck.landing);
        return (deck.y - FLOOR) * Math.min(1, travel / (2 * half));
      }
      return onBridge(x, z) || Math.hypot(x - deck.x, z - deck.z) <= deck.radius ? deck.y - FLOOR : 0;
    }
    function openDeck() {
      const half = deck.width / 2 - REACH;
      for (let x = Math.floor(deck.start) + CELL / 2; x < deck.x + deck.radius; x += CELL) {
        for (let z = Math.floor(ramp - deck.width / 2) + CELL / 2; z < deck.z + deck.radius; z += CELL) {
          const r = Math.hypot(x - deck.x, z - deck.z);
          const lane = x <= deck.x + half && Math.abs(z - deck.centerZ(x)) < half;
          const turn = Math.abs(x - deck.x) < half && z >= turnZ && z < deck.z;
          if (lane || turn || (r < deck.radius - REACH && r > 1.55 &&
              !deck.tables.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < 1.48))) open[at(x, z)] = 1;
        }
      }
    }
    /** where to stand to look at a shop: far enough back to read its sign, with the least in between */
    function front(p) {
      let best = null;
      for (const n of p.faces) for (const back of [7.5, 6.5, 5.5, 4.5, 3.5, 2.5]) for (const side of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) {
        const t = [n[1], -n[0]], half = depthOf(p, n) / 2, w = (depthOf(p, n) === p.d ? p.w : p.d) / 2, to = (al, out) => [p.x + t[0] * al + n[0] * out, p.z + t[1] * al + n[1] * out], q = to(side, half + back);
        if (!free(...q) || riseAt(...q)) continue;
        let hid = 0;
        for (const f of [-0.8, -0.4, 0, 0.4, 0.8]) { const e = to(f * Math.min(w, 4), half + 0.5); for (let k = 0; k < 1; k += 0.04) if (taken(q[0] + (e[0] - q[0]) * k, q[1] + (e[1] - q[1]) * k, 0.04)) { hid += Math.abs(f) < 0.5 ? 1.6 : 0.7; break; } }
        const score = back - hid * 2.5 - Math.abs(side) * 0.4 - (n === p.faces[0] ? 0 : 4);
        if (!best || score > best.score) best = { x: q[0], z: q[1], n, score };
      }
      return best;
    }
    /** The floor in front of a shop. When looking for a label, only
        count the counter the visitor is facing, not the one behind. */
    function counterAt(x, z, far = 2.6, yaw = null) {
      const fx = yaw == null ? 0 : Math.sin(yaw), fz = yaw == null ? 0 : Math.cos(yaw);
      return places.find((p) => p.ink && Math.hypot(p.x - x, p.z - z) < p.w + p.d + far && p.faces.some((n) => {
        if (yaw != null && fx * n[0] + fz * n[1] > -0.5) return false;
        const dx = x - p.x, dz = z - p.z, depth = depthOf(p, n);
        const out = dx * n[0] + dz * n[1] - depth / 2, along = Math.abs(dx * n[1] - dz * n[0]);
        return out > -0.5 && out < far && along < (depth === p.d ? p.w : p.d) / 2;
      }));
    }
    const apron = (x, z, far) => !!shopAt(x, z) || !!counterAt(x, z, far);
    const depthOf = (p, n) => (Math.abs(n[0] * p.faces[0][0] + n[1] * p.faces[0][1]) > 0.7 ? p.d : p.w);
    function settle() {   // run once everything is in place
      for (let j = 0, k = 0; j < NZ; j++) for (let i = 0; i < NX; i++, k++) {
        const x = GX0 + (i + 0.5) * CELL, z = GZ0 + (j + 0.5) * CELL;
        open[k] = indoors(x, z) && indoors(x - REACH, z) && indoors(x + REACH, z) && indoors(x, z - REACH) && indoors(x, z + REACH) ? 1 : 0;
      }
      for (const b of blocks) {
        const m = b.r + REACH;
        for (let z = b.z - m; z <= b.z + m + CELL; z += CELL) for (let x = b.x - m; x <= b.x + m + CELL; x += CELL) {
          const k = at(x, z); if (k < 0 || !open[k]) continue;
          const q = center(k); if (over(b, q[0], q[1], REACH)) open[k] = 0;
        }
      }
      openDeck();
      // one connected floor: whatever the middle of the hall cannot reach is closed
      const seen = new Uint8Array(NX * NZ), first = nearest(-430, 18), line = first ? [at(...first)] : [];
      if (line.length) seen[line[0]] = 1;
      while (line.length) { const k = line.pop(); for (const d of [1, -1, NX, -NX]) if (open[k + d] && !seen[k + d]) { seen[k + d] = 1; line.push(k + d); } }
      open.set(seen);
    }
    function walkGrid(open) {
      const free = (x, z) => { const k = at(x, z); return k >= 0 && open[k] === 1; };
      function nearest(x, z, far = 14) {
        if (free(x, z)) return [x, z];
        let best = null, d = far;
        for (let r = CELL; r <= far && (!best || r <= d + CELL); r += CELL) for (let a = 0, n = Math.ceil(r * 14); a < n; a++) {
          const t = (a / n) * Math.PI * 2, X = x + Math.cos(t) * r, Z = z + Math.sin(t) * r;
          if (free(X, Z) && r < d) { d = r; best = center(at(X, Z)); }
        }
        return best;
      }
      function clear(a, b) {   // can you walk straight from one to the other
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.2);
        for (let i = 1; i <= n; i++) if (!free(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)) return false;
        return true;
      }
      /** a walk from a to b round the furniture, as points, or null */
      function path(a, b) {
        const from = nearest(...a), to = nearest(...b);
        if (!from || !to) return null;
        if (clear(from, to)) return [to];
        const s = at(...from), g = at(...to), gi = g % NX, gj = Math.floor(g / NX);
        const cost = new Map([[s, 0]]), came = new Map(), heap = [[0, s]];
        const push = (e) => { heap.push(e); for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
        const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { let m = i; const l = 2 * i + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
        const guess = (k) => { const dx = Math.abs((k % NX) - gi), dz = Math.abs(Math.floor(k / NX) - gj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
        const done = new Set();
        while (heap.length) {
          const [, k] = pop();
          if (k === g) break;
          if (done.has(k)) continue;
          done.add(k);
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const q = k + dx + dz * NX;
            if (!open[q] || (dx && dz && (!open[k + dx] || !open[k + dz * NX]))) continue;
            const c = cost.get(k) + (dx && dz ? 1.414 : 1);
            if (c < (cost.get(q) ?? Infinity)) { cost.set(q, c); came.set(q, k); push([c + guess(q), q]); }
          }
        }
        if (!came.has(g)) return null;
        const pts = [];
        for (let k = g; k !== s; k = came.get(k)) pts.push(center(k));
        pts.reverse();
        const way = [];
        for (let i = -1; i < pts.length - 1;) {   // pull it straight
          const p = i < 0 ? from : pts[i];
          let j = Math.min(pts.length - 1, i + 160);
          while (j > i + 1 && !clear(p, pts[j])) j--;
          way.push(pts[j]); i = j;
        }
        return way;
      }
      /** a step that slides along whatever it meets */
      function step(x, z, dx, dz) {
        // A fast wheel gesture must still hit the stair rails.
        const distance = Math.hypot(dx, dz);
        if (distance > CELL * 0.8) {
          const count = Math.ceil(distance / (CELL * 0.8));
          for (let i = 0; i < count; i++) [x, z] = step(x, z, dx / count, dz / count);
          return [x, z];
        }
        if (free(x + dx, z + dz)) return [x + dx, z + dz];
        if (Math.abs(dx) > Math.abs(dz)) { if (free(x + dx, z)) return [x + dx, z]; if (free(x, z + dz)) return [x, z + dz]; }
        else { if (free(x, z + dz)) return [x, z + dz]; if (free(x + dx, z)) return [x + dx, z]; }
        return [x, z];
      }
      return { free, nearest, clear, path, step };
    }
    const { free, nearest, clear, path, step } = walkGrid(open);
    const downstairs = walkGrid(below);

    // Separate walkable floor beneath the terminal. Both the renderer and
    // the pathfinder use the same rounded belt footprints and columns.
    function baggagePlan() {
      const west = -525, east = -325, north = -60, south = -32;
      const belts = Array.from({length: 8}, (_, i) => ({
        number: i + 1, x: west + 10 + 20 * i, wall: south, z: -46, half: 4.1, radius: 3.45, width: 1.46
      }));
      const columns = belts.flatMap(b => [-55.5, -35].map(z => [b.x - 6.5, z]));
      const gallery = { back: south + 16, height: 5.2, top: south - 1, foot: south - 12,
        banks: [west + 20, west + 60, west + 100, -333], lane: 1, half: 2 };
      const { back, height, top, foot, banks } = gallery;
      // Carousel 8 connects the passport hall to the public meeting area.
      // The international landing is separate from the ticket lobby.
      const arrivals = { exit: -385, entrance: -365, bank: banks[3], checkpoints: [],
        queues: [], pillars: [], counters: [], kiosks: [], benches: [] };
      const blocks = [];
      function fixture(list, x,z,w,d) {
        const item={x,z,w,d};
        blocks.push(item);
        list?.push(item);
      }
      for (const x of [-515,-495,-475,-455,-435,-415,-395]) {
        fixture(arrivals.counters,x,back-1.9,13,1.3);
        for (const dx of [-3,0,3]) fixture(arrivals.kiosks,x+dx,back-5,.68,.72);
        fixture(arrivals.benches,x,south+1.6,4.8,.83);
      }
      // Keep an open passage in front of every booth and between the queues.
      for(let i=0;i<6;i++) fixture(arrivals.checkpoints,-357.5,-56.5+i*4.2,2.25,2.18);
      for(const sign of [-1,1]){
        for(let i=0;i<5;i++){
          const x=i%2 ? -348 : -346;
          fixture(arrivals.queues,x,-46+sign*(2+2.1*i),12,.12);
        }
        for(const x of [-355,-339]) fixture(arrivals.pillars,x,-46+sign*11.5,.85,.85);
      }
      for(const [x,door] of [[arrivals.entrance,-46],[arrivals.exit,-56]]){
        fixture(null,x,(north+door-2)/2,.22,door-2-north);
        fixture(null,x,(south+door+2)/2,.22,south-door-2);
      }
      // The roof supports, door openings and marked crossings are used by
      // both the scenery and the collision grid. Keep the traffic lanes closed.
      const curb = {
        west:-562, east:arrivals.exit, edge:north-8, island:north-20, garage:north-36,
        doors:[-515,-495,-455,-435,-395], crossings:[-494,-413],
        posts:Array.from({length:13},(_,i)=>({x:-555+i*13.5,z:north-6,letter:String.fromCharCode(65+i)})),
        desks:[{x:-469,z:-57.5},{x:-429,z:-57.5}], stops:[]
      };
      for(const {x,z} of curb.posts) fixture(null,x,z,.95,.95);
      for(const {x,z} of curb.desks) fixture(null,x,z,3.2,1.25);
      for(let x=curb.west+2;x<curb.east;x+=3){
        if(curb.crossings.some(c=>Math.abs(x-c)<3)) continue;
        fixture(curb.stops,x,curb.edge+.56,.34,.34);
      }
      for(const x of [-548,-470,-445,-401]) fixture(null,x,curb.edge+2,3.8,.78);
      fixture(null,-523.9,-46,1.9,8);
      fixture(null,-470,-32.85,6,1.6);
      curb.nearest=(list,x)=>list.reduce((a,b)=>Math.abs(x-a)<Math.abs(x-b)?a:b);
      curb.letter=x=>curb.posts.reduce((a,b)=>Math.abs(x-a.x)<Math.abs(x-b.x)?a:b).letter;
      const publicBanks = banks.slice(0,-1);
      const bankAt = x => x >= arrivals.entrance ? arrivals.bank :
        publicBanks.reduce((a, b) => Math.abs(x - a) < Math.abs(x - b) ? a : b);
      function rise(x, z) {
        if (z >= south) return height;
        if (z <= foot || Math.abs(x - bankAt(x)) > gallery.half) return 0;
        return height * Math.min(1, (z - foot) / (top - foot));
      }
      const grid = new Uint8Array(open.length);
      for (let x = curb.west + CELL / 2; x < east; x += CELL) {
        for (let z = curb.garage + CELL / 2; z < back; z += CELL) {
          if (Math.abs(z-north)<REACH+.1 && !curb.doors.some(d=>Math.abs(x-d)<1.5)) continue;
          if (z<north) {
            if (x<curb.west+REACH || x>curb.east-REACH || z<curb.garage+REACH) continue;
            const sidewalk=z>curb.edge+REACH || Math.abs(z-curb.island)<1.5 || z<curb.garage+4;
            if (!sidewalk && !curb.crossings.some(c=>Math.abs(x-c)<2)) continue;
          } else if (Math.min(x - west, east - x, back - z) < REACH) continue;
          if (z >= south && x > arrivals.exit - REACH && x < arrivals.entrance + REACH) continue;
          if (blocks.some(o => Math.abs(x-o.x) < o.w/2+REACH && Math.abs(z-o.z) < o.d/2+REACH)) continue;
          // Leave just the two tread lanes open through the railings.
          const dx = Math.abs(x - bankAt(x));
          const lane = Math.abs(dx - gallery.lane) < 0.53;
          if (z > foot - 1 && z < south + .5 && !lane && (dx < gallery.half + REACH || z > south - .5)) continue;
          if (columns.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 0.55 + REACH)) continue;
          if (belts.some(b => Math.hypot(x - b.x, Math.max(0, Math.abs(z - b.z) - b.half)) <
            b.radius + b.width / 2 + 0.14 + REACH)) continue;
          grid[at(x, z)] = 1;
        }
      }
      return { west, east, north, south, belts, columns, gallery, arrivals, curb, bankAt, rise, floor: 0.12, ...walkGrid(grid) };
    }
    // Connect the two path searches at a cell on the flat upper landing.
    // Always use the requested lane for clicks on an escalator.
    function route(from, to, startBelow = false, endBelow = false) {
      if (startBelow === endBelow) return (startBelow ? downstairs.path : path)(from, to);
      const target = endBelow ? to : from;
      const lane = target[0] > foot && target[1] < room.entry ?
        lanes.find(z => Math.abs(z - target[1]) <= CELL / 2) : null;
      const via = [mouth, lane ?? lanes[endBelow ? 1 : 0]];
      if (!free(...via) || !downstairs.free(...via)) return null;
      const a = (startBelow ? downstairs.path : path)(from, via);
      const b = (endBelow ? downstairs.path : path)(via, to);
      if (!a || !b) return null;
      a[a.length - 1] = [...via, endBelow];
      return a.concat(b);
    }
    function move(x, z, lower, dx, dz) {
      const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (CELL / 2)));
      for (let i = 0; i < count; i++) {
        const nx = x + dx / count;
        if (!lower && dx < 0 && x > lip && nx < mouth && z < room.entry && downstairs.free(nx, z)) lower = true;
        if (lower && dx > 0 && nx >= mouth && z < room.entry && free(nx, z)) lower = false;
        [x, z] = (lower ? downstairs.step : step)(x, z, dx / count, dz / count);
      }
      return [x, z, lower];
    }
    Object.assign(lowerGate, { ...downstairs, route, move });
    /** how much of an aircraft shows from (x, z): the points along it that no jet bridge, walkway or wall hides */
    const gap = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
    const cross = (p, q, a, b) => { const rx = q[0] - p[0], rz = q[1] - p[1], sx = b[0] - a[0], sz = b[1] - a[1], k = rx * sz - rz * sx; if (Math.abs(k) < 1e-9) return null; const t = ((a[0] - p[0]) * sz - (a[1] - p[1]) * sx) / k, u = ((a[0] - p[0]) * rz - (a[1] - p[1]) * rx) / k; return t > 0 && t < 1 && u >= 0 && u <= 1 ? [t, u] : null; };
    function seen(x, z, points, tubes, near) {
      const eye = [x, z];
      return points.filter((q) => {
        for (const w of near) {
          const c = cross(eye, q, w.a, w.b);
          if (!c) continue;
          const s = c[1] * w.len;
          if (!w.win.some(([s0,s1,sill,head]) => s > s0 && s < s1 && FLOOR+EYE > sill && FLOOR+EYE < head) ||
              w.doors?.some(door => Math.abs(door-s) < 1.95)) return false;
        }
        return !tubes.some(([a, b, r]) => cross(eye, q, a, b) || Math.min(gap(a, eye, q), gap(b, eye, q), gap(q, a, b)) < r);
      });
    }
    /** the solid piers between the outer windows, as [x, z] points. walk.js reads them off the building. */
    const piers = [], posts = [];
    /** how far to the side of the view from (x, z) toward q the nearest pier stands, for those just outside the glass */
    const beside = (x, z, q) => {
      const d = Math.hypot(q[0] - x, q[1] - z) || 1, ux = (q[0] - x) / d, uz = (q[1] - z) / d;
      return piers.reduce((m, [px, pz]) => { const along = (px - x) * ux + (pz - z) * uz; return along > 0 && along < 5 ? Math.min(m, Math.abs((px - x) * uz - (pz - z) * ux)) : m; }, 9);
    };
    /** where to stand for a gate's best look at its aircraft: by a pane, clear of the doors, with as much of it in view as
        the jet bridges allow. plane: [x, z, dirX, dirZ, length]. bridges: [{ ref, link, R, C }] from AUS.bridgePlan. */
    function lookout(gate, plane, bridges = []) {
      const bridge = !plane && bridges.find(b => b.ref === gate.ref);
      const to = plane || bridge?.C || [gate.p[0] - gate.n[0] * 28, gate.p[1] - gate.n[1] * 28], long = plane && plane[4] ? plane[4] * 0.45 : 0;
      const points = long ? Array.from({ length: 9 }, (_, i) => [to[0] + (plane[2] * long * (i - 4)) / 4, to[1] + (plane[3] * long * (i - 4)) / 4]) : [[to[0], to[1]]];
      const tubes = bridges.filter((b) => b !== bridge && Math.hypot(b.R[0] - gate.p[0], b.R[1] - gate.p[1]) < 75).flatMap((b) => [[b.link, b.R, 2], [b.R, b.C, 2.4]]);
      // The outdoor stairs project across some windows in the east wing.
      if (gate.zone === 'east') for (const [a,b,c,d] of outline.ext.stairFootprints || []) {
        const mid = (a+b)/2;
        tubes.push([E(mid,c), E(mid,d), (b-a)/2]);
      }
      const near = walls.filter((w) => Math.hypot((w.a[0] + w.b[0]) / 2 - gate.p[0], (w.a[1] + w.b[1]) / 2 - gate.p[1]) < w.len / 2 + 80);
      const frames = posts.filter(([x,z]) => Math.hypot(x-gate.p[0],z-gate.p[1]) < 40);
      // Prefer a clear pane around the subject, even when a nearby post
      // would only obscure a small part of the overall silhouette.
      function clearance(x, z, aim) {
        const dx = aim[0]-x, dz = aim[1]-z;
        let margin = 1;
        for (const [px,pz] of frames) {
          if (Math.abs(px-x)>6 || Math.abs(pz-z)>6) continue;
          const along = (px-x)*dx + (pz-z)*dz;
          if (along > 0) margin = Math.min(margin, Math.abs((px-x)*dz-(pz-z)*dx)/along);
        }
        return margin;
      }
      // Gate 3's stand runs almost parallel to the glass. The middle of
      // the fuselage is behind the tunnel. Frame the nose between two
      // window posts from the north windows, looking past the rotunda.
      if (gate.ref === '3' && long && free(-52, -62.7)) {
        const nose = points[points.length - 1];
        if (nose[1] < -70 && nose[0] > -15)
          return { x: -52, z: -62.7, at: nose, shown: seen(-52, -62.7, points, tubes, near).length / points.length, fov: 30 };
      }
      let best = null;
      for (const w of near) {
        if (!w.win.length || Math.hypot((w.a[0] + w.b[0]) / 2 - gate.p[0], (w.a[1] + w.b[1]) / 2 - gate.p[1]) > w.len / 2 + 34) continue;
        for (const [s0, s1, sill, head] of w.win) for (let s = s0 + 0.9; s < s1 - 0.8; s += 0.25) {
          if (sill > FLOOR + EYE || head < FLOOR + EYE) continue;
          const g = [w.a[0] + w.t[0] * s, w.a[1] + w.t[1] * s], away = Math.hypot(g[0] - gate.p[0], g[1] - gate.p[1]);
          if (away > 31 || (w.doors || []).some((d) => Math.abs(d - s) < 4.2)) continue;
          const x = g[0] + w.n[0] * 1.7, z = g[1] + w.n[1] * 1.7;
          if (!free(x, z) || riseAt(x, z)) continue;
          const show = seen(x, z, points, tubes, near).filter(q => beside(x, z, q) > 0.6);
          // Prefer the visible nose over the center of the fuselage, which
          // can be behind the bridge. For an empty gate look at its own cab.
          const nose = points.at(-1);
          const aim = show.includes(nose) ? nose : show[Math.floor(show.length/2)] || nose;
          // Check the space to either side of the subject too. A single
          // unobstructed ray can still leave half the view behind a wall.
          const u = (aim[0]-x)*0.42, v = (aim[1]-z)*0.42;
          const sides = [[aim[0]-v,aim[1]+u],[aim[0]+v,aim[1]-u]];
          const open = seen(x,z,sides,[],near).filter(q=>beside(x,z,q)>0.65).length;
          const d = Math.hypot(aim[0] - x, aim[1] - z) || 1;
          const facing = -((aim[0] - x) * w.n[0] + (aim[1] - z) * w.n[1]) / d;
          if (facing < (bridge ? 0.55 : 0.25)) continue;
          const obstruction = bridge && gap(bridge.R,[x,z],aim) < 3.2 ? 12 : 0;
          const edge = Math.min(s-s0, s1-s, ...(w.doors || []).map(door => Math.abs(s-door)-1.95));
          const score = Math.max(0,3.2-edge)*3 + (1 - show.length / points.length) * 12 + (aim !== points.at(-1) ? 4 : 0)
            + (show.length ? 0 : 25) + (2-open)*5
            + (1 - facing) * 5 + away * 0.055 + (bridges.length ? Math.max(0, away-20)*0.25 : 0) + Math.abs(d - 26) * 0.04 + Math.max(0, d - 42) * 0.2
            + Math.max(0, 1.9 - beside(x, z, aim)) * 4 + Math.max(0, 0.19 - clearance(x,z,aim)) * 32 + obstruction;
          // Frame about 26 m vertically, allowing more room for a side view.
          const halfHeight = long && aim !== nose ? 16 : 13;
          const fov = Math.min(58, Math.max(32, 2 * Math.atan(halfHeight/d) * 180 / Math.PI));
          if (!best || score < best.score) best = { score, x, z, at: aim, shown: show.length / points.length, fov };
        }
      }
      if (best) return best;
      const p = nearest(gate.p[0] + gate.n[0] * 4, gate.p[1] + gate.n[1] * 4);
      return p && { x: p[0], z: p[1], at: to, shown: 0 };
    }
    // Stand on the aisle side of the desk, with a clear line to its front.
    function deskView(display, narrow = false) {
      const {x, z, gate} = display, [nx, nz] = gate.n;
      const spot = (out, side) => [x + nx * out + nz * side, z + nz * out - nx * side];
      const views = narrow ? [7.6, 7, 6.4, 5.8, 5.2] : [6.1, 6.6, 5.6, 7.1, 5.1];
      for (const back of views) for (const side of [0, -0.6, 0.6, -1.2, 1.2]) {
        const q = spot(back, side);
        if (free(...q) && !shopAt(...q) && clear(q, spot(2.35, 0))) return q;
      }
      return nearest(...spot(6, 0), 2);
    }
    const gateNear = (x, z) => gates.reduce((b, g) => { const d = Math.hypot(g.p[0] - x, g.p[1] - z); return !b || d < b.d ? { gate: g, d } : b; }, null);

    return { FLOOR, LOW, EYE, H, tops, SEAM, JOIN, TIP, outline, E, L, walls, gates, indoors, roofAt, northEdge, southEdge, upper, zA, zN, lerpAt, within,
      zoneAt, block, round, blocks, taken, settle, free, nearest, clear, path, step, piers, posts, lookout, deskView, gateNear, places, shopAt, counterAt, front, apron, depthOf, bar, deck, riseAt, lowerGate, baggagePlan, stage: AUS.inside.stage };
  }

  AUS.inside = Object.assign(AUS.inside || {}, { plan });
})();
