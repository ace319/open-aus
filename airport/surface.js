/* What the camera can come to rest on. A height map of the terminal, the garages and the other buildings, read once
   from the scene's own meshes, so zooming stops at a roof or a wall instead of passing through to the ground below.

   AUS.surface(THREE, buildings, others)   the scene groups with walls, then those that only count from above
     height(x, z)       the top surface there in meters, 0 for open ground
     hit(from, dir)     the first roof, wall or patch of ground along a ray, as { x, y, z }, or null for the sky
   Something open underneath (a canopy, a raised road) counts only from above, so a camera under it is left alone. */
(() => {
  const AUS = window.AUS;
  const X0 = -1000, X1 = 300, Z0 = -1700, Z1 = 900, CELL = 2, NX = (X1 - X0) / CELL, NZ = (Z1 - Z0) / CELL, LOW = 2.5;
  const cell = (x, z) => {
    const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL);
    return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i;
  };

  AUS.surface = function (THREE, buildings, others = []) {
    const top = new Float32Array(NX * NZ), low = new Float32Array(NX * NZ).fill(Infinity), high = new Float32Array(NX * NZ), v = [0, 1, 2].map(() => new THREE.Vector3());
    let highest = 0;
    // A wall: the heights it covers in each cell it crosses. Many are built from strips, so the strips add up.
    function wall(corners) {
      let ends = [corners[0], corners[1]], d = 0;
      for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) { const l = Math.hypot(corners[p].x - corners[q].x, corners[p].z - corners[q].z); if (l > d) { d = l; ends = [corners[p], corners[q]]; } }
      const ys = corners.map(q => q.y), y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (d < 0.3) return;
      for (let k = 0, n = Math.ceil(d * 2); k <= n; k++) {
        const c = cell(ends[0].x + (ends[1].x - ends[0].x) * k / n, ends[0].z + (ends[1].z - ends[0].z) * k / n);
        if (c >= 0) { low[c] = Math.min(low[c], y0); high[c] = Math.max(high[c], y1); }
      }
    }
    function triangle([a, b, c], walls) {
      const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(det) < 0.02 * ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 + (a.x - c.x) ** 2 + (a.z - c.z) ** 2)) { if (walls) wall([a, b, c]); return; }
      if (Math.max(a.y, b.y, c.y) < LOW) return;
      const span = (p, q, r, o, n) => [Math.max(0, Math.ceil((Math.min(p, q, r) - o) / CELL - 0.5)), Math.min(n - 1, Math.floor((Math.max(p, q, r) - o) / CELL - 0.5))];
      const [i0, i1] = span(a.x, b.x, c.x, X0, NX), [j0, j1] = span(a.z, b.z, c.z, Z0, NZ);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = X0 + (i + 0.5) * CELL, z = Z0 + (j + 0.5) * CELL;
        const k = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / det, m = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / det;
        if (k < -1e-6 || m < -1e-6 || k + m > 1 + 1e-6) continue;
        const y = k * a.y + m * b.y + (1 - k - m) * c.y;
        if (y > LOW && y > top[j * NX + i]) { top[j * NX + i] = y; highest = Math.max(highest, y); }
      }
    }
    for (const group of [...buildings, ...others]) {
      const walls = buildings.includes(group);
      group.updateMatrixWorld(true);
      group.traverse(mesh => {
        if (!mesh.isMesh || mesh.isInstancedMesh || !mesh.visible) return;
        const { index, attributes: { position } } = mesh.geometry, n = index ? index.count : position.count;
        for (let i = 0; i < n; i += 3) {
          for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
          triangle(v, walls);
        }
      });
    }
    const height = (x, z) => { const c = cell(x, z); return c < 0 ? 0 : top[c]; };
    function hit(from, dir) {
      const flat = Math.hypot(dir.x, dir.z), step = 0.5 * Math.min(1 / Math.max(flat, 1e-6), 1 / Math.max(Math.abs(dir.y), 1e-6));
      const floor = dir.y < -1e-6 ? -from.y / dir.y : Infinity;   // where the ray meets the ground
      const at = t => ({ x: from.x + dir.x * t, y: from.y + dir.y * t, z: from.z + dir.z * t });
      let t = from.y > highest ? (dir.y < 0 ? (highest - from.y) / dir.y : Infinity) : 0, y = from.y;
      const first = cell(from.x, from.z);
      let under = first >= 0 && from.y < top[first], covered = under;   // a camera already under a roof moves freely until it is out
      const end = Math.min(floor, t + 3000);
      for (; t < end; t += step) {
        const q = at(t), c = cell(q.x, q.z), h = c < 0 ? 0 : top[c];
        if (q.y >= h) covered = false;
        if (!covered && high[c] - low[c] > 2 && q.y > low[c] && q.y < high[c]) return q;   // into a wall, not a railing
        if (q.y >= h) under = false;
        else if (!under && y >= h) return { ...q, y: h };   // down onto a roof
        else under = true;                                  // below a canopy or a raised road
        y = q.y;
      }
      return Number.isFinite(floor) ? { ...at(floor), y: 0 } : null;
    }
    return { height, hit };
  };

  /* The aerial view stays outside the terminal: going in is what the terminal view is for. From the building's own
     outline (terminal.js), a map of how high it stands, grown by a few meters.
       keepOut(p, last)   where a camera at p should be instead, coming from last. p itself when it is clear.
     It slides along a wall and rises over a roof, so a drag never sticks. */
  AUS.keepOut = function (o, GAP = 3) {
    const S = 2, X = -892, Z = -84, W = 456, D = 70, high = new Float32Array(W * D);
    const at = (x, z) => { const i = Math.floor((x - X) / S), j = Math.floor((z - Z) / S); return i < 0 || j < 0 || i >= W || j >= D ? 0 : high[j * W + i]; };
    const inside = (p, ring) => { let q = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) q = !q; } return q; };
    const near = (p, ring) => ring.some((a, i) => { const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t) < GAP; });
    const { ext, old, hall, west, end, tops } = o, c = Math.cos(ext.th), s = Math.sin(ext.th), E = (u, v) => [ext.o[0] + u * c + v * s, ext.o[1] - u * s + v * c];
    const slab = (u0, u1, v0, v1) => [E(u0, v0), E(u1, v0), E(u1, v1), E(u0, v1)], west2 = (l) => l.slice().sort((a, b) => a[0] - b[0]), east2 = (l) => west2(l).reverse();
    const parts = [
      [tops.nave, slab(ext.hall.u0, ext.hall.u1, -ext.hall.v, ext.hall.v)], [11.1, slab(ext.pod.u0, ext.pod.u1, -ext.pod.v, ext.pod.v)],
      ...ext.north.map(([a, b]) => [tops.node + 0.5, slab(a, b, ext.nodeN, -ext.pod.v)]), ...ext.south.map(([a, b]) => [tops.node + 0.5, slab(a, b, ext.pod.v, ext.nodeS)]),
      [tops.old + 0.6, old.main], [10.1, [...west2(old.bay), ...east2(old.south)]], [tops.old + 0.6, [[-327, -17], ...west2(old.southWest), [-300, -17.5]]], [10.1, [...west2(old.bayWest), ...east2(old.southWest)]],
      [20.6, [[-322.2, -38], [-318.9, -45.2], [-308.2, -53.2], [-297.95, -55.85], [-286.2, -56.94], [-275.1, -56.4], [-263.9, -51.5], [-262.1, -46.45], [-266.3, -35.5], [-273.4, -29], [-292.1, -22.6], [-311.8, -22.8]]],
      [tops.hall + 0.6, [...west2(hall.arc), ...east2(hall.north)]], [tops.strip + 0.6, [...west2(hall.out), ...east2(hall.arc)]], [Math.max(tops.land, tops.link) + 0.6, [[-323.3, -49.5], [-532.9, -44.3], [-533.1, -50.9], [-613.8, -49.1], [-615.4, -38], [-584.3, -19.9], [-584.3, -10], [-324.5, -17]]],
      [tops.west + 0.6, [...west2(west.south), [-584.3, -19.9], ...east2(west.north)]], ...west.spines.map(([a, b]) => [tops.spine + 0.6, [[a, west.sz[0]], [b, west.sz[0]], [b, west.sz[1]], [a, west.sz[1]]]]),
      [tops.end + 0.6, [[end.x0 - 6.5, end.z0], [end.x1, end.z0], [end.x1, end.z1], [end.x0 - 6.5, end.z1]]], [tops.wing + 0.6, [...west2(end.north), [-820.4, end.z0], [-871.4, end.z0]]], [tops.wing + 0.6, [[-869.5, end.z1], ...west2(end.south), [-819.2, end.z1]]],
    ];
    for (const [h, ring] of parts) {
      const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), i0 = Math.max(0, Math.floor((Math.min(...xs) - GAP - X) / S)), i1 = Math.min(W - 1, Math.ceil((Math.max(...xs) + GAP - X) / S)), j0 = Math.max(0, Math.floor((Math.min(...zs) - GAP - Z) / S)), j1 = Math.min(D - 1, Math.ceil((Math.max(...zs) + GAP - Z) / S));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const p = [X + (i + 0.5) * S, Z + (j + 0.5) * S]; if (h + GAP > high[j * W + i] && (inside(p, ring) || near(p, ring))) high[j * W + i] = h + GAP; }
    }
    const blocked = (x, y, z) => y < at(x, z);
    return function keepOut(p, last) {
      if (!blocked(p.x, p.y, p.z)) return p;
      if (last && !blocked(last.x, last.y, last.z)) {
        for (const [x, y, z] of [[p.x, last.y, p.z], [p.x, p.y, last.z], [last.x, p.y, p.z], [p.x, last.y, last.z], [last.x, last.y, p.z], [last.x, p.y, last.z]]) if (!blocked(x, y, z)) return { x, y, z };
        return { x: last.x, y: last.y, z: last.z };
      }
      return { x: p.x, y: at(p.x, p.z), z: p.z };
    };
  };
})();
