/* Where a live aircraft probably is between two position reports.

   Reports arrive a minute or more apart. Drawn as they come, an aircraft would hang still and then jump. This carries
   each one on from its last report by its own heading and speed, and eases it across when the next report arrives.
   It is an estimate, and live.js says so wherever the visitor reads about the aircraft.

     const g = AUS.glide(field)
     g.estimate(row, x, z, height, yaw)   { duration, at(seconds since the report) → { x, z, height, yaw, phase } }
     g.join(from, estimate, age)          the way over from the drawn position: { duration, at(seconds) }, or null to cut

   The rules keep a guess from looking like a fact:
     in the air        coast at the reported speed, easing out of an unconfirmed descent
     departing         use a short initial climb when the first airborne reading still shows runway height
     lined up to land  down to the runway and a roll to a stop
     on the ground     a gentle roll to a stop, and only as far as the pavement goes
     to a new report   along the taxiways, never across the grass */
(function () {
  const AUS = (window.AUS = window.AUS || {});
  const KNOT = 0.514444, FPM = 0.00508, BRAKE = 1.8, AIR = 240, LEVEL = 450;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (k) => k * k * (3 - 2 * k);
  const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));   // the short way round from a to b

  AUS.glide = function (field) {
    let rings = null;
    const strips = (field?.runways || []).map((r) => ({ a: r.p[0], b: r.p[r.p.length - 1], half: (r.width || 46) / 2 + 8 }));
    const directions = strips.flatMap(({a,b,half}) => [[a,b],[b,a]].map(([p,q]) => {
      const L = Math.hypot(q[0]-p[0],q[1]-p[1]), ux = (q[0]-p[0])/L, uz = (q[1]-p[1])/L;
      return { p, half, L, ux, uz, heading: Math.atan2(-uz,ux) };
    }));
    const inside = (x, z, r) => {
      let w = 0;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const a = r[j], b = r[i];
        if ((a[1] > z) !== (b[1] > z) && x < a[0] + (z - a[1]) * (b[0] - a[0]) / (b[1] - a[1])) w += b[1] > a[1] ? 1 : -1;
      }
      return w !== 0;
    };
    function onRunway(x, z) {
      return strips.some(({ a, b, half }) => {
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, dx = x - a[0], dz = z - a[1];
        const s = dx * ux + dz * uz;
        return s >= 0 && s <= L && Math.abs(dx * uz - dz * ux) <= half;
      });
    }
    function paved(x, z) {
      if (!field) return true;
      rings ||= [...(AUS.pieces?.ground?.taxiSurfaces?.(field).shoulder || []), ...(field.aprons || []).map((a) => a.p)].map((p) => {
        const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
        return { p, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
      });
      return onRunway(x, z) || rings.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && inside(x, z, r.p));
    }

    const still = (x, z, height, yaw, phase) => ({ duration: 0, at: () => ({ x, z, height, yaw, phase }) });

    // Pressure altitude can be below field elevation well before the runway.
    // Use a three-degree path over the threshold, rounding out in the last
    // 100 m. Limit the minimum to 150 m so distant fixes retain their height.
    const profile = left => 0.0524 * (left > 100 ? left - 50 : left * left / 200);
    const clearance = left => Math.min(150, profile(Math.max(0, left)));

    // Distance to the touchdown point, or zero for a roll already in progress.
    function final(row, x, z, height, yaw) {
      if (row.climb > 200 || row.knots > 210) return null;
      const hx = Math.cos(yaw), hz = -Math.sin(yaw);
      for (const {p, L, ux, uz, heading} of directions) {
        if (hx * ux + hz * uz < 0.978) continue;   // within 12 degrees
        const along = (x - p[0]) * ux + (z - p[1]) * uz, left = 350 - along, off = (x - p[0]) * uz - (z - p[1]) * ux;
        if (left <= 0) {
          // Pressure altitude can tick up by one 64 ft/min step during
          // braking. Only tolerate it well down the strip at low speed.
          const braking = along >= 1500 && row.knots <= 75 && row.climb <= 64 && Math.abs(off) <= 5;
          if (height <= 2 && (row.climb < 0 || braking) && row.knots >= 40 && row.knots <= 165 &&
              Math.abs(off) <= 12 && hx * ux + hz * uz > 0.998 && along < L - 80)
            return { left: 0, off, ux, uz, room: L - along - 80, yaw: heading };
          continue;
        }
        if (left < 50 && (height > 4 || Math.abs(off) > 12)) continue;
        if (left > 18000 || Math.abs(off) > 60 + left * 0.06 || height > left * 0.11 + 120) continue;
        return { left, off, ux, uz, room: L - 350 - 80, yaw: heading };
      }
      return null;
    }

    // An altimeter reading below field elevation can persist just after liftoff.
    // A recent ground position near the runway distinguishes this from a landing
    // roll. Never start a takeoff from a stopped or ground-only report.
    function leaving(row,x,z,height,yaw,previous,horizon) {
      if (row.knots<110 || row.knots>220 || height>60 || row.climb<0) return false;
      const recent=previous?.reportedGround && previous.height===0 && previous.t<row.at && row.at-previous.t<=240000;
      // On first load we may have missed the roll. Require a positive
      // climb at flying speed and a close match to the runway centreline.
      const first=horizon && !previous && height<=8 && row.knots>=125 && row.climb>0;
      // A 30 s refresh can arrive a few seconds late with the pressure
      // altitude still near the runway and the vertical rate missing.
      const rising=previous?.phase==='Climbing' && previous.height>0 && previous.height<90 &&
        previous.t<row.at && row.at-previous.t<=45000 && row.knots>=125 &&
        row.knots*KNOT>=previous.speed-2 && Math.abs(turn(previous.yaw,yaw))<0.12 &&
        Math.hypot(x-previous.x,z-previous.z)<1400;
      if (!recent && !first && !rising) return false;
      for (const {a,b,half} of strips) for (const [p,q] of [[a,b],[b,a]]) {
        const L=Math.hypot(q[0]-p[0],q[1]-p[1]), ux=(q[0]-p[0])/L, uz=(q[1]-p[1])/L;
        const along=(x-p[0])*ux+(z-p[1])*uz;
        if (along<600 || along>L+500 || Math.abs((x-p[0])*uz-(z-p[1])*ux)>half+12) continue;
        if (Math.cos(yaw)*ux-Math.sin(yaw)*uz<0.99) continue;
        if (first) return along>=950 && along<=L+100 &&
          Math.abs((x-p[0])*uz-(z-p[1])*ux)<12 && Math.cos(yaw)*ux-Math.sin(yaw)*uz>0.998;
        const dx=previous.x-p[0], dz=previous.z-p[1], start=dx*ux+dz*uz;
        if (rising) return along>=950 && Math.abs(dx*uz-dz*ux)<half+12;
        if (start>=-150 && start<along-200 && Math.abs(dx*uz-dz*ux)<230 &&
            along-start<(row.at-previous.t)/1000*row.knots*KNOT) return true;
      }
      return false;
    }

    function estimate(row, x, z, height, yaw, previous, horizon=0) {
      const v = (row.knots || 0) * KNOT, ground = row.alt === 'ground', ux = Math.cos(yaw), uz = -Math.sin(yaw);
      if (ground && (v < 1 || row.heading == null)) return still(x, z, 0, yaw, v < 0.52 ? 'Stopped on ground' : 'Taxiing');
      if (row.heading == null || v < 1) return still(x, z, height, yaw, 'Airborne');
      if (ground) {
        const want = row.knots > 40 ? v * v / (2 * BRAKE) : v * 20;
        let D = 0;
        while (D < want && paved(x + ux * (D + 25), z + uz * (D + 25))) D += 5;
        D = Math.min(D, want);
        const phase = row.knots > 40 ? 'Ground roll' : 'Taxiing';
        if (D < 3) return still(x, z, 0, yaw, phase);
        const T = 2 * D / v;
        return { duration: T, at(s) { const t = clamp(s, 0, T), d = v * t * (1 - t / (2 * T)); return { x: x + ux * d, z: z + uz * d, height: 0, yaw, phase }; } };
      }
      const climb = (row.climb || 0) * FPM;
      const departing = leaving(row,x,z,height,yaw,previous,horizon);
      if (departing && climb < v*0.06) {
        // Use the normal reporting interval when available.
        const ramp=4, rate=v*0.12, duration=clamp(horizon,60,180);
        // Keep the nose up and carry the existing climb through the report
        // boundary. Starting rotation again would briefly level the aircraft.
        if (previous?.phase==='Climbing') {
          const join=Math.max(0,((previous.renderedAt??row.at)-row.at)/1000);
          const start=Math.max(height,previous.height-rate*join);
          const pitch=previous.pitch || 10*Math.PI/180;
          return {duration,at(s){
            const t=clamp(s,0,duration), u=smooth(clamp((t-join)/ramp,0,1));
            return {x:x+ux*v*t,z:z+uz*v*t,height:start+rate*t,yaw,
              pitch:pitch+(10*Math.PI/180-pitch)*u,phase:'Climbing',estimatedClimb:true};
          }};
        }
        return { duration, at(s) {
          const t=clamp(s,0,duration), lift=clamp(t/ramp,0,1);
          const rise=t<ramp ? t*t/(2*ramp) : t-ramp/2;
          return { x:x+ux*v*t, z:z+uz*v*t, height:height+climb*t+(rate-climb)*rise, yaw,
            pitch:(4+6*smooth(lift))*Math.PI/180, phase:'Climbing', estimatedClimb:true };
        } };
      }
      const f = final(row, x, z, height, yaw);
      if (f) return landing(f, x, z, height, yaw, v);
      // Away from final we cannot predict the turn toward the airport.
      // Ease the last descent rate to zero over at most a minute. Never
      // project below the level-off height or lift a lower reported fix.
      const taper = climb < 0 ? Math.min(60, 2 * Math.max(0, height - LEVEL) / -climb) : 0;
      const climbing = climb>1;
      const pitch = climbing ? Math.min(15*Math.PI/180,Math.atan2(climb,v)+2*Math.PI/180) : 0;
      return { duration: AIR, at(s) {
        const t=clamp(s,0,AIR);
        const down = Math.min(t, taper);
        const verticalTime = climb >= 0 ? t : taper ? down * (1 - down / (2 * taper)) : 0;
        return {x:x+ux*v*t,z:z+uz*v*t,height:height+climb*verticalTime,yaw,
          pitch:departing?pitch*(0.5+0.5*smooth(clamp(t/3,0,1))):pitch,phase:climbing?'Climbing':'Airborne'};
      } };
    }

    function landing(f, x, z, height, yaw, v) {
      const down = f.left / v, roll = Math.min(v * v / (2 * BRAKE), f.room), stop = 2 * roll / v;
      const scale = f.left ? height / profile(f.left) : 0;
      return { touchdown:down, duration: down + stop, at(s) {
        const t = clamp(s, 0, down + stop);
        if (t < down) {
          const k = t / down, e = f.off * (1 - k), d = f.left * k;
          const left = f.left - d;
          return { x: x + f.ux * d + f.uz * (e - f.off), z: z + f.uz * d - f.ux * (e - f.off),
            height: Math.max(clearance(left), scale * profile(left)), yaw: yaw + turn(yaw, f.yaw) * Math.min(1, k * 4),
            pitch:(2.5+3*smooth(clamp(1-(down-t)/3,0,1)))*Math.PI/180, phase: 'Final approach' };
        }
        const u = t - down, d = f.left + v * u * (1 - u / (2 * stop));
        const align = down ? 1 : smooth(Math.min(1, d / 200));
        return { x: x + f.ux * d - f.uz * f.off * align, z: z + f.uz * d + f.ux * f.off * align,
          height: 0, yaw: f.yaw, speed: v * (1 - u / stop),
          pitch: down ? 5.5*smooth(clamp(1-u/3.5,0,1))*Math.PI/180 : 0, phase: 'Landing roll' };
      } };
    }

    // A confirmed surface rollout uses the same alignment and braking
    // model as an airborne observation that has reached touchdown.
    function rollout({x,z,speed},course) {
      for (const {p,L,ux,uz,heading:yaw} of directions) {
        if (Math.abs(turn(course,yaw))>0.08) continue;
        const along=(x-p[0])*ux+(z-p[1])*uz, off=(x-p[0])*uz-(z-p[1])*ux;
        if (along<350 || along>=L-80 || Math.abs(off)>8) continue;
        return landing({left:0,off,ux,uz,room:L-along-80,yaw},x,z,0,yaw,speed);
      }
    }

    // An older position can arrive with a newer timestamp. Once the model
    // has flown that part of final, use the remaining runway distance.
    function resumeLanding(from, here, speed) {
      if (from.phase !== 'Final approach' && from.phase !== 'Landing roll') return;
      if (Math.abs(turn(from.yaw, here.yaw)) > 0.24 || speed < 1) return;
      for (const {p, half, L, ux, uz, heading:yaw} of directions) {
        const along = pos => (pos.x-p[0])*ux + (pos.z-p[1])*uz;
        const across = pos => (pos.x-p[0])*uz - (pos.z-p[1])*ux;
        const station = along(from), lead = station-along(here);
        if (Math.abs(turn(from.yaw,yaw)) > 0.22 || lead <= 0 || lead > 4000 || station >= L-80) continue;
        const left = Math.max(0,350-station), off = across(from);
        if (from.phase === 'Landing roll' && left > 0.01) continue;
        if (Math.abs(off) > (left ? 60+left*0.06 : half) ||
            Math.abs(across(here)) > (here.height ? 60+(left+lead)*0.06 : half)) continue;
        const f = {left:from.height ? left : 0,off,ux,uz,room:L-Math.max(350,station)-80,yaw};
        // Respect braking already in progress even if a late airborne
        // packet still reports approach speed.
        const v = from.height ? speed : Math.min(speed,from.speed);
        if (v > 0) return landing(f,from.x,from.z,from.height,from.yaw,v);
      }
    }

    // From where the aircraft is drawn to where the new report says it should be.
    function join(from, est, age) {
      const here = est.at(age), dist = Math.hypot(here.x - from.x, here.z - from.z);
      if (dist < 1 && Math.abs(here.height - from.height) < 1 && Math.abs(turn(from.yaw, here.yaw)) < 0.02) return null;
      if (est.touchdown != null && age >= est.touchdown) return null;
      if (from.height > 3 || here.height > 3 || from.phase === 'Climbing' || est.touchdown != null) {
        const dx = from.x - here.x, dz = from.z - here.z, dh = from.height - here.height, dy = turn(here.yaw, from.yaw);
        // The initial climb estimate holds rotation speed. After three
        // minutes the real jet can be several kilometres farther ahead.
        const catchingUp = from.departure && from.height > 0 && dh <= 0 &&
          here.phase === 'Climbing' && Math.abs(dy) < 1 &&
          dx*Math.cos(from.yaw) - dz*Math.sin(from.yaw) < 0;
        if (dist > (catchingUp ? 12000 : 4000)) return null;
        let T = catchingUp ? clamp(dist / 65, 3, 185) : clamp(dist / 90, 3, 45);
        const down = est.touchdown != null && est.at(est.touchdown);
        if (down) {
          // A flight can first be identified as landing during this update.
          // Smoothstep peaks at 1.5 times its average rate. Keep the
          // correction below the forward speed and finish before contact.
          const along = (x,z) => x*Math.cos(down.yaw) - z*Math.sin(down.yaw);
          const speed = along(down.x-here.x,down.z-here.z)/(est.touchdown-age);
          if (!(speed > 0)) return null;
          T = Math.max(T, 3*along(dx,dz)/speed);
          if (age + T > est.touchdown) return null;
        }
        return { duration: T, at(s) {
          const p = est.at(age + s), w = 1 - smooth(clamp(s / T, 0, 1));
          const x = p.x + dx * w, z = p.z + dz * w;
          const floor = down ? clearance((down.x-x)*Math.cos(down.yaw) - (down.z-z)*Math.sin(down.yaw)) : 0;
          return { ...p, x, z, height: Math.max(floor, p.height + dh * w), yaw: p.yaw + dy * w, pitch:(p.pitch||0)*(1-w)+(from.pitch||0)*w };
        } };
      }
      if (dist > 3500) return null;
      return dist < 900 && curve(from, est, age, dist) || along(from, est, age);
    }

    // The taxiways and runways as a network: points a few steps apart, joined where the centerlines meet.
    let net = null;
    function network() {
      if (net) return net;
      const pts = [], links = [], cell = new Map(), key = (x, z) => Math.round(x / 40) + ',' + Math.round(z / 40);
      const near = (x, z, reach) => {
        const out = [], cx = Math.round(x / 40), cz = Math.round(z / 40), n = Math.ceil(reach / 40);
        for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const k of cell.get((cx + i) + ',' + (cz + j)) || []) if (Math.hypot(pts[k][0] - x, pts[k][1] - z) <= reach) out.push(k);
        return out;
      };
      const link = (i, j) => { if (i === j) return; const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]); links[i].push([j, d]); links[j].push([i, d]); };
      const point = (x, z) => {
        const same = near(x, z, 1.5)[0];
        if (same != null) return same;
        const k = pts.push([x, z]) - 1; links.push([]);
        const c = key(x, z); (cell.get(c) || cell.set(c, []).get(c)).push(k);
        return k;
      };
      for (const line of [...(field.taxiways || []), ...(field.runways || [])]) {
        let prev = null;
        line.p.forEach((q, i) => {
          if (i) {
            const o = line.p[i - 1], n = Math.ceil(Math.hypot(q[0] - o[0], q[1] - o[1]) / 25);
            for (let k = 1; k < n; k++) { const at = point(o[0] + (q[0] - o[0]) * k / n, o[1] + (q[1] - o[1]) * k / n); link(prev, at); prev = at; }
          }
          const at = point(q[0], q[1]);
          if (prev != null) link(prev, at);
          prev = at;
        });
      }
      return net = { pts, links, near };
    }
    function groundPath(from, to) {
      if (!field) return null;
      const { pts, links, near } = network();
      const reach = (x, z) => { for (const d of [30, 60, 120, 200]) { const n = near(x, z, d); if (n.length) return n.sort((i, j) => Math.hypot(pts[i][0] - x, pts[i][1] - z) - Math.hypot(pts[j][0] - x, pts[j][1] - z))[0]; } return null; };
      const start = reach(from.x, from.z), end = reach(to.x, to.z);
      if (start == null || end == null) return null;
      // The shortest way, looking toward the goal first.
      const left = (i) => Math.hypot(pts[i][0] - pts[end][0], pts[i][1] - pts[end][1]);
      const best = new Map([[start, 0]]), back = new Map(), open = new Map([[start, left(start)]]), done = new Set();
      while (open.size) {
        let i = null, low = Infinity;
        for (const [k, f] of open) if (f < low) { low = f; i = k; }
        if (i === end || low > 6000) break;
        open.delete(i); done.add(i);
        for (const [j, d] of links[i]) {
          if (done.has(j)) continue;
          const g = best.get(i) + d;
          if (g < (best.get(j) ?? Infinity)) { best.set(j, g); back.set(j, i); open.set(j, g + left(j)); }
        }
      }
      if (!best.has(end)) return null;
      let line = [];
      for (let i = end; i != null; i = back.get(i)) line.unshift(pts[i]);
      // Join the line ahead of the nearest point, not behind it.
      while (line.length > 2 && (line[1][0] - line[0][0]) * (line[0][0] - from.x) + (line[1][1] - line[0][1]) * (line[0][1] - from.z) < 0) line.shift();
      while (line.length > 2 && (line.at(-1)[0] - line.at(-2)[0]) * (to.x - line.at(-1)[0]) + (line.at(-1)[1] - line.at(-2)[1]) * (to.z - line.at(-1)[1]) < 0) line.pop();
      return [[from.x, from.z], ...line, [to.x, to.z]];
    }
    function along(from, est, age) {
      const to = est.at(age + 60);
      let line = groundPath(from, to);
      if (!line) return null;
      for (let n = 0; n < 3; n++) line = line.flatMap((p, i) => i === 0 ? [p] : i === line.length - 1 ? [p] : [line[i - 1], line[i + 1]].map((q, side) => [p[0] + (q[0] - p[0]) * 0.25, p[1] + (q[1] - p[1]) * 0.25]));   // round the corners
      const sum = [0];
      for (let i = 1; i < line.length; i++) sum.push(sum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
      const L = sum.at(-1);
      if (L < 1 || L > 5000) return null;
      const spot = (d) => { let i = 1; while (i < sum.length - 1 && sum[i] < d) i++; const k = clamp((d - sum[i - 1]) / (sum[i] - sum[i - 1] || 1), 0, 1); return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * k, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * k]; };
      for (let d = 0; d < L; d += 15) { const p = spot(d); if (!paved(p[0], p[1])) return null; }
      const T = clamp(L / 20, 3, 240);
      return { duration: T, at(s) {
        const k = smooth(clamp(s / T, 0, 1)), d = L * k, a = spot(Math.max(0, d - 14)), b = spot(Math.min(L, d + 14)), p = spot(d);
        const way = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), out = Math.min(1, d / 30), into = Math.min(1, (L - d) / 30);
        const yaw = from.yaw + turn(from.yaw, way) * smooth(out);
        return { ...to, x: p[0], z: p[1], yaw: to.yaw + turn(to.yaw, yaw) * smooth(into) };
      } };
    }

    function curve(from, est, age, dist) {
      const T = clamp(dist / 14, 2, 40), to = est.at(age + T);
      const d0 = [Math.cos(from.yaw), -Math.sin(from.yaw)], d1 = [Math.cos(to.yaw), -Math.sin(to.yaw)], wx = to.x - from.x, wz = to.z - from.z;
      const D = Math.hypot(wx, wz);
      if (D < 6) return { duration: T, at(s) { const k = smooth(clamp(s / T, 0, 1)); return { ...to, x: from.x + wx * k, z: from.z + wz * k, yaw: from.yaw + turn(from.yaw, to.yaw) * k }; } };
      // A curve that leaves and arrives along the way the nose points, or backward along it for a pushback.
      const way = wx * d0[0] + wz * d0[1] < 0 && wx * d1[0] + wz * d1[1] < 0 ? -1 : 1, m = D * way;
      const at = (s) => {
        const k = smooth(clamp(s / T, 0, 1)), k2 = k * k, k3 = k2 * k, a = 2 * k3 - 3 * k2 + 1, b = k3 - 2 * k2 + k, c = 3 * k2 - 2 * k3, e = k3 - k2;
        const da = 6 * k2 - 6 * k, db = 3 * k2 - 4 * k + 1, de = 3 * k2 - 2 * k;
        const vx = da * (from.x - to.x) + (db * d0[0] + de * d1[0]) * m, vz = da * (from.z - to.z) + (db * d0[1] + de * d1[1]) * m;
        return { ...to, x: a * from.x + b * d0[0] * m + c * to.x + e * d1[0] * m, z: a * from.z + b * d0[1] * m + c * to.z + e * d1[1] * m, yaw: Math.atan2(-vz * way, vx * way) };
      };
      for (let i = 1; i < 24; i++) { const p = at(T * i / 24); if (!paved(p.x, p.z)) return null; }
      return { duration: T, at };
    }
    // Use the same approach geometry for the initial model and animation.
    function landingHeight(row,x,z,height) {
      if (row.alt==='ground' || row.track==null || !(row.knots>0)) return;
      const f = final(row,x,z,height,(90-row.track)*Math.PI/180);
      if (f) return f.left ? Math.max(height,clearance(f.left)) : 0;
    }
    // Between an airborne fix and a confirmed roll, measure the flare
    // along the runway. A noisy descent rate cannot move contact before
    // the threshold. An earlier observed contact still wins.
    function landingPath(row,x,z,height,yaw,endX,endZ){
      if(row.alt==='ground' || row.knots<60 || !onRunway(endX,endZ))return;
      const f=final(row,x,z,height,yaw);
      if(!f?.left)return;
      const along=(px,pz)=>(px-x)*f.ux+(pz-z)*f.uz;
      const travel=along(endX,endZ);
      if(travel<=0 || Math.abs(f.off+(endX-x)*f.uz-(endZ-z)*f.ux)>25)return;
      const distance=Math.min(f.left,travel), scale=height/profile(distance);
      return (px,pz)=>scale*profile(Math.max(0,distance-along(px,pz)));
    }
    // One metre is the viewer's pressure-altitude floor, not evidence
    // that a jet has lifted off. Keep a descending approach on its glide path.
    function runwayHeight(row,x,z,height){
      if(row.alt==='ground' || height!==1 || row.knots<35 || row.knots>180 || !onRunway(x,z)) return height;
      if(row.climb>300 && row.knots>=110) return Math.max(height,row.climb*FPM*3);
      if(row.climb<0 && landingHeight(row,x,z,height)>0) return height;
      return 0;
    }
    return { estimate, rollout, resumeLanding, join, groundPath, paved, landingHeight, landingPath, runwayHeight };
  };
})();
