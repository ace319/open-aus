/* Sitting in the cockpit: the look around, the instruments' data and the way back out.
   AUS.cockpit.start(host) returns { on, moving, enter(item), leave(), update(dt), render() }.

   The flight deck is a small scene of its own, drawn over the finished airport with a fresh depth buffer. The airport can
   then keep a depth range that holds painted lines steady kilometers away, while the panels sit half a meter from the eye. */
(() => {
  const AUS = window.AUS;
  const LOOK = 0.0036, FIELD = 542;   // the airport's elevation in feet
  const AHEAD = { yaw: 0.12, pitch: -0.1 };   // mostly window, with the main displays along the bottom

  function start(host) {
    const { THREE, camera, renderer, controls, still, coarse, lite } = host, rad = Math.PI / 180;
    const scene = new THREE.Scene(), box = document.createElement('div');
    box.className = 'cockpit'; box.hidden = true;
    box.innerHTML = `
      <div class="cockpit-pad" tabindex="0" role="application" aria-label="In the cockpit. Drag or use the arrow keys to look around. Escape goes back outside."></div>
      <div class="cockpit-title"><small>Cockpit view</small><b data-name></b><span data-line></span></div>
      <button class="cockpit-out"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H5m6-6l-6 6 6 6"/></svg><span>Outside view</span></button>
      <div class="cockpit-how">${coarse ? 'Drag to look around · Pinch to look closer' : 'Drag to look around · Scroll to look closer'}</div>
      <button class="cockpit-ahead" hidden>Look ahead</button>
      <div class="cockpit-fade"></div>`;
    document.body.append(box);
    const $ = (s) => box.querySelector(s), pad = $('.cockpit-pad'), fade = $('.cockpit-fade');
    const put = (s, t) => { const n = $(s); if (n.textContent !== t) n.textContent = t; };

    let on = false, item = null, deck = null, deckType = '', zoom = 0, zoomTo = 0, moving = false, back = null, told = 0, drawn = 0, shaded = null, shown = null, checked = 0;
    let climb = 0, wasHeight = null, thrust = 0, busy = false;
    const seat = -1;   // the captain's, on the left
    const at = { ...AHEAD }, aim = { ...AHEAD }, keys = new Set(), touches = new Map();
    const wake = () => { moving = true; host.requestDraw(); };

    /* ---------- the aircraft's own skin
       From within, its painted body would wall in the view. While someone sits inside, its meshes wear a material that
       draws nothing in the picture. Shadows have materials of their own, so its shadow stays on the ground. */
    const skins = new Map(), clear = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    function open(group) { group?.traverse((m) => { if (m.isMesh && m.material !== clear) { skins.set(m, m.material); m.material = clear; } }); }
    function close() { for (const [m, was] of skins) m.material = was; skins.clear(); }

    /* ---------- what the instruments read */
    function power(phase, speed, gate) {
      if (gate) return 0;
      if (/Takeoff|Lifting|Rotat/i.test(phase)) return 95;
      if (/Climb|Departing/i.test(phase)) return 88;
      if (/approach|Landing in|Airborne|Final/i.test(phase)) return 54;
      if (/roll/i.test(phase)) return speed > 55 ? 40 : 24;
      if (/Pushback/i.test(phase)) return 0;
      return speed > 1 ? 27 : 21;
    }
    function read(dt) {
      const p = item.motion?.pose, g = item.group, phase = p?.phase || item.where || '', speed = p?.speed || 0, height = p?.height || 0, parked = !!item.gate && speed < 0.3 && !height, info = host.info(item);
      const yaw = p ? p.yaw : g.rotation.y;
      if (wasHeight !== null && dt > 0) { const v = clamp((height - wasHeight) / dt * 196.85, -6000, 6000); climb += (v - climb) * (1 - Math.exp(-dt * 2.5)); if (Math.abs(climb) < 15) climb = 0; }
      wasHeight = height;
      const want = p?.engine !== undefined ? power(phase, speed, parked) * p.engine : power(phase, speed, parked); thrust += (want - thrust) * (dt ? 1 - Math.exp(-dt * 0.9) : 1);
      const airborne = height > 0.5, leaving = /Climb|Takeoff|Lifting|Departing/i.test(phase), arriving = !leaving && (climb < -200 || /Landing|Exiting|Approach|Taxiing to gate/i.test(phase));
      const x = g.position.x, z = g.position.z, others = [];
      for (const o of host.items()) { if (o === item || !o.group.visible) continue; const q = o.group.position, d = Math.hypot(q.x - x, q.z - z); if (d < 9000 && o.motion) others.push({ x: q.x, z: q.z, near: d < 400, label: d < 1500 && o.flight ? host.info(o).flight : '' }); }
      return { knots: speed * 1.94384, feet: FIELD + height * 3.28084, agl: height * 3.28084, heading: Math.atan2(Math.cos(yaw), Math.sin(yaw)) / rad, pitch: (p?.pitch || 0) / rad, bank: p?.bank || 0, climb, n1: thrust < 3 ? 0 : thrust, power: thrust > 15, parked,
        gear: p?.extension ?? 1, flaps: parked ? 'UP' : airborne && climb > 200 && height > 120 ? '1' : leaving || (!airborne && speed < 12 && !/Exiting|Landing/i.test(phase)) ? '5' : '30', brake: parked, arriving,
        range: airborne ? 9260 : speed > 25 ? 3704 : 1389, x, z, others: others.sort((a, b) => a.near - b.near).slice(0, 40), phase: parked ? 'At Gate ' + item.gate : phase,
        modes: /Takeoff/i.test(phase) ? ['N1', 'TO/GA', 'TO/GA'] : airborne ? (climb > 100 ? ['N1', 'LNAV', 'VNAV'] : ['SPD', 'LOC', 'G/S']) : ['', '', ''], flight: info.flight || '', route: info.route || '', name: item.spec.name, clock: host.clock() };
    }
    const clamp = THREE.MathUtils.clamp;

    function sit(it) {
      item = it; close(); open(it.group); checked = performance.now();
      if (deckType !== it.type || !deck) {
        if (deck) { scene.remove(deck.root); deck.dispose(); }
        deck = AUS.cockpit.build(THREE, it.spec, it.type, { lite }); deckType = it.type; scene.add(deck.root);
      }
      climb = 0; wasHeight = null; drawn = told = 0; shaded = null;
    }
    const matrix = new THREE.Matrix4(), offset = new THREE.Matrix4(), turn = new THREE.Quaternion(), local = new THREE.Quaternion(), tilt = new THREE.Quaternion(), eye = new THREE.Vector3(), sunIn = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), ahead = new THREE.Vector3();

    function update(dt) {
      const it = host.selected();
      if (!it || !it.group.parent || it.type !== deckType) { host.leave(); return; }
      if (it.group !== shown) { shown = it.group; item = it; close(); open(it.group); }
      const now = performance.now(), t = Math.min(dt, 0.1);
      if (now - checked > 1200) { checked = now; open(it.group); }   // a closer model of the same aircraft can arrive later
      const kx = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), ky = (keys.has('u') ? 1 : 0) - (keys.has('d') ? 1 : 0);
      aim.yaw = clamp(aim.yaw + kx * 1.5 * t, -2.7, 2.7); aim.pitch = clamp(aim.pitch + ky * 1.1 * t, -1.25, 1.35);
      const ease = still ? 1 : 1 - Math.exp(-t * 16);
      at.yaw += (aim.yaw - at.yaw) * ease; at.pitch += (aim.pitch - at.pitch) * ease; zoom += (zoomTo - zoom) * ease;
      const L = deck.layout, group = it.group; group.updateMatrixWorld(true);
      matrix.copy(group.matrixWorld).multiply(offset.makeTranslation(L.origin - L.eye, L.y0, 0)); deck.root.matrix.copy(matrix); deck.root.matrixWorldNeedsUpdate = true;
      eye.set(0, 0, seat * L.seat).applyMatrix4(matrix); group.getWorldQuaternion(turn);
      camera.position.copy(eye); camera.quaternion.copy(turn).multiply(local.setFromAxisAngle(Y, -Math.PI / 2 - at.yaw)).multiply(tilt.setFromAxisAngle(X, at.pitch));
      ahead.set(0, 0, -1).applyQuaternion(camera.quaternion); controls.target.copy(eye).addScaledVector(ahead, 60);
      const fov = (innerWidth / innerHeight < 0.8 ? 76 : 64) * (1 - 0.62 * zoom), near = clamp(eye.y * 0.1, 0.4, 6);
      if (Math.abs(camera.fov - fov) > 0.01 || Math.abs(camera.near - near) > near * 0.1) { camera.fov = fov; camera.near = near; camera.far = 45000; host.applyView(); }
      $('.cockpit-ahead').hidden = Math.abs(aim.yaw - AHEAD.yaw) + Math.abs(aim.pitch - AHEAD.pitch) + zoomTo < 0.5;   // only once you have looked away
      const s = read(dt);
      const settling = Math.abs(aim.yaw - at.yaw) + Math.abs(aim.pitch - at.pitch) > 0.0008 || Math.abs(zoomTo - zoom) > 0.002;
      moving = settling || kx !== 0 || ky !== 0 || s.knots > 0.4 || s.agl > 1;
      if (now - drawn > (moving ? (lite ? 160 : 90) : 1000)) { drawn = now; deck.screens.draw(s); deck.refresh(); deck.power(clamp((s.n1 - 18) / 80, 0, 1)); }
      if (now - told > 400) { told = now; tell(s); }
      // keep the shadows sharp around the ground ahead, a little beyond it as the speed builds
      const reach = clamp(150 + eye.y * 2, 150, 900), d = group.matrixWorld.elements, cx = eye.x + d[0] * reach * 0.55, cz = eye.z + d[2] * reach * 0.55;
      if (!shaded || Math.hypot(shaded[0] - cx, shaded[1] - cz) > reach * 0.25) { shaded = [cx, cz]; host.aimShadows(new THREE.Vector3(cx, 0, cz), reach); }
      if (moving) host.requestDraw();
    }
    function tell(s) {
      const info = host.info(item);
      put('[data-name]', info.title);
      put('[data-line]', [s.phase, s.knots >= 0.5 ? AUS.speed?.format(s.knots) ?? Math.round(s.knots) + ' kt' : '', s.agl > 1 ? (Math.round(s.feet / 10) * 10).toLocaleString('en-US') + ' ft' : ''   /* the same height the altimeter shows */].filter(Boolean).join(' · '));
    }
    function render() {
      if (!deck) return;
      sunIn.copy(host.sunDir).applyQuaternion(turn.clone().invert()); deck.light(host.sun, host.hemi, sunIn, seat * deck.layout.seat);
      const { near, far } = camera, auto = renderer.autoClear;
      camera.near = 0.03; camera.far = 40; camera.updateProjectionMatrix();
      renderer.autoClear = false; renderer.clearDepth(); renderer.render(scene, camera); renderer.autoClear = auto;
      camera.near = near; camera.far = far; camera.updateProjectionMatrix();
    }

    /* ---------- pointer, wheel, keys */
    let learned = false; const done = () => { if (!learned) { learned = true; $('.cockpit-how').classList.add('gone'); } };
    const gap = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    pad.addEventListener('pointerdown', (e) => { pad.focus({ preventScroll: true }); touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { pad.setPointerCapture(e.pointerId); } catch {} pad.classList.add('drag'); });
    pad.addEventListener('pointermove', (e) => {
      const p = touches.get(e.pointerId); if (!p) return;
      const two = touches.size === 2, before = two ? gap() : 0, dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (two) zoomTo = clamp(zoomTo + (gap() - before) / 260, 0, 1);
      else { const k = LOOK * (camera.fov / 62) * (e.pointerType === 'touch' ? 1.4 : 1); aim.yaw = clamp(aim.yaw - dx * k, -2.7, 2.7); aim.pitch = clamp(aim.pitch + dy * k, -1.25, 1.35); }
      done(); wake();
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, (e) => { touches.delete(e.pointerId); if (!touches.size) pad.classList.remove('drag'); });
    box.addEventListener('wheel', (e) => { e.preventDefault(); zoomTo = clamp(zoomTo - e.deltaY * (e.deltaMode === 1 ? 16 : 1) * 0.0016, 0, 1); done(); wake(); }, { passive: false });
    const KEY = { arrowleft: 'l', arrowright: 'r', arrowup: 'u', arrowdown: 'd', a: 'l', d: 'r', w: 'u', s: 'd' };
    addEventListener('keydown', (e) => {
      if (!on) return;
      e.stopImmediatePropagation();                            // the aerial view's keys rest while you are inside
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') { host.leave(); return; }
      if (e.key === '+' || e.key === '=' || e.key === '-') { zoomTo = clamp(zoomTo + (e.key === '-' ? -0.25 : 0.25), 0, 1); wake(); return; }
      const m = KEY[e.key.toLowerCase()]; if (!m) return;
      e.preventDefault(); keys.add(m); done(); wake();
    }, true);
    addEventListener('keyup', (e) => { const m = KEY[e.key.toLowerCase()]; if (m) keys.delete(m); }, true);
    addEventListener('blur', () => { keys.clear(); touches.clear(); });
    $('.cockpit-out').onclick = () => host.leave();
    const facing = () => { aim.yaw = AHEAD.yaw; aim.pitch = AHEAD.pitch; zoomTo = 0; };
    $('.cockpit-ahead').onclick = () => { facing(); wake(); pad.focus({ preventScroll: true }); };

    return {
      get on() { return on; }, get moving() { return on && (moving || touches.size > 0 || busy); }, get deck() { return deck; }, get item() { return item; }, read: () => read(0), at, box,
      aimAt(yaw, pitch, z = 0) { aim.yaw = at.yaw = yaw; aim.pitch = at.pitch = pitch; zoom = zoomTo = z; wake(); },
      enter(it) {
        back = { fov: camera.fov, near: camera.near, far: camera.far, enabled: controls.enabled };
        sit(it); shown = it.group; thrust = power(it.motion?.pose.phase || '', it.motion?.pose.speed || 0, !!it.gate && !(it.motion?.pose.speed > 0.3));
        on = true; controls.enabled = false; controls.autoRotate = false; box.hidden = false; document.body.classList.add('inside');
        facing(); at.yaw = aim.yaw; at.pitch = aim.pitch; zoom = 0; fade.classList.add('on');
        update(0); requestAnimationFrame(() => requestAnimationFrame(() => fade.classList.remove('on')));
        pad.focus({ preventScroll: true }); wake(); setTimeout(done, 7000);
      },
      leave() {
        on = false; keys.clear(); touches.clear(); close(); shown = null; box.hidden = true; document.body.classList.remove('inside');
        camera.fov = back.fov; camera.near = back.near; camera.far = back.far; controls.enabled = back.enabled; host.applyView(); host.requestDraw();
      },
      update, render,
    };
  }
  AUS.cockpit.start = start;
})();
