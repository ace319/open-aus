/* Shadows for the light version. Everything that stands still shares one shadow map, drawn when the view reaches a new
   area and then reused. An aircraft on the move would need that map again on every frame, so it leaves the map and
   drops its own shadow instead: a few flat shapes in its outline, laid on the ground along the sun's rays. */
window.AUS.shades = function (THREE, scene, sun) {
  const GROUND = 0.07, HIGHEST = 150;
  // Lays a point on the ground along the sun's direction.
  const flatten = new THREE.Matrix4();
  // The stencil lets each pixel darken once, however many of the shapes cover it.
  const material = new THREE.MeshBasicMaterial({ color: 0x1b2036, transparent: true, opacity: 0.56, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8,
    stencilWrite: true, stencilRef: 0, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.IncrementStencilOp });
  const outlines = new Map(), planes = new Map();

  function outline(spec) {
    if (outlines.has(spec)) return outlines.get(spec);
    const position = [], X = (s) => spec.origin - s;
    const quad = (a, b, c, d) => position.push(...a, ...b, ...c, ...a, ...c, ...d);
    const strip = (edges) => { for (let i = 1; i < edges.length; i++) quad(edges[i - 1][0], edges[i][0], edges[i][1], edges[i - 1][1]); };
    const at = (list, s) => {
      let i = 1;
      while (i < list.length - 1 && list[i][0] < s) i++;
      const [a, b] = [list[i - 1], list[i]], k = Math.min(1, Math.max(0, (s - a[0]) / ((b[0] - a[0]) || 1)));
      return a[1] + (b[1] - a[1]) * k;
    };
    const { top, bottom, half } = spec.body, stops = Array.from({ length: 15 }, (_, i) => spec.length * i / 14);
    strip(stops.map((s) => [[X(s), at(top, s), 0], [X(s), at(bottom, s), 0]]));
    strip(stops.map((s) => [[X(s), 0, at(half, s)], [X(s), 0, -at(half, s)]]));
    for (const surface of [spec.wing.stations, spec.stabilizer || []]) for (const side of [-1, 1]) {
      strip(surface.map((w) => [[X(w.s), w.y || 0, side * w.z], [X(w.s + w.c), w.y || 0, side * w.z]]));
    }
    strip(spec.fin.map((f) => [[X(f.s - (spec.finShift || 0)), f.y, 0], [X(f.s + f.c - (spec.finShift || 0)), f.y, 0]]));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    outlines.set(spec, geometry);
    return geometry;
  }
  function inMap(plane, on) {
    plane.group.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.casts ??= o.castShadow;
      o.castShadow = on && o.userData.casts;
    });
  }
  /* Call before drawing. Returns true when an aircraft joined or left the shadow map, which then needs drawing again. */
  function update(aircraft) {
    let changed = false;
    for (const [plane, own] of planes) if (!aircraft.includes(plane)) {
      if (own.mesh) scene.remove(own.mesh); else changed = true;
      planes.delete(plane);
    }
    for (const plane of aircraft) {
      const moving = !plane.parked;
      let own = planes.get(plane);
      if (!own || own.moving !== moving) {
        if (own?.mesh) scene.remove(own.mesh);
        if (own || !moving) changed = true;
        inMap(plane, !moving);
        own = { moving, mesh: null };
        if (moving && plane.spec.body && plane.spec.wing && plane.spec.fin) {
          own.mesh = new THREE.Mesh(outline(plane.spec), material);
          own.mesh.matrixAutoUpdate = false; own.mesh.frustumCulled = false; own.mesh.renderOrder = 15; own.mesh.name = 'aircraft shadow';
          scene.add(own.mesh);
        }
        planes.set(plane, own);
      }
      if (!own.mesh) continue;
      own.mesh.visible = plane.group.visible && plane.group.position.y < HIGHEST;
      if (!own.mesh.visible) continue;
      plane.group.updateMatrixWorld();
      own.mesh.matrix.multiplyMatrices(flatten, plane.group.matrixWorld);
      own.mesh.matrixWorldNeedsUpdate = true;
    }
    return changed;
  }
  function setSun(intensity){
    const x=-sun.x/sun.y,z=-sun.z/sun.y;
    flatten.set(1,x,0,-x*GROUND,0,0,0,GROUND,0,z,1,-z*GROUND,0,0,0,1);
    material.opacity=.56*Math.min(1,intensity/2);
    material.visible=material.opacity>0;
  }
  setSun(2);
  return { update, setSun };
};
