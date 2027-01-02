/* The one box of the public airport: its first line is the search, and below it is the flight list, the card or the matches.
   It sits along the bottom of the view and opens upward. It stays in the same place inside the terminal, where it lists what is near the visitor instead.
   flights.js writes the flight list and the cards, ui.js owns the search over the aerial view, inside/walk.js does the walking. */
(() => {
  const AUS = window.AUS;
  const KINDS = { food: 'Food', coffee: 'Coffee', bar: 'Bar', gifts: 'Gifts', books: 'Books', news: 'News and snacks', clothes: 'Clothes', tech: 'Electronics', spa: 'Spa', toys: 'Toys' };
  /* The arrivals level: [name, what it is, where walk.js takes the visitor, what people call it]. */
  const ARRIVALS = [['Baggage claim', 'Lower level', 'baggage', 'baggage bags claim carousel luggage'], ['Passenger pickup', 'Lower level, outside', 'pickup', 'passenger pickup curb outside rideshare'], ['International arrivals', 'Passport control and Carousel 8', 'international', 'international arrivals passport customs']];
  const PACE = 75, CLOSE = 40;   // meters walked in a minute, and how near counts as steps away
  const words = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9']+/).filter(Boolean);

  /* What a search inside finds. spots: [{ name, kind, gate, away }], refs: the gates there are. Nearest first. */
  AUS.findInside = (query, spots, refs) => {
    const text = words(query), gate = /^(?:gate\s*)?0*(\d{1,2})$/.exec(text.join(' '))?.[1];
    if (!text.length) return { gate: null, spots: [], arrivals: [] };
    const found = spots.filter(p => {
      const hay = words(`${p.name} ${KINDS[p.kind] || ''} ${/^(food|coffee|bar)$/.test(p.kind) ? 'eat drink restaurant' : 'shop store'}`);
      return text.every(w => hay.some(h => h.startsWith(w)));
    }).sort((a, b) => a.away - b.away);
    return { gate: refs.includes(gate) ? gate : null, spots: found, arrivals: text[0].length > 2 ? ARRIVALS.filter(a => text.every(w => words(a[3]).some(h => h.startsWith(w)))) : [] };
  };

  /* host: { root, input, results, feed, places, goPlace, esc, svg, walk, opened, relayout } */
  AUS.finder = host => {
    const { root, input, feed, places, esc, svg } = host, $ = s => root.querySelector(s);
    const box = $('.ui-feed'), shell = $('.ui-shell'), search = $('.ui-search'), field = $('.ui-field'), toggle = $('.ui-feed-btn'), pane = $('.ui-feed-panel');
    const phone = () => innerWidth <= 640;   // the box is a sheet there
    const inner = $('.in-panel'), list = inner.querySelector('.in-list'), level = inner.querySelector('.in-level'), note = inner.querySelector('.in-note');
    let inside = false, open = false, tab = 'near', rows = [], active = -1, drawn = '';
    document.body.classList.add('one-box');
    toggle.insertAdjacentHTML('beforebegin', `<div class="box-views" role="group" aria-label="View"><button data-to="air" title="See the airport from above">Airport</button><button data-to="in" title="Walk through the terminal" aria-label="Inside the terminal">Inside<span> terminal</span></button><button data-to="field" title="See both runways from above">Runways</button></div>
      <button class="box-photo" aria-label="Share a photo" title="Share a photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3.2l1.6-2.500h6.400L16.800 8H20a1 1 0 0 1 1 1v9.500a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.300" r="3.500"/></svg></button>
      <button class="box-dots" aria-label="More options" aria-expanded="false" aria-controls="box-menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.1m6.9 0h.1m6.9 0h.1" stroke-width="3.6"/></svg></button>`);
    shell.insertAdjacentHTML('beforebegin', `<div class="box-menu frost" id="box-menu" role="group" aria-label="More options" hidden>
      <div class="zoom air"><span>Zoom</span><button data-do="out" aria-label="Zoom out">${svg('minus')}</button><button data-do="in" aria-label="Zoom in">${svg('plus')}</button></div>
      <button data-do="labels" class="air" aria-pressed="false">Place labels<i></i></button>
      <button data-do="help">How to get around</button></div>`);
    const menu = $('.box-menu'), dots = $('.box-dots');
    const setMenu = on => { menu.hidden = !on; dots.setAttribute('aria-expanded', String(on)); if (on) { host.opened(); menu.querySelector('[data-do="labels"]').setAttribute('aria-pressed', String(host.labels())); } };
    dots.onclick = () => setMenu(menu.hidden);
    const DO = {
      in: () => host.zoom(-0.75), out: () => host.zoom(0.75),
      help: () => (inside ? document.querySelector('.walk-help') : $('[data-tool="help"]')).click(),
      labels: () => { host.labels(!host.labels()); menu.querySelector('[data-do="labels"]').setAttribute('aria-pressed', String(host.labels())); },
    };
    menu.onclick = e => { const what = e.target.closest('[data-do]')?.dataset.do; if (!what) return; if (!/^(in|out|labels)$/.test(what)) setMenu(false); DO[what](); };
    document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !dots.contains(e.target)) setMenu(false); }, true);
    addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { e.stopImmediatePropagation(); setMenu(false); dots.focus(); } }, true);
    $('.box-photo').onclick = () => (inside ? document.querySelector('.walk .photo-camera') : $('.ui-tools .photo-camera'))?.click();
    const views = search.querySelector('.box-views');
    let runways = false;
    // Leaving restores the previous camera and card. Apply an explicit
    // destination afterwards, while ordinary Back keeps the restored view.
    const outside = action => {
      if (inside) document.querySelector('.walk-out').click();
      action();
    };
    views.onclick = e => {
      const to = e.target.closest('[data-to]')?.dataset.to;
      if (to === 'in') { if (!inside) $('.ui-inside').click(); }
      else if (to === 'field') outside(host.runways);
      else if (to === 'air') outside(() => host.home(true));
    };

    /* ---------- open and closed ---------- */
    const isOpen = () => inside ? open : feed.open;
    function sync() {
      const on = isOpen();
      box.classList.toggle('inside', inside);
      for (const v of views.children) v.setAttribute('aria-pressed', String(v.dataset.to === (inside ? 'in' : runways ? 'field' : 'air')));
      box.classList.toggle('in-open', inside && open);
      box.classList.toggle('typing', !!input.value.trim());
      toggle.setAttribute('aria-expanded', String(on));
      toggle.setAttribute('aria-controls', inside ? 'in-panel' : 'ui-feed-panel');
      const what = inside ? 'what is near you' : 'flights';
      toggle.setAttribute('aria-label', (on ? 'Close ' : 'Show ') + what); toggle.title = (on ? 'Close ' : 'Show ') + what;
      toggle.innerHTML = svg('close');
      input.placeholder = phone() && !on ? 'Search' : inside ? 'Gate, shop or flight' : on ? 'Flight, gate or place' : 'Find a flight';
      input.setAttribute('aria-label', inside ? 'Find a gate, a shop or a flight' : 'Find a flight, a gate or a place');
    }
    function clear() { input.value = ''; search.classList.remove('has-text'); }
    function setOpen(on, save) {
      if (!on) { clear(); if (document.activeElement === input) input.blur(); }
      if (inside) { open = on; sync(); draw(true); } else { feed.setOpen(on, save); sync(); }
      if (on) host.opened();
    }
    toggle.onclick = () => { setOpen(!isOpen(), !inside); if (!isOpen()) toggle.focus({ preventScroll: true }); };
    input.addEventListener('focus', () => { if (!isOpen()) setOpen(true); });
    // The first tap on a phone shows the list. The keyboard waits for the second, or it would cover it.
    let first = false;
    field.addEventListener('pointerdown', e => { first = e.pointerType === 'touch' && !isOpen(); });
    field.addEventListener('mousedown', e => { if (first) e.preventDefault(); });
    field.addEventListener('click', () => { first = false; if (!isOpen()) setOpen(true); });   // even when the field still has the keyboard
    input.addEventListener('input', () => { active = 0; sync(); if (inside) { list.scrollTop = 0; draw(true); } });
    $('.ui-clear').addEventListener('click', () => { sync(); if (inside) draw(true); });
    // A press on the airport puts the sheet of a phone away.
    document.addEventListener('pointerdown', e => { if (phone() && isOpen() && !box.contains(e.target) && !e.target.closest('dialog, .ui-tour')) setOpen(false); }, true);
    // So does a flick down on its top, and a flick up opens it.
    let from = null, moved = false;
    search.addEventListener('pointerdown', e => { from = e.pointerType === 'touch' ? e.clientY : null; moved = false; });
    search.addEventListener('pointermove', e => {
      if (from === null || !phone() || Math.abs(e.clientY - from) < 26 || box.classList.contains('typing')) return;
      const up = e.clientY < from; from = null; first = false; moved = true;
      if (up !== isOpen()) setOpen(up);
    });
    search.addEventListener('click', e => { if (moved) { moved = false; e.preventDefault(); e.stopPropagation(); } }, true);

    /* ---------- the places around the airport ---------- */
    const tabs = pane.querySelector('.flight-filters'), placeTab = tabs.querySelector('[data-places]'), placeList = pane.querySelector('.place-list');
    placeList.innerHTML = places.map((p, i) => `<button class="ui-row" data-i="${i}"><span class="ic">${svg('pin')}</span><span class="txt"><b>${esc(p.name)}</b><span>${esc(p.sub)}</span></span></button>`).join('');
    tabs.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      box.classList.toggle('places', b === placeTab);
      for (const o of tabs.children) o.setAttribute('aria-pressed', String(o === b));
      placeList.scrollTop = 0;
    });
    placeList.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; setOpen(false); host.goPlace(places[b.dataset.i]); };

    /* ---------- inside the terminal ---------- */
    const away = p => { const at = host.walk().at; return Math.hypot(p.x - at.x, p.z - at.z); };
    const minutes = p => host.walk().baggage ? '' : p.away < CLOSE ? 'Steps away' : Math.max(1, Math.round(p.away / PACE)) + ' min walk';
    const line = (name, under, right = '', below = '') => `<span class="flight"><span><b>${esc(name)}</b><i>${esc(under)}</i></span>${right || below ? `<span><time>${esc(right)}</time><i>${esc(below)}</i></span>` : ''}</span>`;
    const go = to => { clear(); open = false; sync(); host.walk().go(to); };
    const spotRow = p => ({ html: line(p.name, KINDS[p.kind] || 'Shop', minutes(p), p.gate ? 'Gate ' + p.gate : ''), go: () => go(p.to) });
    const arrivalRow = ([name, under, to]) => ({ html: line(name, under), go: () => go(to) });
    // Someone inside goes to the gate a flight leaves from, or to where its passengers come out.
    function flightRow(f) {
      if (!f.arrival && !AUS.walkGate(f)) return {
        html: line(f.name, f.city, f.gate ? f.status : 'Gate not assigned'), disabled: true
      };
      return { html: `<span class="flight">${feed.flights.row(f).html}</span>`, go() {
        const leg = feed.flights.current(f);
        if (leg.arrival) go('baggage');
        else if (AUS.walkGate(leg)) go(leg.gate);
        else draw(true);
      } };
    }
    const leaving = gate => feed.flights.soon('departure').find(f => f.gate === gate);
    const gateRow = ref => { const f = leaving(ref); return { html: line('Gate ' + ref, f ? `Next: ${f.name}${f.city ? ' to ' + f.city : ''}` : 'No departure listed soon'), go: () => go(ref) }; };
    function groups() {
      const walk = host.walk(), spots = walk.spots.map(p => ({ ...p, away: away(p) })).sort((a, b) => a.away - b.away), q = input.value.trim();
      if (q) {
        const m = AUS.findInside(q, spots, walk.refs);
        const flights = feed.flights.find(q);
        const aircraft = m.gate ? [] : host.aircraft(q, flights).map(row => ({
          html: row.html, go: () => outside(row.go)
        }));
        return [['Gates', m.gate ? [gateRow(m.gate)] : []], ['Food and shops', m.spots.slice(0, 8).map(spotRow)],
          ['View aircraft from above', aircraft], ['Flights in the terminal', flights.slice(0, 6).map(flightRow)],
          ['Meeting someone', m.arrivals.map(arrivalRow)]];
      }
      if (tab === 'shops') return [['', spots.map(spotRow)]];
      if (tab === 'flights') return [['', feed.flights.soon('departure').slice(0, 5).map(flightRow)]];
      const f = !walk.baggage && walk.gate && leaving(walk.gate);
      return [['Leaving from this gate', f ? [flightRow(f)] : []], ['Closest to you', walk.baggage ? [] : spots.filter(p => p.name !== walk.where.name).slice(0, 3).map(spotRow)], ['Meeting someone', walk.baggage ? [] : ARRIVALS.slice(0, 2).map(arrivalRow)]];
    }
    function draw(force) {
      const walk = inside && host.walk();
      if (!walk) return;
      feed.flights.gates(walk.baggage ? null : walk.gate);
      const at = walk.where;
      level.hidden = !at.level; if (level.textContent !== at.level) level.textContent = at.level;
      note.textContent = at.flight ? '' : at.detail; note.hidden = !note.textContent;
      if (!open || (!force && (list.matches(':hover') || list.contains(document.activeElement)))) return;   // never move a row out from under the pointer
      const shown = groups().filter(g => g[1].length), q = input.value.trim();
      rows = shown.flatMap(g => g[1]);
      active = q && rows.length ? Math.min(Math.max(active, 0), rows.length - 1) : -1;
      let i = 0;
      const html = shown.map(([title, l]) => (title ? `<div class="ui-group">${title}</div>` : '') + l.map(r => `<button class="ui-row${i === active ? ' active' : ''}" data-i="${i++}"${r.disabled ? ' disabled' : ''}>${r.html}</button>`).join('')).join('')
        || `<p class="none">${(q && feed.flights.updating()) || (tab === 'flights' && feed.flights.updating('departure')) ? 'Updating flight information…' :
          q ? `Nothing matches “${esc(q)}”. Try a gate number, coffee or a city.` : tab === 'flights' ? 'No departures in the next three hours.' : walk.baggage ? 'Search for a gate or a shop to go back upstairs.' : ''}</p>`;
      if (html !== drawn) list.innerHTML = drawn = html;
    }
    inner.addEventListener('click', e => {
      const t = e.target.closest('[data-tab]'), r = e.target.closest('[data-i]');
      if (t) { tab = t.dataset.tab; for (const o of t.parentElement.children) o.setAttribute('aria-pressed', String(o === t)); list.scrollTop = 0; draw(true); }
      else if (r) rows[r.dataset.i]?.go?.();
      else if (e.target.closest('.in-level')) host.walk().changeLevel();
    });
    box.addEventListener('keydown', e => {
      if (!inside) {
        setTimeout(sync);
        if (e.key === 'Escape' && e.target === input && !input.value) { e.stopPropagation(); setOpen(false); }
        return;
      }
      e.stopPropagation();   // the aerial search and its keys rest while you are inside
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1, all = [...list.querySelectorAll('.ui-row')], now = all.indexOf(document.activeElement);
        if (input.value.trim() && e.target === input) { active = (active + step + rows.length) % rows.length; draw(true); list.querySelector('.active')?.scrollIntoView({ block: 'nearest' }); }
        else if (now + step < 0) input.focus(); else all[Math.min(now + step, all.length - 1)]?.focus();
      } else if (e.key === 'Enter' && e.target === input) { e.preventDefault(); if (input.value.trim()) rows[active]?.go?.(); }
      else if (e.key === 'Escape') { if (input.value) { clear(); sync(); draw(true); } else { setOpen(false); host.walk().focus(); } }
    }, true);
    addEventListener('keydown', e => {
      if (!inside || e.key !== '/' || e.target === input || document.querySelector('dialog[open]')) return;
      e.preventDefault(); e.stopImmediatePropagation(); input.focus();
    }, true);

    addEventListener('resize', sync);
    sync();
    return {
      sync, draw,
      get runways() { return runways && !inside; },
      over(on) { if (runways !== on) { runways = on; sync(); } },   // the camera went out over the runways, or somewhere else
      // The visitor went into the terminal, or came out.
      inside(on) { inside = on; runways = false; setMenu(false); clear(); open = false; drawn = ''; tab = 'near'; for (const o of inner.querySelectorAll('[data-tab]')) o.setAttribute('aria-pressed', String(o.dataset.tab === tab)); sync(); draw(true); },
      picked() { clear(); sync(); },   // a card has opened
      go(ref) { if (inside) go(String(ref)); return inside; },
      map() { if (inside) host.walk().map(); return inside; },
      get gate() { return inside ? host.walk().gate : null; },
      get sheet() { return inside && open && phone() ? () => setOpen(false) : null; },
    };
  };
})();
