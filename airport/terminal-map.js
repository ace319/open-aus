/* One gate diagram for both cameras. Rows follow the concourse from
   west to east. Space out the crowded ends and keep opposite gates paired. */
(() => {
  const rows = [
    [37,35], [36], [34,33], [32,31], [30,29], [28,27], [26,25], [24],
    [23], [22], [21], [20], [19], [18], [17], [16], [15], [14,13],
    [12,11], [10,9], [8,7], [6,5], [4,3], [2,1]
  ];
  window.AUS.terminalRows = rows;
  const labels = new Set([37,34,30,26,23,21,19,17,15,12,8,4,35,31,27,13,9,5,1]);
  const slots = new Map();
  rows.forEach((pair, row) => pair.forEach((ref, side) => slots.set(String(ref), { row, side })));
  const top = row => (row + 0.5) * 100 / rows.length + '%';
  const center = row => 53 - 10 * Math.max(0, 1 - Math.abs(row - 11) / 5);
  const line = rows.map((_, i) => center(i) + ',' + (i + 0.5)).join(' ');
  // Keep the overview marker on the same stations when zoom crosses
  // the threshold for naming a gate. World X grows from west to east.
  const stations = rows.map(([ref]) => window.AUS.field.gates.find(g => +g.ref === ref).p[0]);
  function rowAt(x) {
    const i = stations.findIndex(value => value >= x);
    if (i < 0) return rows.length - 1;
    return i ? i - 1 + (x - stations[i - 1]) / (stations[i] - stations[i - 1]) : 0;
  }
  const bend = i => 49 + Math.max(0, 1 - Math.abs(i - 11) / 5) * 16;
  const spine = rows.map((_,i) => (i + .5) + ',' + bend(i)).join(' ');
  function diagram(expanded) {
    const tag = expanded ? 'button' : 'span';
    return `<span class="gate-chart">
      <svg aria-hidden="true" viewBox="0 0 100 24" preserveAspectRatio="none"><polyline points="${line}"/></svg>
      ${expanded ? `<svg class="wide-spine" aria-hidden="true" viewBox="0 0 24 100" preserveAspectRatio="none"><polyline points="${spine}"/></svg>` : ''}
      ${Array.from(slots, ([ref, { row, side }]) =>
        `<${tag} data-ref="${ref}" ${expanded ? 'aria-label="Gate ' + ref + '"' : ''}
          class="gate-stop ${side ? 'north' : 'south'} ${labels.has(+ref) ? 'major' : ''}"
          style="--station:${top(row)};--bend:${bend(row)}%;--depth:${bend(row)}cqh;top:var(--station);--axis:${center(row)}%">${ref}</${tag}>`).join('')}
      <span class="gate-north" aria-hidden="true">
        <svg viewBox="0 0 24 20"><path d="M2 2L22 10 2 18 6 10Z" fill="white"/><path d="M6 10H22L2 18Z" fill="currentColor"/></svg>N
      </span>
      <span class="gate-marker" hidden></span>
    </span>`;
  }
  window.AUS.terminalMap = function (opener, go, overview) {
    opener.innerHTML = `<svg class="gate-heading" aria-hidden="true" viewBox="0 0 20 20"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5"/></svg>` + diagram(false);
    const dialog = document.createElement('dialog');
    dialog.className = 'gate-dialog';
    dialog.setAttribute('aria-label', 'Terminal map');
    dialog.innerHTML = `<header><div><small>Barbara Jordan Terminal</small><strong>Choose a gate</strong></div><button aria-label="Close map">×</button></header>
      <div class="gate-list">${diagram(true)}</div>
      <div class="gate-key"><span>Aircraft shown</span><span hidden>Current gate</span></div>
      <footer><div class="gate-info" role="status">Select a gate to see its flights</div>
      ${overview ? '<button class="gate-toggle">Show airfield</button>' : ''}</footer>`;
    document.body.append(dialog);
    const list = dialog.querySelector('.gate-list');
    const toggle = dialog.querySelector('.gate-toggle');
    if (overview) {
      list.after(overview);
      toggle.onclick = () => {
        overview.hidden = !overview.hidden;
        list.hidden = !overview.hidden;
        toggle.textContent = overview.hidden ? 'Show airfield' : 'Show gates';
        dialog.querySelector('strong').textContent = overview.hidden ? 'Choose a gate' : 'Airfield · North up';
      };
    }
    dialog.querySelector('header button').onclick = () => dialog.close('dismiss');
    list.onclick = event => {
      const ref = event.target.dataset.ref;
      if (ref) { dialog.close(); go(ref); }
    };
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    };
    opener.onclick = () => {
      dialog.returnValue = '';
      if (list.hidden) toggle.click();
      dialog.querySelector('.gate-key span:last-child').hidden = !current;
      dialog.showModal();
      list.querySelector('[aria-current]')?.scrollIntoView({block:'center'});
    };
    let current, description, lastAngle, lastRow;
    function update(ref, point, camera, target) {
      const slot = slots.get(String(ref));
      const gate = slot ? String(ref) : null;
      // A wide view has a focal point, but shouldn't claim a specific gate.
      const off = !slot && (point.x < -930 || point.x > 45 || point.z < -125 || point.z > 100);
      const row = slot?.row ?? rowAt(point.x);
      const angle = Math.atan2(target.x - camera.x, camera.z - target.z) * 180 / Math.PI;
      const label = gate ? 'Gate ' + gate : off ? 'Outside terminal' : 'Terminal';
      if (description !== label) {
        opener.setAttribute('aria-label', label + '. Expand terminal map');
        opener.title = label + ' · Choose a gate';
        description = label;
      }
      const degrees = overview ? '0' : angle.toFixed(1);
      if (current === gate && lastAngle === degrees && lastRow === row && off === opener.querySelector('.gate-marker').hidden) return;
      lastAngle = degrees;
      lastRow = row;
      for (const panel of [opener, list]) {
        if (current !== gate) {
          for (const el of panel.querySelectorAll('[data-ref]')) {
            const other = slots.get(el.dataset.ref);
            if (el.dataset.ref === gate) el.setAttribute('aria-current', 'location');
            else el.removeAttribute('aria-current');
            el.classList.toggle('adjacent', !!slot && slot.side === other.side && Math.abs(slot.row - other.row) === 1);
          }
        }
        const marker = panel.querySelector('.gate-marker');
        marker.hidden = off;
        marker.style.top = top(row);
        marker.style.setProperty('--station', top(row));
        marker.style.setProperty('--bend', bend(row) + '%');
        // Snap to the numbered stop itself. Opposite gates share a row.
        marker.style.left = slot
          ? 'calc(' + center(row) + '% ' + (slot.side ? '+' : '-') + ' var(--stop-offset))'
          : center(row) + '%';
        marker.style.transform = 'translate(-50%,-50%) rotate(' + degrees + 'deg)';
      }
      current = gate;
    }
    return { update, get current() { return current; }, close: () => dialog.close() };
  };
})();
