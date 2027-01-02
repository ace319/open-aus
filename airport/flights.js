/* The Flights panel of the public airport: one place for the flight list, the flight or gate a visitor picked and a
   small map of the gates. A card is always headed by the flight that was picked, with or without its aircraft in view.
   ui.js owns the camera, the search box and the aircraft. This file owns the words. */
(() => {
  const AUS = window.AUS;
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const BOARDING = 30 * 60000;   // no board publishes boarding times, so a card shows an estimate: half an hour before departure
  const LIST = 3 * 3600000;   // the list reaches three hours ahead, and the search as far as the board does
  const day = new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric'});
  const hour = 3600000;
  // Bridge short gaps in live tracking only in the list. A retained row
  // carries an identity, never a position or a reference to a retired model.
  AUS.movingRows = (recent, items, moving, describe, time) => {
    const rows = [], active = new Set(moving);
    for (const it of items) {
      const r = it.flight?.row;
      if (!r?.interpolated || !r.trackId) continue;
      const saved = recent.get(r.trackId);
      if (saved && (saved.ident !== it.flight.ident || it.gate || r.inferredGate ||
          (it.motion?.pose?.phase === 'Stopped on ground' && !it.taxiVisible && r.knots < .5))) recent.delete(r.trackId);
    }
    for (const it of active) {
      const f = describe(it), r = it.flight.row;
      if (!r?.interpolated || !r.trackId) { rows.push(f); continue; }
      const entry = {...f, trackId:r.trackId, key:'moving-'+r.trackId};
      rows.push(entry);
      recent.set(r.trackId,{ident:it.flight.ident, until:time+20000, flight:{...entry, plane:null, gap:true}});
    }
    const ids = new Set(rows.map(f=>f.trackId));
    for (const [id, saved] of recent) {
      if (time >= saved.until) recent.delete(id);
      else if (!ids.has(id) && !rows.some(f=>f.number===saved.flight.number && f.arrival===saved.flight.arrival)) rows.push(saved.flight);
    }
    return rows.sort((a,b)=>a.at-b.at);
  };
  AUS.boardWindow = (flights, arrival, period, now) => {
    const recent = period === 'recent';
    const rows = flights.filter(f => {
      if (f.arrival !== arrival || !Number.isFinite(f.at)) return false;
      const past = f.at < Math.floor(now/60000)*60000 || /^(Arrived|Departed)$/i.test(f.status);
      if (recent) return past && f.at >= now-hour && f.at <= now;
      return !past && (period === 'all' || f.at < now+LIST);
    });
    if (recent) return rows.sort((a,b)=>b.at-a.at);
    if (period === 'all') rows.sort((a,b)=>(a.city||a.code||'\uffff').localeCompare(b.city||b.code||'\uffff') || a.at-b.at);
    return rows;
  };
  const OFF = /^(Canceled|Cancelled|Diverted)$/i;
  AUS.walkGate = f => f && !OFF.test(f.status) && /^(?:[1-9]|[12]\d|3[0-7])$/.test(f.gate) ? f.gate : null;

  const PUSH = /^(Pushback|Retracting|Starting|Tug|Connecting tug|Awaiting pushback)/;
  const ROLL = /^(Takeoff|Rotating|Lining|Cleared|Landing|Ground roll)/;
  const parked = (it, pose) => /^At gate/i.test(pose?.phase) ||
    it.gate && !pose?.speed && !pose?.height && /^(Stopped on ground|Position held|Parked|)$/.test(pose?.phase || '');
  // A board assignment describes a stop, not the aircraft's current location.
  // Keep it on the flight for matching, even while it is hidden from the card.
  AUS.flightPlace = (f, it) => {
    if (!f || OFF.test(f.status)) return null;
    const pose = it?.motion?.pose, phase = pose?.phase || '';
    const gate = AUS.walkGate({ gate: it?.gate || f.gate || pose?.gate || it?.flight?.row?.boardGate });
    const atGate = gate ? { kind: 'gate', label: 'Gate', ref: gate, walk: gate } : null;
    if (!it) return /^Departed$/i.test(f.status) ? null : atGate;
    if (pose?.height > 0 || /^(Airborne|Climbing|Final approach|Descending)/.test(phase)) return null;
    if (PUSH.test(phase)) return gate ? { kind: 'gate', label: 'Departing gate', ref: gate } : null;
    if (parked(it, pose)) return atGate;
    if (!pose) return null;
    const location = it.flight?.location || '';
    if (ROLL.test(phase)) {
      const ref = pose.runway || phase.match(/· (\d{2}[LR])$/)?.[1] ||
        location.match(/^Runway (\d{2}[LR])\b/)?.[1] || AUS.tracking?.pavement(pose)?.runway;
      return ref ? { kind: 'runway', label: 'Runway', ref } : null;
    }
    const taxiway = pose.taxiway || phase.match(/^Taxiing · ([A-Z]\d*)$/)?.[1] ||
      location.match(/^Taxiway ([A-Z]\d*)\b/)?.[1];
    const pavement = !taxiway && AUS.tracking?.pavement(pose);
    if (pavement?.runway) return { kind: 'runway', label: 'Runway', ref: pavement.runway };
    if (gate && f.arrival && /^(Taxi|Exiting)/.test(phase))
      return { ...atGate, label: 'Arriving at gate' };
    const ref = taxiway || pavement?.taxiway;
    return ref ? { kind: 'taxiway', label: 'Taxiway', ref } : null;
  };

  /* Which flights answer a search: "Southwest 208", "WN208", "SWA 208", "208", "Denver", "Delta to Atlanta", "gate 14". */
  AUS.findFlights = (flights, query) => {
    const text = plain(query).trim(), gate = /^gate\s*0*(\d+)$/.exec(text)?.[1];
    if (!text) return [];
    if (gate) return flights.filter(f => f.gate === gate);
    const { way, words } = AUS.searchWords(text), id = /^([a-z]{2,3}|[a-z]\d|\d[a-z])\s*0*(\d{1,4}[a-z]?)$/.exec(text);
    const exact = id ? flights.filter(f => [f.number, f.ident].some(n => n.toLowerCase() === id[1] + id[2])) : [];
    if (exact.length || !words.length) return exact;
    const found = flights.filter(f => {
      if (way && f.arrival !== (way === 'from') && !words.includes('austin')) return false;
      const digits = f.name.match(/\d+\w?$/)?.[0] || '', hay = plain(`${f.name} ${f.airline} ${f.number} ${f.ident} ${f.city} ${f.code} ${f.arrival ? 'arrival' : 'departure'}`).split(/[^a-z0-9]+/);
      return words.every(w => /^\d+[a-z]?$/.test(w) ? digits.startsWith(w) : hay.some(h => h.startsWith(w)));
    });
    const whole = f => words.some(w => /^\d/.test(w) && f.name.endsWith(' ' + w)) ? 0 : 1;
    return found.sort((a, b) => whole(a) - whole(b) || a.at - b.at);
  };

  /* The browser's Back button closes what is open on top before it leaves the airport. Each layer a visitor opens adds one
     step to the history. A layer closed on the page leaves its step behind, and Back then passes over it. */
  AUS.layers = open => {
    let depth = history.state?.ausLayer || 0, quiet = false;
    addEventListener('popstate', e => {
      const to = e.state?.ausLayer || 0, before = depth;
      depth = to;
      if (to >= before) return;
      let list = open(), closed = false;
      while (list.length > to) {
        const count = list.length;
        list.pop()(); closed = true; list = open();
        if (list.length >= count) break;   // one that will not close must not hold the button
      }
      if (!closed) history.back();
    });
    return {
      opened() { if (!quiet) while (depth < open().length) history.pushState({ ...history.state, ausLayer: ++depth }, ''); },
      // Someone sent straight to a flight or a view has no step to undo: Back returns them to where they came from.
      async direct(go) { quiet = true; try { return await go(); } finally { quiet = false; } },
    };
  };

  /* All the gates on one line, west to east like the building, with the two sides of the concourse above and below. */
  function gateStrip(esc, pick, more) {
    const el = document.createElement('div'), rows = AUS.terminalRows;
    el.className = 'gate-strip';
    el.innerHTML = `<button class="line" aria-label="Choose a gate"><i class="hall"></i><u>37</u><u>1</u>${rows.flatMap((pair, i) => pair.map((ref, side) =>
      `<span data-ref="${ref}" class="${side ? 'up' : 'down'}" style="left:${((i + 0.5) / rows.length * 100).toFixed(2)}%"></span>`)).join('')}<b hidden></b></button>
      <button class="whole" aria-label="Open the large gate map" title="Open the large gate map"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6"/></svg></button>`;
    const line = el.querySelector('.line'), label = el.querySelector('b'), dots = new Map([...line.querySelectorAll('[data-ref]')].map(d => [d.dataset.ref, d]));
    let picked = null;
    const near = e => {
      const r = line.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 100, up = e.clientY < r.top + r.height / 2;
      return [...dots.values()].map(d => [Math.abs(parseFloat(d.style.left) - x) + (d.classList.contains('up') === up ? 0 : 2.2), d.dataset.ref]).sort((a, b) => a[0] - b[0])[0][1];
    };
    function show(ref) {
      label.hidden = !ref;
      if (!ref) return;
      label.textContent = ref;
      label.style.left = Math.max(4, Math.min(96, parseFloat(dots.get(ref).style.left))) + '%';
    }
    const fine = e => e.pointerType === 'mouse';
    line.onpointermove = e => { if (fine(e)) { const ref = near(e); show(ref); line.title = 'Gate ' + ref; } };
    line.onpointerleave = () => show(picked);
    // The dots are too close together for a fingertip, so a tap opens the large map. So does the keyboard.
    line.onclick = e => fine(e) && e.detail ? pick(near(e)) : more();
    el.querySelector('.whole').onclick = more;
    return { el, update(here, ref) {
      for (const [n, d] of dots) { d.classList.toggle('here', here(n)); d.classList.toggle('on', n === ref); }
      picked = ref && dots.has(ref) ? ref : null;
      line.setAttribute('aria-label', picked ? `Gate ${picked}. Choose another gate` : 'Choose a gate');
      if (!line.matches(':hover')) show(picked);
    } };
  }

  /* host: what ui.js lends. See the call in ui.js. */
  AUS.flightsPanel = host => {
    const { root, esc, svg, items, planeName } = host, same = AUS.live.flightKey;
    const $ = s => root.querySelector(s), list = $('.ui-feed .now'), shell = $('.ui-shell'), periods = $('.board-period'), foot = $('.ui-feed .foot');
    let flights = [], asOf = null, taken = 0, state = 'loading', way = 'arrival', picked = null, left = null, planeless = false, period = 'next', lastRow = null, movers = [], seen = null;
    const now = () => asOf === null ? Date.now() : asOf + performance.now() - taken;
    let map;
    function openMap() {
      host.wholeMap();
      map = document.querySelector('.gate-dialog[open]');
      if (!map) return;
      const info = map.querySelector('.gate-info'), chart = map.querySelector('.gate-chart');
      function describe(ref) {
        if (!ref) { info.textContent = 'Select a gate to see its flights'; return; }
        const plane = host.atGate(ref);
        const current = plane?.flight && flightOf(plane);
        const f = current || flights.find(f => f.gate === ref && f.at > now() && !over(f));
        const route = f?.city ? (f.arrival ? 'from ' : 'to ') + f.city : '';
        const detail = f ? [current ? 'At gate' : 'Next', f.name || f.ident, route, time(f)].filter(Boolean).join(' · ')
          : ref === '13' ? 'Bus boarding' : updating() ? 'Updating flight information…' : '';
        info.textContent = 'Gate ' + ref + '   ' + detail;
      }
      chart.onpointerover = chart.onfocusin = e => describe(e.target.dataset.ref);
      chart.onpointerleave = chart.onfocusout = () => describe();
      const dialog = map, back = document.createElement('button');
      back.className = 'gate-back';
      back.textContent = dialog.querySelector('canvas') ? '← Flights' : '← Nearby';
      back.onclick = () => dialog.close();
      dialog.querySelector('header button').before(back);
      dialog.addEventListener('close', () => {
        back.remove();
        map = null;
        if (dialog.returnValue === 'dismiss') host.closeBoard();
      }, {once:true});
      describe();
      refreshMap();
    }
    function refreshMap() {
      if (!map?.open) return;
      for (const button of map.querySelectorAll('[data-ref]')) {
        const ref = button.dataset.ref, occupied = !!host.atGate(ref);
        button.classList.toggle('occupied', occupied);
        const label = 'Gate ' + ref + (occupied ? ', aircraft shown' : '');
        if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
      }
    }
    const strip = gateStrip(esc, ref => host.pickGate(ref), openMap);
    shell.append(strip.el);

    let updated;
    const updating = way => way ? updated?.[way+'s'] === null : updating('arrival') || updating('departure');
    AUS.live.watchFlights(data => { flights = data.flights; updated = data.updated; asOf = data.asOf; taken = performance.now(); state = 'ready'; host.render(); },
      () => { if (!flights.length) state = 'failed'; host.render(); });

    /* Which aircraft is this flight? Several flights can share one through the day, so the number has to agree too. */
    const flown = it => it.flight?.row ? [it.flight.ident, it.flight.row.market, planeName(it.flight), it.gate && it.flight.row.outbound].filter(Boolean).map(same) : [];
    const names = f => [same(f.ident), same(f.number)];
    const agrees = (it, f) => flown(it).some(n => names(f).includes(n)) && (!f.trackId || !it.flight.row.trackId || f.trackId === it.flight.row.trackId);
    function planeFor(f) {
      if (OFF.test(f.status) || f.plane) return f.plane && items.includes(f.plane) ? f.plane : null;
      return items.find(it => agrees(it, f) && (!f.gate || !it.gate || f.gate === it.gate) && (it.gate || !it.flight.direction || (it.flight.direction === 'arrival') === f.arrival)) || null;
    }
    /* The flight an aircraft is flying now, or leaves on next if it is parked. Some are on no board: cargo, private, passing by. */
    function flightOf(it) {
      const own = flights.filter(f => planeFor(f) === it), next = own.find(f => !f.arrival && it.gate);
      if (next) return next;
      const row=it.flight.row;
      if(it.gate && row?.inferredGate && !row.simulatedBoard && row.outbound && row.outboundTo){
        return {...AUS.live.flightName(row.outbound),key:'turn-'+it.id+'-'+row.outbound,plane:it,
          arrival:false,code:row.outboundTo,city:AUS.routeData?.cities[row.outboundTo]||row.outboundTo,
          gate:it.gate,at:null,status:''};
      }
      if (own.length) return own.sort((a, b) => Math.abs(a.at - now()) - Math.abs(b.at - now()))[0];   // one number can come in and go out again
      const f = it.flight, board = f.row?.boardAdvisory, r = board?.from && board.to ? board : f.route, out = f.direction === 'departure', code = r && !r.uncertain && !r.overflight ? (r.to === 'AUS' ? r.from : r.from === 'AUS' ? r.to : '') : '';
      return { ...AUS.live.flightName(planeName(f)), key: 'plane-' + it.id, plane: it, ident: f.ident, arrival: code ? r.to === 'AUS' : out ? false : f.direction === 'arrival' ? true : null, code, city: AUS.routeData?.cities[code] || code, over: r?.overflight ? r.cities : '', gate: it.gate || board?.gate || '', at: null, status: '' };
    }
    /* One word or two for what a flight is doing. The aircraft knows better than the board. */
    function doing(f, it) {
      if (!it) return { text: { Estimated: 'Expected' }[f.status] || f.status || 'Expected' };
      const { phase = '', height, speed } = it.motion.pose;
      if (PUSH.test(phase)) return { text: 'Pushing back', moving: true };
      if (phase === 'Ground roll') return { text: f.arrival == null ? phase : f.arrival ? 'Landing' : 'Taking off', moving: true };
      if (/^Lining/.test(phase)) return { text: 'Lining up', moving: true };
      if (/^(Takeoff|Rotating|Cleared)/.test(phase)) return { text: 'Taking off', moving: true };
      if (/^Landing/.test(phase)) return { text: 'Landing', moving: true };
      if (height > 0) return /^Final/.test(phase) ? { text: 'Landing soon', moving: true } : { text: f.arrival === false ? 'Departed' : 'In the air', moving: f.arrival !== false };
      if (parked(it, it.motion.pose)) return { text: f.arrival ? 'Arrived' : 'At the gate' };
      return { text: speed > 0.25 || host.taxiLabel(it) ? 'Taxiing' : 'On the ground', moving: true };
    }
    const time = f => f.at ? clock.format(f.at) : '';
    const dated = at => !at ? '' : (day.format(at)===day.format(now())?'':day.format(at)+' · ')+clock.format(at);
    function timing(f) {
      const scheduled = f.scheduledAt || f.at;
      const changedTime = !!f.at && scheduled !== f.at && !OFF.test(f.status);
      const completed = /^(Arrived|Departed)$/.test(f.status);
      return { scheduled, changedTime, completed, revised: changedTime && !completed };
    }
    function boardRow(f,it) {
      const motion = it && doing(f,it).text;
      const { scheduled, changedTime, completed, revised } = timing(f);
      const status = revised ? 'New '+clock.format(f.at) : f.status || 'Scheduled';
      let second = motion && motion!==status ? motion : '';
      if (completed) second = changedTime ? dated(f.at) : '';
      else if (revised && day.format(scheduled)!==day.format(f.at)) second = day.format(f.at);
      else if (revised && !second) second = f.at>scheduled ? 'Delayed' : 'Early';
      const label = f.name.replace(/\s+\d+[A-Z]?$/,'');
      const city = f.city || f.code || '';
      const date = day.format(scheduled);
      const tone = OFF.test(f.status) ? 'off' : revised||status==='Delayed' ? 'revised' : '';
      const gate = AUS.walkGate(f);
      return `<b class="board-name">${esc(f.name)}</b>
        <span class="airline" data-airline="${esc(f.number.slice(0,2))}">${esc(label)}</span>
        <span class="city" title="${esc(city)}">${esc(city)}</span>
        <span class="number">${esc(f.number)}</span>
        <time>${clock.format(scheduled)}${date!==day.format(now())?'<small>'+date+'</small>':''}</time>
        <span class="status ${tone}">${esc(status)}${second?'<small>'+esc(second)+'</small>':''}</span>
        <span class="stand">${gate?'<span class="gate-word">Gate </span>'+esc(gate):''}</span>`;
    }
    function rowHTML(f) {
      if (f.gap) return `<span><b>${esc(f.name)}</b><i>${esc(f.city || '')}</i></span><span><time>${esc(dated(f.at))}</time></span>`;
      const it = planeFor(f), d = doing(f, it), place = AUS.flightPlace(f, it);
      const status = way!=='moving' && timing(f).revised ? 'New time' : d.text;
      return `<span><b>${esc(f.name)}</b><i>${esc(f.city || '')}</i></span><span><time>${esc(dated(f.at))}</time><i>${place ? `${place.label} ${esc(place.ref)} · ` : ''}<em class="${d.moving ? 'moving' : ''}">${esc(status)}</em></i></span>`;
    }
    function row(f) {
      const el = document.createElement('button');
      el.dataset.key = f.key; el.dataset.ident = f.ident;
      return fillRow(el, f);
    }
    function fillRow(el, f) {
      el.dataset.ident = f.ident;
      const it = planeFor(f), html = way==='moving' ? rowHTML(f) : boardRow(f,it);
      if (el.html !== html) {
        el.className = way==='moving' ? 'row flight' : 'row board-flight';
        el.innerHTML = el.html = html;
      }
      if (it) el.dataset.plane = it.id; else delete el.dataset.plane;
      return el;
    }
    const over = f => /^(Arrived|Departed)$/.test(doing(f, planeFor(f)).text) && f.at < now() || OFF.test(f.status) && f.at < now();

    /* The window applies only to browsing. Search always sees the full board. */
    const recent = new Map();
    let held = false;
    list.addEventListener('pointerleave', () => { if (held) { held = false; render(); } });
    function render() {
      refreshMap();
      const moving = items.filter(it => {
        const pose=it.motion?.pose;
        if (!pose || !it.flight || it.gate) return false;
        return pose.height>0 || doing({arrival:null},it).text!=='On the ground';
      });
      const count=$('[data-moving-count]');
      movers = AUS.movingRows(recent, items, moving, flightOf, performance.now());
      if (count.textContent!==String(movers.length)) count.textContent=String(movers.length);
      const show = way==='moving' ? movers : AUS.boardWindow(flights,way==='arrival',period,now());
      periods.hidden = $('.board-head').hidden = way==='moving';
      foot.hidden = !show.length;
      const rows = [...list.querySelectorAll('[data-key]')], keys = show.map(f => f.key).join();
      if (way!=='moving' && rows.length && !updating(way) && rows.map(r => r.dataset.key).join() !== keys && list.matches(':hover') && !changed) {
        // Never move a row out from under the pointer: update the words, and put the order right once it has left.
        held = true;
        for (const el of rows) { const f = [...movers, ...flights].find(f => f.key === el.dataset.key); if (f) fillRow(el, f); }
      } else {
        const old = new Map(rows.map(r => [r.dataset.key, r])), focus = list.contains(document.activeElement) && document.activeElement.dataset.key;
        const next = show.map(f => old.has(f.key) ? fillRow(old.get(f.key), f) : row(f));
        if (rows.length !== next.length || next.some((el, i) => el !== rows[i])) {
          if (next.length) list.replaceChildren(...next);
          else list.innerHTML = `<p class="none">${state === 'loading' ? 'Loading flights…' : state === 'failed' ? 'The flight board is unavailable. Pick an aircraft in the airport instead.' : none()}</p>`;
          if (focus) (old.get(focus)?.isConnected ? old.get(focus) : next[0])?.focus({ preventScroll: true });
        } else if (!next.length && state !== 'loading') list.innerHTML = `<p class="none">${state === 'failed' ? 'The flight board is unavailable. Pick an aircraft in the airport instead.' : none()}</p>`;
      }
      changed = false;
      refresh();
      gates(host.inside() || (host.cardOpen() ? card.gate || card.walk || null : null));
    }
    const none = () => way === 'moving' ? 'Nothing is moving right now.' :
      updating(way) ? 'Updating flight information…' :
      period==='recent' ? `No ${way}s listed in the last hour.` :
      period==='all' ? `No upcoming ${way}s listed.` : `No ${way}s in the next three hours. Try All upcoming.`;
    const gates = ref => strip.update(ref => !!host.atGate(ref), ref);
    let changed = false;
    const filters = $('.flight-filters');
    filters.onclick = e => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      way = b.dataset.filter; changed = true;
      $('[data-route-heading]').textContent = way==='arrival'?'Arriving from':'Departing to';
      for (const option of filters.children) option.setAttribute('aria-pressed', String(option===b));
      $('.scroll').scrollTop = 0; render();
    };
    periods.onclick = e => {
      const b = e.target.closest('[data-period]');
      if (!b) return;
      period=b.dataset.period; changed=true;
      for(const option of periods.children) option.setAttribute('aria-pressed',String(option===b));
      $('.scroll').scrollTop=0;
      render();
    };
    shell.addEventListener('click', e => {
      const el = e.target.closest('[data-key]'), f = el && [...flights, ...movers, ...card.extra].find(f => f.key === el.dataset.key);
      if (!f) return;
      if (list.contains(el)) lastRow = f.key;
      open(f);
    });
    const current = f => movers.find(row => row.key === f.key) || flights.find(row => row.key === f.key) || f;
    function open(f) {
      f = current(f);
      const it = planeFor(f);
      if (it) host.select(it, f); else host.openFlight(f);
    }

    /* ---------- the card ---------- */
    const card = { gate: null, extra: [] };
    const walk = ref => host.canWalk ? `<button class="primary" data-act="walk"${ref ? '' : ' hidden'}>${svg('pin')}<span>Walk to Gate ${esc(ref || '')}</span></button>` : '';
    const fact = (k, name, value) => `<div><dt>${name}</dt><dd data-fact="${k}">${esc(value)}</dd></div>`;
    const leg = f => f.over || (f.arrival == null ? 'Route unknown' : f.city ? (f.arrival ? `${f.city} to Austin` : `Austin to ${f.city}`) : f.arrival ? 'To Austin, origin not listed' : 'From Austin, destination not listed');
    const boards = f => '~' + time({ ...f, at: f.at - BOARDING }), boardWord = f => f.at < now() ? 'Boarded' : f.at - BOARDING < now() ? 'Boarding' : 'Boards';
    function whenWord(f) {
      const { completed, revised } = timing(f);
      if (completed) return f.status;
      if (OFF.test(f.status)) return 'Scheduled';
      if (revised) return f.arrival ? 'New arrival' : 'New departure';
      return f.arrival ? 'Arrives' : 'Departs';
    }
    function cardTiming(f) {
      const { scheduled, changedTime, completed } = timing(f);
      if (!changedTime) return OFF.test(f.status) || completed ? '' : f.status || '';
      const minutes = Math.round(Math.abs(f.at - scheduled) / 60000);
      const change = minutes ? minutes + ' min ' + (f.at > scheduled ? 'late' : 'early') : '';
      return [change, 'Scheduled ' + dated(scheduled)].filter(Boolean).join(' · ');
    }
    const head = (color, words) => `<div class="grab"></div><div class="body"><div class="top"><button class="x" aria-label="Close">${svg('close')}</button>${color ? `<span class="dot" style="background:${color}"></span>` : ''}<em>${esc(words)}</em></div>`;
    function facts(it, f) {
      const place = AUS.flightPlace(f, it);
      card.walk = place?.walk;
      const boarding = !f.arrival && f.at && !OFF.test(f.status) && f.status !== 'Departed' && (!it || parked(it, it.motion?.pose));
      return `${place ? fact(place.kind, place.label, place.ref) : ''}${boarding ? `<div class="boards" title="An estimate: about 30 minutes before departure. Check your boarding pass."><dt>${boardWord(f)}</dt><dd data-fact="boards">${boards(f)}</dd></div>` : ''}${f.at ? fact('at', whenWord(f), time(f)) : ''}`;
    }
    /* it: the aircraft, when there is one to show. seats: the seating panel ui.js builds for it. */
    function flightCard(it, f, { seats = '', cockpit = false, stats = '' } = {}) {
      card.gate = null; card.extra = []; card.facts = facts(it, f);
      return head(f.color, [f.airline, f.number].filter(Boolean).join(' · ')) + `<h2 tabindex="-1">${esc(f.name)}</h2><p class="leg">${esc(leg(f))}</p>
        <div class="where">${svg('pin')}<span>${esc(whereText(it, f))}</span></div>
        <dl class="facts"${card.facts ? '' : ' hidden'}>${card.facts}</dl>
        <div class="flight-timing">${esc(cardTiming(f))}</div>
        ${it ? '<p class="readings" data-telemetry hidden></p>' : ''}
        <div class="next">${walk(card.walk)}</div>${seats}
        ${stats ? `<details class="aircraft-details"><summary data-more>More details</summary>${stats}</details>` : ''}
        ${it ? `<div class="acts">${stats && seats ? `<button data-act="seats" aria-pressed="false">${svg('seat')}<span>Show seating</span></button>` : ''}${cockpit ? `<button data-act="cockpit">${svg('eye')}<span>Cockpit view</span></button>` : ''}</div>` : ''}</div>`;
    }
    function whereText(it, f) {
      if (OFF.test(f.status)) return f.status;
      if (it) {
        // Without a position report the plane is placed from the board, and the card says so.
        const r = it.flight.row || {}, guess = r.boardPath || r.inferredGate && !r.lastSeen && !r.simulatedBoard;
        return (it.gate && parked(it, it.motion?.pose) && card.walk ? `${f.arrival ? 'Parked at' : 'Waiting at'} Gate ${it.gate}` : it.where) + (guess && !/estimated/i.test(it.where) ? ' · Estimated' : '');
      }
      return '';
    }
    function gateCard(ref) {
      const it = host.atGate(ref), here = it && flightOf(it), coming = flights.filter(f => f.gate === ref && f.at > now() - 900000 && f.key !== here?.key && !over(f)).slice(0, 5);
      card.gate = ref; card.extra = here ? [here] : [];
      const lines = l => l.map(f => `<button class="row flight" data-key="${esc(f.key)}">${rowHTML(f)}</button>`).join('');
      return head('', 'Barbara Jordan Terminal') + `<h2 tabindex="-1">Gate ${esc(ref)}</h2>
        ${ref === '13' ? '<div class="where">Bus boarding</div>' : ''}
        <div class="next">${walk(ref)}</div>
        <div class="gate-flights">${here ? `<h3>Here now</h3>${lines([here])}` : ''}
          ${coming.length ? `<h3>Next at this gate</h3>${lines(coming.slice(0,1))}` : here ? '' : updating() ? '<p class="none">Updating flight information…</p>' : ''}
          ${coming.length > 1 ? `<details><summary>More flights at Gate ${esc(ref)}</summary>${lines(coming.slice(1))}</details>` : ''}
        </div></div>`;
    }
    /* Times, gates and status move on while a card is open. Its buttons and the visitor's place in it stay put. */
    function refresh() {
      if (!host.cardOpen()) return;
      const el = $('.ui-card');
      if (card.gate) {
        const box = el.querySelector('.gate-flights'), fresh = document.createElement('div');
        if (!box || box.matches(':hover') || box.contains(document.activeElement)) return;
        fresh.innerHTML = gateCard(card.gate);
        const next = fresh.querySelector('.gate-flights');
        if (box.querySelector('details[open]') && next.querySelector('details')) next.querySelector('details').open = true;
        if (next.innerHTML !== box.innerHTML) box.replaceWith(next);
        return;
      }
      if (!picked) return;
      const previous = picked;
      picked = picked.plane && items.includes(picked.plane) ? flightOf(picked.plane) : current(picked);
      // If a gate change breaks the aircraft match, stop following the old
      // stand. The selected flight may now have a different aircraft or none.
      if (!planeless && (previous.gate !== picked.gate || OFF.test(picked.status)) &&
          planeFor(picked) !== host.selected()) return open(picked);
      if (planeless && planeFor(picked)) return open(picked);   // its plane has come into view
      const put = (sel, text) => { const n = el.querySelector(sel); if (n && n.textContent !== text) n.textContent = text; };
      if (previous.name !== picked.name) {
        put('h2', picked.name);
        put('.top em', [picked.airline,picked.number].filter(Boolean).join(' · '));
        const dot = el.querySelector('.top .dot');
        if (dot) dot.style.background = picked.color;
      }
      put('.leg', leg(picked));
      put('.flight-timing', cardTiming(picked));
      const it = planeless ? null : host.selected();
      const html = facts(it, picked);
      if (html !== card.facts) {
        const dl = el.querySelector('.facts');
        dl.innerHTML = card.facts = html;
        dl.hidden = !html;
      }
      const button = el.querySelector('[data-act="walk"]');
      if (button) {
        const ref = card.walk;
        button.hidden = !ref;
        if (ref && !button.hasAttribute('aria-busy')) put('[data-act="walk"] span', 'Walk to Gate ' + ref);
      }
      put('.where span', whereText(it, picked));
    }
    return {
      updating, gates, current, soon: want => flights.filter(f => f.arrival === (want === 'arrival') && f.at < now() + LIST && !over(f)),
      render, flightCard, gateCard, planeFor, open, whereText: it => whereText(it, picked),
      find(q) { const all = AUS.findFlights(flights, q); return [...all.filter(f => !over(f)), ...all.filter(over)]; }, row: f => ({ html: rowHTML(f), key: f.key }), rowFor: it => rowHTML(flightOf(it)),
      async byNumber(number) {   // the homepage can ask before the board has arrived
        for (let i = 0; i < 40 && state === 'loading'; i++) await new Promise(done => setTimeout(done, 100));
        const key = same(number), is = f => names(f).includes(key);
        return flights.find(f => is(f) && planeFor(f)) || flights.find(f => is(f) && !over(f)) || flights.find(is);
      },
      choose(it, f) { planeless = false; card.gate = null; const same = [picked, left].find(f => f && planeFor(f) === it); picked = current(f || same || flightOf(it)); left = null; return picked; },
      take(f) { picked = f; planeless = true; },   // a card without its plane
      get picked() { return picked; }, get gate() { return card.gate || (picked ? card.walk : seen); }, get lastRow() { return lastRow; },
      closed() { seen = card.gate || card.walk || null; card.walk = null; const was = left = picked; setTimeout(() => { if (left === was) left = null; }, 1500); picked = null;   // a plane that parks is swapped for its parked self, and keeps its flight
         planeless = false; card.gate = null; },
    };
  };
})();
