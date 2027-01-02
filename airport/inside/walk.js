/* Walking through the terminal: the view at eye height, the steps, the gate map and the way back out.
   AUS.inside.start(host) builds it once and returns { on, moving, enter(gate), leave(), update(dt), before() }.
   index.html asks update() for the camera while the view is on and leaves its own controls alone. */
(() => {
  const AUS = window.AUS;
  const WALK = 3.4, RUN = 7.5, LOOK = 0.0042;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  function start(host) {
    const { THREE, scene, camera, renderer, controls, lite, still, coarse } = host;
    const plan = AUS.inside.plan(AUS.terminal.outline, AUS.terminal.doors);
    plan.settle();
    const model = AUS.inside.build(THREE, plan, { lite, software: host.software, planeAt: host.planeAt });
    const EYE = plan.FLOOR + plan.EYE;
    model.group.visible = false;
    scene.add(model.group);

    /* The building's outside shell crosses the inside where one part of it meets the next. Leave those pieces out while
       someone is walking, and put them back on the way out. */
    const shells = [];
    // Its walls and ours share a plane in places, and would flicker through each other. Inside, ours are in front.
    const outside = new Set();
    host.terminal.traverse((m) => { for (const mat of [m.material || []].flat()) if (!mat.polygonOffset) outside.add(mat); });
    const setBack = (on) => { for (const mat of outside) { mat.polygonOffset = on; mat.polygonOffsetFactor = mat.polygonOffsetUnits = on ? 2 : 0; } };
    host.terminal.traverse((m) => {
      if (!m.isMesh || !m.geometry.index) return;
      const { index, attributes: { position: p, normal: n } } = m.geometry, keep = [];
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3, z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
        const inside = n.getY(a) < 0.7 && y > plan.FLOOR - 0.3 && y < plan.roofAt(x, z) && [[0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]].every(([dx, dz]) => plan.indoors(x + dx, z + dz));
        // The windows' middle rail sits exactly at eye height. Inside, those panes are drawn as one, so it never cuts across an aircraft.
        const rail = [a, b, c].every((v) => Math.abs(p.getY(v) - 5.7) < 0.12);
        // the back of Gate 37's outside number, which seems to float behind the glass
        const plate = x < -870.9 && y > 12.3 && y < 14.5 && z > -9.5 && z < -5;
        // the old concourse's end wall, which the building model leaves standing across the way into the expansion
        const across = [a, b, c].every((v) => Math.abs(p.getX(v) - plan.JOIN) < 0.6) && z > -47 && z < -16;
        const spanX = Math.max(...[a, b, c].map((v) => p.getX(v))) - Math.min(...[a, b, c].map((v) => p.getX(v))), spanZ = Math.max(...[a, b, c].map((v) => p.getZ(v))) - Math.min(...[a, b, c].map((v) => p.getZ(v))), wide = Math.hypot(spanX, spanZ);
        // Narrow vertical frames at eye height can cover a distant cockpit.
        if (!inside && wide > 0.04 && wide < 0.25 && Math.min(p.getY(a), p.getY(b), p.getY(c)) < EYE &&
            Math.max(p.getY(a), p.getY(b), p.getY(c)) > EYE) plan.posts.push([x, z]);
        if (wide > 0.8 && wide < 1.05 && Math.min(p.getY(a), p.getY(b), p.getY(c)) < 5.4 && Math.max(p.getY(a), p.getY(b), p.getY(c)) > 9) plan.piers.push([x, z]);
        // Aerial mode caps the podium at the sill of the high windows.
        // From the restaurant balcony that cap would hide the floor below.
        const atrium = n.getY(a) > 0.99 && Math.abs(y - plan.outline.ext.pod.top) < 0.001 &&
          x > plan.JOIN && plan.roofAt(x, z) === plan.H.nave;
        if (!inside && !rail && !plate && !across && !atrium) keep.push(a, b, c);
      }
      if (keep.length !== index.count) { const cut = new THREE.BufferAttribute(new index.array.constructor(keep), 1); shells.push([m, index, cut]); }
    });

    /* a ring on the floor where a click would take you */
    const mark = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    mark.visible = false; mark.renderOrder = 5; model.group.add(mark);
    mark.matrixAutoUpdate = true;

    /* ---------- the page */
    const box = document.createElement('div');
    box.className = 'walk'; box.hidden = true;
    const spots = [...plan.places.filter((p) => p.ink), { ...plan.bar, faces: [[-1, 0]], w: 16.4, d: 16.4 }].sort((a, b) => a.name.localeCompare(b.name));
    const menu = (label, keep) => `<optgroup label="${label}">${spots.map((p, i) => (keep(p) ? `<option value="s${i}">${p.name.replace(/&/g, '&amp;')}${p.gate ? ' (Gate ' + p.gate + ')' : ''}</option>` : '')).join('')}</optgroup>`;
    box.innerHTML = `
      <div class="walk-pad" tabindex="0" role="application" aria-label="Inside the terminal. Arrow keys or W A S D to walk, drag to look around."></div>
      <div class="walk-title">
        <a href="${location.protocol === 'file:' ? '../index.html' : '../'}" target="_top" title="Return to Open AUS">
          <small><strong>← Open AUS</strong> · Barbara Jordan Terminal</small>
          <b data-where aria-live="polite"></b>
        </a>
        <span data-flight></span>
        <button class="walk-bags frost" hidden aria-haspopup="dialog">Find bags</button>
        <button class="walk-curb frost" hidden>Walk outside</button>
        <button class="walk-ride frost" data-ride hidden>Ride down</button>
        <button class="walk-level walk-desk frost" data-return hidden></button>
      </div>
      <div class="walk-foot">
        <button class="walk-map gate-inlay" aria-haspopup="dialog"></button>
        <div class="walk-options">
          <label class="walk-go frost"><select data-gate aria-label="Go to baggage claim, a gate or a shop"><option value="">Choose a place</option><optgroup label="Arrivals"><option value="gallery">Upper arrivals hall</option><option value="baggage">Baggage claim · Escalators</option><option value="carousels">Baggage claim · Carousels</option><option value="pickup">Passenger pickup · Curb</option></optgroup><optgroup label="International arrivals"><option value="international">International escalators</option><option value="passport">Passport control</option><option value="claim8">International baggage · 8</option></optgroup><optgroup label="Gates">${[...plan.gates, plan.lowerGate].sort((a, b) => a.ref - b.ref).map(g => `<option value="${g.ref}">Gate ${g.ref}${g === plan.lowerGate ? ' entrance' : ''}</option>`).join('')}</optgroup><optgroup label="Parkside"><option value="stairs">Illuminated stairs</option><option value="deck">Upper deck</option></optgroup>${menu('Food and drink', (p) => /food|coffee|bar/.test(p.kind))}${menu('Shops', (p) => !/food|coffee|bar/.test(p.kind))}</select></label>
          <button class="walk-out frost" aria-label="Aerial view"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5m6-6l-6 6 6 6"/></svg><span>Aerial <i>view</i></span></button>
          <a class="photo-camera frost" data-evidence href="../evidence/" aria-label="Help build Open AUS" aria-haspopup="dialog" title="Share airport photos"></a>
          <button class="walk-help frost" aria-label="How to walk" aria-pressed="true"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.7M12 17v.01"/></svg></button>
        </div>
      </div>
      ${coarse ? '<button class="walk-step frost" aria-label="Hold to walk forward"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5m-6 6l6-6 6 6"/></svg></button>' : ''}
      <div class="walk-how ui-how">${coarse ? 'Drag to look · Tap the floor to walk' : 'Drag to look around · Click the floor or use the arrow keys to walk'}</div>
      <dialog class="bag-board" aria-labelledby="bag-heading">
        <header><h2 id="bag-heading">Baggage claim</h2><button type="button" aria-label="Close baggage board">✕</button></header>
        <p></p>
        <input type="search" placeholder="Flight, city or airport code" aria-label="Find an arriving flight">
        <div class="bag-labels"><strong>Flight</strong><strong>From</strong><strong>Arrival</strong><strong>Belt</strong></div>
        <div class="bag-rows"></div>
      </dialog>
      <div class="walk-fade"></div>`;
    document.body.append(box);
    const $ = (s) => box.querySelector(s), pad = $('.walk-pad'), fade = $('.walk-fade');

    /* ---------- where you are */
    const lower = plan.lowerGate;
    const at = { lower: false, x: -430, z: 4, yaw: 0, pitch: 0 };          // yaw 0 looks south, along +z; it grows toward the east
    const aim = { yaw: 0, pitch: 0 }, keys = new Set();
    let on = false, route = null, speed = 0, drag = null, held = false, back = null, moving = false, busy = false, whereKey = '', told = 0, fov = 64, forward = 0, shadeAt = null, seen = null, roll = 0, named = null;
    const turnTo = (x, z, y = 0) => { aim.yaw = Math.atan2(x - at.x, z - at.z); aim.pitch = Math.atan2(y - plan.EYE - 0.2, Math.hypot(x - at.x, z - at.z)); };
    const wake = () => { moving = true; host.requestDraw(); };

    let claim, returnPoint;
    function visitClaim(ref) {
      claim ??= AUS.inside.baggage(THREE, plan.baggagePlan());
      returnPoint ??= { ...at, named };
      const { gallery, south, belts } = claim.plan;
      const belt = belts[3];
      at.lower = false;
      if (ref === 'pickup') {
        at.x = -455; at.z = -63;
        aim.yaw = at.yaw = -1.96; aim.pitch = at.pitch = -.03;
      } else if (ref === 'international') {
        at.x = gallery.banks[3] + gallery.lane; at.z = south + 1;
        aim.yaw = at.yaw = -2.78; aim.pitch = at.pitch = -.52;
      } else if (ref === 'passport') {
        at.x = -335; at.z = -47;
        aim.yaw = at.yaw = -1.49; aim.pitch = at.pitch = 0;
      } else if (ref === 'claim8') {
        at.x = -369; at.z = -54;
        aim.yaw = at.yaw = -.79; aim.pitch = at.pitch = -.035;
      } else if (ref === 'gallery') {
        at.x = -478; at.z = south + 7;
        aim.yaw = at.yaw = 1.57; aim.pitch = at.pitch = -.045;
      } else if (ref === 'carousels') {
        at.x = belt.x - 5.8; at.z = belt.z - 10;
        aim.yaw = at.yaw = .79; aim.pitch = at.pitch = .03;
      } else {
        at.x = gallery.banks[1] + gallery.lane; at.z = south + 1.25;
        aim.yaw = at.yaw = Math.PI; aim.pitch = at.pitch = -.43;
      }
      named = route = null; roll = speed = 0;
      mark.visible = false; claim.scene.add(mark);
      $('.walk-map').style.display = 'none';
      cfg.t=null; whereKey=''; bagsButton.hidden=false;
      done();
      return true;
    }
    function exitClaim() {
      if (!returnPoint) return;
      const { named: label, ...position } = returnPoint;
      Object.assign(at, position); named = label; returnPoint = null;
      aim.yaw = at.yaw; aim.pitch = at.pitch;
      route = null; roll = speed = 0;
      mark.visible = false; model.group.add(mark);
      cfg.selected=null;
      bagsButton.hidden=curbButton.hidden=rideButton.hidden=true;
      if(bagBoard.open) bagBoard.close();
      $('.walk-map').style.display = '';
      whereKey = '';
    }

    function place(x, z, look) {
      exitClaim();
      const p = plan.nearest(x, z, 40) || [-430, 18];
      at.lower = false; at.x = p[0]; at.z = p[1]; route = null; speed = roll = 0; named = null; mark.visible = false;
      if (look) turnTo(look[0], look[1], look[2] ?? 0);
      at.yaw = aim.yaw; at.pitch = aim.pitch; told = 0;
    }
    function toGate(ref) {
      if (['pickup','baggage','carousels','gallery','international','passport','claim8'].includes(ref)) return visitClaim(ref);
      const { deck, lowerGate } = plan;
      if (String(ref) === lowerGate.ref) {
        place(...lowerGate.view, [lowerGate.x + 1.8, lowerGate.z, 1.58]);
        named = { entrance: true, x: at.x, z: at.z };
        return true;
      }
      if (ref === 'stairs' || ref === 'deck') {
        if (ref === 'stairs') place(deck.start - 3.7, deck.stairZ, [deck.end, deck.stairZ, 5.4]);
        else place(deck.x, deck.z - 3.6, [deck.x + 9, deck.z + 9, 0.35]);
        named = { stairs: ref === 'stairs', x: at.x, z: at.z };
        return true;
      }
      const g = plan.gates.find((q) => q.ref === String(ref)); if (!g) return false;
      const plane = host.planeAt?.(g.ref), l = plan.lookout(g, plane, (AUS.bridgePlan || []).map((b) => ({ ref: b.ref, link: b.site.link[0], R: b.R, C: b.C })));
      if (!l) return false;
      place(l.x, l.z, [l.at[0], l.at[1], 1.4]);
      named = { gate: g, x: at.x, z: at.z, fov: l.fov };                 // the best window can be nearer the next gate along: keep the name that was asked for
      return true;
    }
    const levelButton = $('.walk-level'), rideButton = $('[data-ride]');
    const curbButton=$('.walk-curb'), bagsButton=$('.walk-bags'), bagBoard=$('.bag-board');
    curbButton.onclick=()=>{
      const {curb,north}=claim.plan;
      const x=curb.nearest(curb.doors,at.x), outside=at.z<north;
      walkTo(x,north+(outside?3:-3),false,outside?0:-1.96);
      pad.focus({preventScroll:true});
    };
    const search=$('.bag-board input');
    search.oninput=()=>{renderBags();$('.bag-rows').scrollTop=0;};
    function renderBags() {
      const rows=$('.bag-rows'), previous=rows.scrollTop;
      const replay=report?.replay;
      $('.bag-board p').textContent=(replay?'Replay · Estimated carousels':'Airport board · Austin time')+' · Select a flight to walk to its belt.';
      rows.replaceChildren();
      const match=search.value.toLowerCase().replace(/\s+/g,'');
      const flights=cfg.bags.filter(r=>[r.number,r.city,r.code].some(v=>v?.toLowerCase().replace(/\s+/g,'').includes(match)));
      if(!flights.length) rows.textContent=cfg.updating?'Updating flight information…':
        cfg.bags.length?'No matching arrivals.':'No recent or upcoming assignments available.';
      for(const r of flights){
        const btn=document.createElement('button');
        btn.disabled=!r.carousel;
        for(const text of [r.number,r.city,r.time,r.carousel||'—']){
          const cell=document.createElement('span');cell.textContent=text;btn.append(cell);
        }
        btn.onclick=()=>{
          cfg.selected={number:r.number,at:r.at};
          cfg.t=null;
          const belt=claim.plan.belts[r.carousel-1];
          bagBoard.close();
          if(r.carousel===8 && at.x<claim.plan.arrivals.exit) {
            through(()=>visitClaim('claim8'));
          } else walkTo(belt.x,belt.z-10.6,false,0);
          pad.focus({preventScroll:true});
        };
        rows.append(btn);
      }
      rows.scrollTop=previous;
    }
    bagsButton.onclick=()=>{
      keys.clear();route=null;roll=speed=0;
      search.value='';renderBags();bagBoard.showModal();$('.bag-rows').scrollTop=0;
    };
    $('.bag-board header button').onclick=()=>bagBoard.close();
    function arrivalStep(hall) {
      if (at.z >= hall.south || at.x <= hall.arrivals.exit) return null;
      if (at.x <= hall.arrivals.entrance) return ['Exit to arrivals',-389,-56,-1.57];
      if (at.x <= -353) return ['Collect bags',-369,-54,-.79];
      return ['Walk to desks',-353.5,-46,-Math.PI/2];
    }
    rideButton.onclick = () => {
      if (!returnPoint) return;
      const hall = claim.plan, { gallery: g } = hall;
      const next = arrivalStep(hall);
      if (next) {
        walkTo(next[1], next[2], false, next[3]);
        pad.focus({preventScroll:true});
        return;
      }
      const down = at.z >= hall.south, bank = hall.bankAt(at.x);
      const x = bank + (down ? g.lane : -g.lane);
      const start = [x, down ? hall.south + 1 : g.foot - 2];
      const end = [x, down ? g.foot - 4.5 : hall.south + 2];
      const yaw = !down ? 0 : bank === hall.arrivals.bank ? -1.5 : 1.12;
      const way = hall.path([at.x, at.z], start);
      if (!way) return;
      if (still) {
        through(() => {
          [at.x, at.z] = end;
          aim.yaw = at.yaw = yaw; aim.pitch = at.pitch = 0;
        });
      } else {
        route = { way: [...way, end], pace: WALK, turn: true, ride: true, finishYaw: yaw };
        speed = roll = 0;
        wake();
      }
      pad.focus({ preventScroll:true });
    };
    // The title and the open search panel share the same action at this location.
    function changeLevel() {
      if (returnPoint) {
        through(exitClaim);
        pad.focus({preventScroll:true});
        return;
      }
      done();
      if (levelButton.dataset.ref === lower.ref) {
        if (at.lower) walkTo(...lower.view, false);
        else walkTo(...lower.destination, true, 1.02);
      } else {
        const display = model.displays.find(d => d.gate.ref === levelButton.dataset.ref);
        if (!display) return;
        through(() => {
          if (named?.desk) return toGate(display.gate.ref);
          const q = plan.deskView(display, innerWidth < innerHeight);
          if (!q) return;
          place(...q, [display.x, display.z, 1.95]);
          named = {gate: display.gate, desk: true, x: at.x, z: at.z};
        });
      }
      pad.focus({preventScroll:true});
    }
    levelButton.onclick = changeLevel;
    /** in front of a shop, far enough back to read its sign */
    function toShop(p) {
      const f = plan.front(p); if (!f) return false;
      place(f.x, f.z, [p.x, p.z, 2.2]);
      named = { shop: p, x: at.x, z: at.z };
      return true;
    }
    async function through(change) {                           // a quick fade, so a jump never streaks across the building
      if (busy) return; busy = true;
      fade.classList.add('on');
      await new Promise((r) => setTimeout(r, still ? 20 : 220));
      change(); told = 0; wake();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      fade.classList.remove('on'); busy = false;
    }
    function walkTo(x, z, below = at.lower, finishYaw) {
      const way = returnPoint ? claim.plan.path([at.x, at.z], [x, z]) : lower.route([at.x, at.z], [x, z], at.lower, below);
      if (!way) return;
      const transfer = below !== at.lower;
      if (transfer) named = null;
      roll = 0;
      if (still) {
        through(() => {
          [at.x, at.z] = way[way.length - 1]; at.lower = below;
          if (transfer || finishYaw !== undefined) {
            at.yaw = aim.yaw = finishYaw ?? (below ? -Math.PI / 2 : Math.PI / 2);
            at.pitch = aim.pitch = 0;
          }
        });
        return;
      }
      let far = 0, p = [at.x, at.z];
      for (const q of way) { far += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
      route = { way, pace: transfer ? 2.2 : Math.max(WALK, Math.min(16, far / 5)), turn: true, finishYaw };
      wake();
    }
    function move(dx, dz) {
      if (returnPoint) [at.x, at.z] = claim.plan.step(at.x, at.z, dx, dz);
      else [at.x, at.z, at.lower] = lower.move(at.x, at.z, at.lower, dx, dz);
    }

    /* ---------- pointer, wheel, keys */
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    function floorAt(cx, cy) {                                 // the floor under the pointer, or the last of it before a wall
      ndc.set((cx / innerWidth) * 2 - 1, 1 - (cy / innerHeight) * 2); ray.setFromCamera(ndc, camera);
      const { origin: o, direction: d } = ray.ray, flat = Math.hypot(d.x, d.z);
      if (returnPoint) {
        const hall = claim.plan;
        for (let t = .2; t < 90; t += .1) {
          const x = o.x + t * d.x, z = o.z + t * d.z;
          if (x < hall.curb.west || x > hall.east || z < hall.curb.garage || z > hall.gallery.back) break;
          const above = o.y + d.y * t - hall.floor - hall.rise(x, z);
          if (above <= .04 && above >= -.12 && hall.free(x,z)) return [x,z];
        }
        return null;
      }
      // Trace through the actual opening before testing the upper floor.
      // The concourse is visible again near the top of the escalator.
      if (at.lower || Math.abs(o.x - lower.x) < 22) {
        for (let t = 0.15; t < 32; t += 0.075) {
          const x = o.x + t * d.x, z = o.z + t * d.z, y = o.y + t * d.y;
          if (y < lower.room.floor - 0.1) break;
          const lane = x >= lower.foot && x <= lower.lip + 0.86 && Math.abs(z - lower.z) < lower.width / 2;
          if (!at.lower && y <= plan.FLOOR && !lane) break;
          if (at.lower && o.y > plan.FLOOR && x >= lower.mouth && y <= plan.FLOOR && d.y < 0) {
            const q = plan.nearest(x, z, 0.9);
            return q && [...q, false];
          }
          if ((lane || at.lower) && y <= plan.FLOOR + plan.riseAt(x, z, true)) {
            const q = lower.nearest(x, z, 0.9);
            return q && [...q, true];
          }
        }
        if (at.lower) return null;
      }
      // Intersect the staircase and deck before testing the concourse plane.
      if (o.x > plan.deck.start - 45 && flat > 0.001) {
        for (let t = 0.4; t < 60; t += 0.12) {
          const x = o.x + t * d.x, z = o.z + t * d.z, rise = plan.riseAt(x, z);
          const above = o.y + t * d.y - plan.FLOOR;
          if (above < 0) break;
          if (rise && above <= rise + 0.1 && above >= rise - 0.14 && plan.free(x, z)) return [x, z];
        }
      }
      const end = d.y < -0.004 ? Math.min(90, ((plan.FLOOR - o.y) / d.y) * flat) : 0; if (end <= 0.4) return null;
      let last = null;
      for (let s = 0.3; s <= end; s += 0.3) { const x = o.x + (d.x / flat) * s, z = o.z + (d.z / flat) * s; if (!plan.indoors(x, z)) break; last = [x, z, s]; }
      if (!last || last[2] < end - 0.6) return null;           // pointing at a wall or out of a window
      return plan.nearest(last[0], last[1], 1.6);
    }
    const hint = (p) => { const show = !!p; if (show) mark.position.set(p[0], returnPoint ? claim.plan.floor + claim.plan.rise(...p) + 0.11 : plan.FLOOR + plan.riseAt(...p) + 0.13, p[1]); if (mark.visible !== show || show) { mark.visible = show; host.requestDraw(); } pad.classList.toggle('go', show); };
    pad.addEventListener('pointerdown', (e) => { if (!e.isPrimary) return; pad.focus({ preventScroll: true }); drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, far: 0, t: performance.now() }; try { pad.setPointerCapture(e.pointerId); } catch {} });
    pad.addEventListener('pointermove', (e) => {
      if (!e.isPrimary) return;
      if (!drag) { if (e.pointerType === 'mouse') hint(floorAt(e.clientX, e.clientY)); return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.far = Math.max(drag.far, Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0));
      if (drag.far < 5) return;
      const k = LOOK * (camera.fov / 64) * (e.pointerType === 'touch' ? 1.35 : 1);
      aim.yaw += dx * k; aim.pitch = THREE.MathUtils.clamp(aim.pitch + dy * k, -1.1, 1.15);
      if (route) route.turn = false;
      mark.visible = false; pad.classList.add('drag'); done(); wake();
    });
    const drop = (e) => {
      if (!drag || !e.isPrimary) return;
      const tap = drag.far < 7 && performance.now() - drag.t < 500 && e.type === 'pointerup'; drag = null; pad.classList.remove('drag');
      if (tap) { const p = floorAt(e.clientX, e.clientY); if (p) { walkTo(...p); done(); } }
    };
    pad.addEventListener('pointerup', drop); pad.addEventListener('pointercancel', drop); pad.addEventListener('pointerleave', () => hint(null));
    box.addEventListener('wheel', (e) => { if(bagBoard.open) return; e.preventDefault(); const unit = e.deltaMode === 1 ? 16 : 1; roll = THREE.MathUtils.clamp(roll - e.deltaY * unit * 0.012, -5, 5); route = null; done(); wake(); }, { passive: false });
    const MOVE = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'l', d: 'r', arrowleft: 'tl', arrowright: 'tr', shift: 'run' };
    addEventListener('keydown', (e) => {
      if (!on || document.querySelector('#photo-dialog[open], .gate-dialog[open], .bag-board[open]')) return;
      if (e.target.closest?.('.ui-feed')) return;               // typing in the box is not walking
      e.stopImmediatePropagation();                            // the aerial view's keys rest while you are inside
      if (e.target.closest?.('select') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') { host.leave(); return; }
      const m = MOVE[e.key.toLowerCase()]; if (!m) return;
      if (m !== 'run') { e.preventDefault(); route = null; done(); }
      keys.add(m); wake();
    }, true);
    addEventListener('keyup', (e) => { const m = MOVE[e.key.toLowerCase()]; if (m) keys.delete(m); }, true);
    addEventListener('blur', () => keys.clear());
    const step = $('.walk-step');
    if (step) { step.addEventListener('pointerdown', (e) => { held = true; route = null; done(); wake(); try { step.setPointerCapture(e.pointerId); } catch {} }); for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) step.addEventListener(ev, () => { held = false; }); step.addEventListener('contextmenu', (e) => e.preventDefault()); }
    $('.photo-camera').onclick = event => {
      const gate=/^(?:Near )?Gate (\d+)$/.exec($('[data-where]').textContent);
      const params=new URLSearchParams({area:gate?'Gate '+gate[1]:'Terminal interior',subject:'Interior details',
        locator:$('[data-where]').textContent,view:[...camera.position.toArray(),...controls.target.toArray()].map(Math.round).join(',')});
      event.currentTarget.href='../evidence/#'+params;
      keys.clear();
    };
    $('.walk-out').onclick = () => host.leave();
    const go = (ref) => { if (ref) through(() => (/^s[0-9]/.test(ref) ? toShop(spots[+ref.slice(1)]) : toGate(ref))); pad.focus({ preventScroll: true }); };
    $('[data-gate]').onchange = (e) => { const ref = e.target.value; e.target.value = ''; go(ref); };
    const inset = AUS.terminalMap($('.walk-map'), ref => {
      through(() => toGate(ref));
      pad.focus({ preventScroll: true });
    });
    function instructions(show) {
      $('.walk-how').classList.toggle('gone',!show);
      $('.walk-help').setAttribute('aria-pressed',String(show));
    }
    $('.walk-help').onclick=()=>instructions($('.walk-how').classList.contains('gone'));
    function done() { if (!$('.walk-how').classList.contains('gone')) instructions(false); }

    /* ---------- each frame */
    const forwardV = new THREE.Vector3();
    function update(dt) {
      const t = Math.min(dt, 0.1);
      const turn = (keys.has('tl') ? 1 : 0) - (keys.has('tr') ? 1 : 0); aim.yaw += turn * 1.7 * t;
      const f = (keys.has('f') || held ? 1 : 0) - (keys.has('b') ? 1 : 0), side = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0);
      let going = f !== 0 || side !== 0;
      if (going) {
        route = null; const top = keys.has('run') ? RUN : WALK; speed += (top - speed) * (1 - Math.exp(-t * 7));
        const l = Math.hypot(f, side), sy = Math.sin(at.yaw), cy = Math.cos(at.yaw), d = (speed * t) / l;
        move((sy * f - cy * side) * d, (cy * f + sy * side) * d);
      } else if (Math.abs(roll) > 0.02) {
        const d = roll * (1 - Math.exp(-t * 9)); roll -= d; move(Math.sin(at.yaw) * d, Math.cos(at.yaw) * d); going = true;
      } else if (route) {
        const onSteps = returnPoint && claim.plan.rise(at.x, at.z) > 0 && at.z < claim.plan.south;
        going = true; speed += ((onSteps ? 1.42 : route.pace) - speed) * (1 - Math.exp(-t * 3.2));
        let left = speed * t, rest = 0, p = [at.x, at.z]; for (const q of route.way) { rest += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
        left = Math.min(left, Math.max(0.012, rest * (1 - Math.exp(-t * 4))));
        while (left > 0 && route.way.length) {
          const [x, z, changeLevel] = route.way[0], d = Math.hypot(x - at.x, z - at.z);
          if (d <= left) {
            at.x = x; at.z = z;
            if (changeLevel !== undefined) at.lower = changeLevel;
            left -= d; route.way.shift();
          } else {
            at.x += (x - at.x) * left / d; at.z += (z - at.z) * left / d; left = 0;
          }
        }
        if (route.turn && route.way.length) {
          const [x, z] = route.way[0], dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz);
          if (route.finishYaw !== undefined && rest < (route.ride ? 4 : 1.5)) {
            const off = route.finishYaw - aim.yaw;
            aim.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-t * 3));
            aim.pitch += (-0.06 - aim.pitch) * (1 - Math.exp(-t * 3));
          } else if (d > 1.2) {
            const want = Math.atan2(dx, dz), off = Math.atan2(Math.sin(want - aim.yaw), Math.cos(want - aim.yaw));
            aim.yaw += off * (1 - Math.exp(-t * 2.4));
            // Follow the slope just ahead when climbing or descending.
            const ahead = Math.min(3, d);
            const height = returnPoint ? claim.plan.rise : plan.riseAt;
            const rise = height(at.x + dx * ahead / d, at.z + dz * ahead / d, at.lower) - height(at.x, at.z, at.lower);
            const pitch = 0.7 * Math.atan2(rise, ahead) - 0.02;
            aim.pitch += (pitch - aim.pitch) * (1 - Math.exp(-t * 1.6));
          }
        }
        if (!route.way.length) route = null;
      } else {
        speed = 0;
        if (returnPoint && !still) {
          const { gallery: g, bankAt, south } = claim.plan;
          const offset = at.x - bankAt(at.x);
          if (Math.abs(offset) < g.half && at.z < south && at.z > g.foot - .8) {
            move(0, -Math.sign(offset) * t * .72);
            going = true;
          }
        }
      }
      const ease = still ? 1 : 1 - Math.exp(-t * 18);
      at.yaw += (aim.yaw - at.yaw) * ease; at.pitch += (aim.pitch - at.pitch) * ease;
      const settling = Math.abs(aim.yaw - at.yaw) > 0.0006 || Math.abs(aim.pitch - at.pitch) > 0.0006;
      if (named?.fov && (going || settling || turn)) named.fov = null;
      // Return smoothly to the walking lens once the visitor moves.
      const normal = innerWidth / innerHeight < 0.8 ? 74 : 62;
      const widening = !still && !named?.fov && camera.near === 0.12 && camera.fov < normal - 0.1;
      const wide = named?.fov || (widening ? camera.fov + (normal-camera.fov)*ease : normal);
      if (camera.fov !== wide || camera.near !== 0.12) { camera.fov = wide; camera.near = 0.12; camera.far = 30000; host.applyView(); }
      forwardV.set(Math.sin(at.yaw) * Math.cos(at.pitch), Math.sin(at.pitch), Math.cos(at.yaw) * Math.cos(at.pitch));
      if (returnPoint && !still) claim.update(t);
      camera.position.set(at.x, returnPoint ? claim.plan.floor + claim.plan.rise(at.x, at.z) + plan.EYE : EYE + plan.riseAt(at.x, at.z, at.lower), at.z);
      controls.target.copy(camera.position).addScaledVector(forwardV, 60);
      camera.lookAt(controls.target);
      if (!returnPoint && (!seen || Math.hypot(seen[0] - at.x, seen[1] - at.z) > 4)) { seen = [at.x, at.z]; model.nearTo(at.x, at.z); }
      if (!returnPoint && (!shadeAt || Math.hypot(shadeAt[0] - at.x, shadeAt[1] - at.z) > 45)) { shadeAt = [at.x, at.z]; host.aimShadows(new THREE.Vector3(at.x, 0, at.z), lite ? 150 : 170); }
      if (going && mark.visible && Math.hypot(mark.position.x - at.x, mark.position.z - at.z) < 0.8) mark.visible = false;
      moving = widening || going || settling || turn !== 0;
      const now = performance.now();
      if (cfg.t == null || now >= cfg.flip || Date.now() >= cfg.deadline || now - told > (moving ? 120 : 1500)) { told = now; tell(); }
      if (moving) host.requestDraw();
    }
    const cfg = { byGate: new Map(), bags: [] };
    let subscription, report, offset = 0, failed = false;
    function refreshBoard() {
      const now = Date.now() + offset;
      const current = report && now - report.asOf < 120000;
      const departures = current ? AUS.inside.boardRows(report.departures, now) : host.watchBoard ? [] : host.flights?.() || [];
      cfg.byGate = AUS.inside.nextByGate(departures);
      const empty = !host.watchBoard ? undefined : report?.updated?.departures===null ? 'Updating flight information…' : current ? 'No upcoming flights' :
        failed || report ? 'AUS board unavailable' : 'Loading AUS flights…';
      if (model.screens(ref => cfg.byGate.get(ref), departures, cfg.turn, empty, now)) host.requestDraw();
      if(returnPoint){
        const bags=AUS.inside.claimRows(current?report:null,now);
        const updating=report?.updated?.arrivals===null;
        const changed=cfg.updating!==updating||JSON.stringify(cfg.bags)!==JSON.stringify(bags);
        cfg.updating=updating;
        cfg.bags=bags;
        if(claim.screens.update(cfg.bags,cfg.turn,!!report?.replay,cfg.selected,updating)) host.requestDraw();
        if(changed && bagBoard.open) renderBags();
      }
      cfg.t = performance.now();
      cfg.deadline = Math.min((Math.floor(now / 60000) + 1) * 60000, current ? report.asOf + 120000 : Infinity) - offset;
    }
    function tell() {
      if (named && Math.hypot(named.x - at.x, named.z - at.z) > 5) named = null;
      if (performance.now() >= cfg.flip) {
        cfg.turn++; cfg.flip = performance.now() + 12000; cfg.t = null;
      }
      if (cfg.t == null ||
          Date.now() >= cfg.deadline ||
          (!host.watchBoard && performance.now() - cfg.t > 4000)) refreshBoard();
      if (returnPoint) {
        const nearest = claim.plan.belts.reduce((a, b) => Math.abs(at.x - a.x) < Math.abs(at.x - b.x) ? a : b);
        const upper = at.z >= claim.plan.south;
        const onSteps = !upper && claim.plan.rise(at.x, at.z) > 0;
        const next = arrivalStep(claim.plan);
        const passport = at.x >= claim.plan.arrivals.entrance;
        const outside=at.z<claim.plan.north;
        const post=claim.plan.curb.letter(at.x);
        const outsideTitle=at.z<claim.plan.curb.garage+4?'Red Garage':Math.abs(at.z-claim.plan.curb.island)<1.55?'Parking shuttles':at.z<claim.plan.curb.edge?'Pedestrian crossing':'Passenger pickup';
        const title = outside ? outsideTitle : passport ? (upper || onSteps ? 'International arrivals' : 'Passport control') :
          next ? 'International baggage claim' : upper ? 'Upper arrivals hall' : 'Baggage claim';
        const key = title + nearest.number + upper + onSteps + !!route + next?.[0] + post;
        if (whereKey !== key) {
          whereKey = key;
          curbButton.hidden=!!next || upper || onSteps || !!route;
          curbButton.textContent=outside?'Walk inside':'Walk outside';
          rideButton.hidden = outside || onSteps || !!route;
          rideButton.textContent = next?.[0] || (upper ? 'Ride down' : 'Ride up');
          $('[data-where]').textContent = title;
          $('[data-flight]').textContent = outside ? (outsideTitle==='Passenger pickup'?'Lower curb · Column '+post:'Ground transportation') : onSteps ? 'Escalators' : upper ? (passport ? 'Upper level · Passport control below' : 'Ticketing · Baggage claim below') :
            passport ? 'Lower level · International arrivals' : 'Lower level · Carousel ' + nearest.number;
          levelButton.hidden = false;
          levelButton.textContent = 'Back to terminal';
          where = { name: title, detail: $('[data-flight]').textContent, level: 'Back to terminal' };
        }
        host.told?.();
        return;
      }
      const rise = plan.riseAt(at.x, at.z);
      const entrance = !named?.gate && (at.lower || named?.entrance || Math.hypot(at.x - lower.x, at.z - lower.z) < 6.6 ||
        Math.hypot(at.x - lower.view[0], at.z - lower.view[1]) < 2);
      const downstairs = at.lower && plan.riseAt(at.x, at.z, true) < -3.4;
      const level = entrance ? 'Gate 13' : rise >= plan.deck.y - plan.FLOOR - 0.01 ? 'Parkside upper deck' :
        rise || named?.stairs ? 'Parkside stairs' : null;
      // A chosen desk or window can fall within a neighboring shop's footprint.
      const shop = named?.gate ? null : level ? { name: level, gate: plan.bar.gate } :
        plan.shopAt(at.x, at.z) || plan.counterAt(at.x, at.z, 2.6, at.yaw) || named?.shop;
      const near = named?.gate ? { gate: named.gate, d: 0 } : plan.gateNear(at.x, at.z);
      inset.update(entrance ? lower.ref : shop?.gate || near.gate.ref, at, camera.position, controls.target);
      const f = cfg.byGate.get(near.gate.ref);
      const aircraft = !shop && !f && host.gateInfo?.(near.gate.ref);
      const detail = downstairs ? 'Lower level · Boarding lounge' : at.lower ? 'Escalators' : entrance ? 'Entrance to lower-level boarding' : shop ? 'Near Gate ' + (shop.gate || near.gate.ref) :
        f ? [f.number, f.city, f.time !== '—' && f.time, f.status].filter(Boolean).join(' · ') :
        aircraft ? aircraft.title + ' · ' + aircraft.sub : 'No aircraft at this gate now';
      const key = (shop?.name || '') + near.gate.ref + '|' + detail + (near.d > 34) + !!named?.desk;
      if (key !== whereKey) {
        whereKey = key;
        $('[data-where]').textContent = shop ? shop.name : (near.d > 34 ? 'Near Gate ' : 'Gate ') + near.gate.ref;
        $('[data-flight]').textContent = detail;
        const desk = !shop && near.d <= 34 && model.displays.some(d => d.gate === near.gate);
        levelButton.hidden = !entrance && !desk;
        levelButton.dataset.ref = entrance ? lower.ref : near.gate.ref;
        levelButton.textContent = entrance ? (at.lower ? 'Back upstairs' : 'Walk down') :
          !desk ? '' : named?.desk ? 'Window view' : 'Gate desk';
        where = { name: $('[data-where]').textContent, detail, level: levelButton.textContent, flight: !shop && !entrance && !at.lower };
      }
      host.told?.();
    }
    let where = { name: '', detail: '', level: '', flight: false };   // where the visitor is, for the box beside the view
    let hidden = [];
    function before() {
      model.light(host.sun, host.hemi, host.sunDir, host.skyColor?.());
      hidden = scene.children.filter((c) => c !== model.group && c.name !== 'Austin sky' && !c.isLight && !c.isCamera && c !== host.sun.target);
      model.mirror(renderer, scene, camera, hidden);
    }

    return {
      get baggage() { return on && returnPoint ? claim : null; },
      // For the box: what there is to walk to, where the visitor is, and how to get about.
      spots: spots.map((p, i) => ({ to: 's' + i, name: p.name, kind: p.kind, gate: p.gate, x: p.x, z: p.z })), refs: [...plan.gates, lower].map((g) => g.ref),
      get where() { return where; }, get gate() { return inset.current; }, go, changeLevel, map: () => $('.walk-map').click(), focus: () => pad.focus({ preventScroll: true }),
      get on() { return on; }, get moving() { return on && (moving || !!drag || busy); }, plan, model, at, box,
      enter(ref) {
        back = { p: camera.position.clone(), t: controls.target.clone(), fov: camera.fov, near: camera.near, far: camera.far, enabled: controls.enabled };
        on = true; controls.enabled = false; controls.autoRotate = false; box.hidden = false; document.body.classList.add('inside');
        for (const [m, , cut] of shells) m.geometry.setIndex(cut);
        setBack(true);
        model.group.visible = true; shadeAt = null; told = 0; cfg.t = null; whereKey = '';
        report = null; failed = false; cfg.turn = 0;
        cfg.flip = performance.now() + 12000;
        const watch = host.watchBoard?.((data, shift) => {
          if (!on || subscription !== watch) return;
          report = data; offset = shift; failed = false; cfg.t = null; wake();
        }, () => {
          if (!on || subscription !== watch) return;
          failed = true; cfg.t = null; wake();
        });
        subscription = watch;
        named = null;
        const area=!claim && new URLSearchParams(location.search).get('area');
        if (!ref && ['pickup','baggage','carousels','gallery','international','passport','claim8'].includes(area)) ref=area;
        if (!(ref && toGate(ref))) { at.x = -470; at.z = 18; place(-470, 18); aim.yaw = at.yaw = 1.25; aim.pitch = at.pitch = 0.05; }
        update(0); tell(); pad.focus({ preventScroll: true }); wake();
      },
      leave() {
        exitClaim();
        subscription?.stop(); subscription = null;
        on = false; keys.clear(); route = null; drag = null; held = false; roll = 0; mark.visible = false;
        model.group.visible = false; box.hidden = true; document.body.classList.remove('inside');
        for (const [m, whole] of shells) m.geometry.setIndex(whole);
        setBack(false);
        camera.position.copy(back.p); controls.target.copy(back.t); camera.fov = back.fov; camera.near = back.near; camera.far = back.far; controls.enabled = back.enabled; host.applyView();
        camera.lookAt(controls.target); host.requestDraw();
      },
      update, before, toGate, place, walkTo, aimAt: (y, t) => { aim.yaw = at.yaw = y; aim.pitch = at.pitch = t; wake(); }, nudge: wake, fade: (v) => fade.classList.toggle('on', v), esc,
    };
  }
  AUS.inside.start = start;
})();
