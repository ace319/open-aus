/* Low-memory pavement. Paint the same field coordinates into two textures.
   The normal 3D markings, lights, bridges, aircraft and buildings sit on top. */
{
/* What the paint cannot hold is added as it is drawn, from two small repeating textures: slabs and their joints on the
   concrete, dry and green patches in the grass. Past the airfield the same patterns make fields and woods, which the
   airfield's edge fades into. */
let patterns = null;
function lightPatterns(kit) {
  if (patterns) return patterns;
  const r = kit.rand(4711);
  // sixteen slabs of 6.1 m, each a little lighter or darker, with sealed joints and a few stains
  const slabs = kit.canvasTexture(512, 512, (g) => {
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = 128 + (r() - 0.5) * 26 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * 128, j * 128, 128, 128); }
    for (let k = 0; k < 26; k++) {
      const x = r() * 512, y = r() * 512, w = 12 + r() * 46, dark = r() < 0.7;
      for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
        if (x + ox + w < 0 || x + ox - w > 512 || y + oy + w < 0 || y + oy - w > 512) continue;
        const c = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, w), t = dark ? '40,38,36' : '225,222,214';
        c.addColorStop(0, `rgba(${t},0.16)`); c.addColorStop(1, `rgba(${t},0)`); g.fillStyle = c; g.fillRect(x + ox - w, y + oy - w, w * 2, w * 2);
      }
    }
    g.fillStyle = 'rgba(38,36,34,0.62)';
    for (let i = 0; i < 4; i++) { g.fillRect(i * 128 - 1.5, 0, 3, 512); g.fillRect(0, i * 128 - 1.5, 512, 3); }
    g.fillRect(510.5, 0, 1.5, 512); g.fillRect(0, 510.5, 512, 1.5);
  }, { srgb: false, repeat: [1, 1] });
  // smooth noise that repeats: broad in red, finer in green, grain in blue
  const noise = kit.canvasTexture(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    [[4, 5], [8, 5], [64, 2]].forEach(([cells, octaves], ch) => {
      const sum = new Float32Array(w * h); let amp = 0.5, total = 0;
      for (let o = 0; o < octaves; o++, amp *= 0.5) {
        const n = Math.min(256, cells << o), t = new Float32Array(n * n), k = n / w; for (let i = 0; i < t.length; i++) t[i] = r();
        total += amp;
        const lo = new Int32Array(w), hi = new Int32Array(w), f = new Float32Array(w);
        for (let x = 0; x < w; x++) { const u = x * k, i = u | 0, q = u - i; lo[x] = i; hi[x] = (i + 1) % n; f[x] = q * q * (3 - 2 * q); }
        for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
          const a = lo[y] * n, b = hi[y] * n, l = t[a + lo[x]] + (t[a + hi[x]] - t[a + lo[x]]) * f[x], m = t[b + lo[x]] + (t[b + hi[x]] - t[b + lo[x]]) * f[x];
          sum[p] += (l + (m - l) * f[y]) * amp;
        }
      }
      for (let p = 0; p < sum.length; p++) d[p * 4 + ch] = Math.max(0, Math.min(255, ((sum[p] / total - 0.5) * 2.1 + 0.5) * 255));
    });
    for (let p = 3; p < d.length; p += 4) d[p] = 255;
    g.putImageData(img, 0, 0);
  }, { srgb: false, repeat: [1, 1] });
  return patterns = { slabs, noise };
}
// Shared shader code. ldLand(): the country beyond the fence, fields and woods.
const LAND = `
varying vec2 vLand;
uniform sampler2D ldNoise;
vec3 ldGrass( vec3 A, vec3 B ) {
  float dry = smoothstep( 0.42, 0.8, A.r * 0.55 + B.g * 0.45 ), lush = smoothstep( 0.45, 0.8, ( 1.0 - A.r ) * 0.45 + B.r * 0.55 );
  return mix( vec3( 1.0 ), vec3( 1.42, 1.14, 1.2 ), dry ) * mix( vec3( 1.0 ), vec3( 0.7, 0.86, 0.74 ), lush );
}
vec3 ldLand( vec3 A, vec3 B ) {
  vec3 far = texture2D( ldNoise, mat2( 0.6, 0.8, -0.8, 0.6 ) * vLand * 0.00017 + 0.41 ).rgb;
  float wood = smoothstep( 0.5, 0.6, far.g * 0.6 + A.g * 0.4 );
  return mix( vec3( 0.15, 0.2, 0.055 ) * ldGrass( far, A ), vec3( 0.05, 0.08, 0.032 ) * ( 0.7 + 0.6 * B.g ), wood );
}
`;
function landShader(material, patterns, body, extra) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.ldNoise = { value: patterns.noise };
    sh.uniforms.ldSlabs = { value: patterns.slabs };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLand;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLand = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + LAND + (extra || ''))
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 lA = texture2D( ldNoise, mat2( 0.8, 0.6, -0.6, 0.8 ) * vLand * 0.0012 + 0.13 ).rgb, lB = texture2D( ldNoise, mat2( 0.28, 0.96, -0.96, 0.28 ) * vLand * 0.0083 ).rgb;
        float ldPaved = 0.0;
        ${body}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( 1.0, 0.7 + ( lB.r - 0.5 ) * 0.35, ldPaved );');
  };
  material.customProgramCacheKey = () => 'light land ' + body.length;
  return material;
}
// The airfield the far texture covers: [x, z, width, depth]. It reaches past the runways and fades out at its rim.
const FIELD = [-2350, -2350, 3900, 6100];

window.AUS.buildLightGround = function ({ THREE, kit, group, field, software, park }) {
  const patterns = software ? null : lightPatterns(kit);
  function tile(x, z, w, h, width, height, near) {
    const map = kit.canvasTexture(width, height, (g) => {
      g.scale(width / w, height / h);
      g.translate(-x, -z);
      g.fillStyle = '#748550';
      g.fillRect(x, z, w, h);
      g.lineJoin = 'round';

      function path(points, color, line = 0) {
        g.beginPath();
        for (const [px, pz] of points) g.lineTo(px, pz);
        if (line) {
          g.lineWidth = line;
          g.strokeStyle = color;
          g.stroke();
        } else {
          g.fillStyle = color;
          g.fill();
        }
      }
      for (const area of field.woods) path(area.p, '#3b5c39');
      for (const area of field.water) path(area, '#557775');
      for (const lot of field.parking) path(lot.p, '#73777a');
      for (const road of field.roads) path(AUS.roads.path(road,field.roads), '#505559', AUS.roads.width(road));
      const retired = AUS.closedStrip;
      path(retired.axis, '#aba8a1', 46);
      for (const [line,width] of retired.links) path(line, '#aba8a1', width);
      path(retired.pad, '#aba8a1');
      path(retired.access, '#aba8a1', 4);
      const west=AUS.westRunway, north=AUS.northWestField;
      for (const ring of north.hardstands) path(ring,'#b7b4ae');
      for (const line of north.access) path(line,'#aca9a2',4);
      path(north.layby,'#aca9a2');
      for (const t of field.taxiways) path(t.p, '#606368', (Number(t.width) || 23) + 14);
      path(north.junction,'#bab6ad');
      path(north.cargoTurn,'#bab6ad');
      for (const t of field.taxiways) path(t.p, software ? '#a9a7a0' : '#bab6ad', Number(t.width) || 23);
      if (!software) for (const r of field.runways) {   // paved shoulders, and the blast pads past both ends
        const [a, b] = [r.p[0], r.p.at(-1)], L = kit.dist(a, b), d = [(b[0] - a[0]) / L * 120, (b[1] - a[1]) / L * 120];
        path([[a[0] - d[0], a[1] - d[1]], ...r.p, [b[0] + d[0], b[1] + d[1]]], '#6f6e70', (Number(r.width) || 46) + 26);
      }
      path(west.northPad,'#b7b4ae');
      path(west.inset,'#55565a');
      path(west.southPad,'#6f6e70');
      for (const r of field.runways) path(r.p, software ? '#979284' : '#c2bdb2', Number(r.width) || 46);
      const rand = kit.rand(1999);
      path(AUS.cargoRamp.apron,'#b7b4ae');
      if (near) for (const ring of AUS.westInfill) path(ring,'#b7b4ae');
      for (const a of field.aprons) {
        path(a.p, '#b7b4ae');
        if (!near) continue;
        g.save();
        g.clip();
        if (software) for (let u = x; u < x + w; u += 6.1) {
          for (let v = z; v < z + h; v += 6.1) {
            g.fillStyle = rand() < 0.5 ? '#fffbf208' : '#3f363008';
            g.fillRect(u, v, 6.1, 6.1);
          }
        }
        g.restore();
      }
      if (software) {
        // Bake stationary pavement detail once instead of drawing an extra
        // scene pass each time the visitor orbits the terminal.
        for (const r of field.runways) {
          g.setLineDash([30, 30]);
          path(r.p, '#fff8dc', 2.6);
          g.setLineDash([]);
          for (const side of [-1, 1]) path(kit.offset(r.p, side * 22), '#ede8dc', 1.7);
        }
        for (const t of field.taxiways) path(t.p, '#e9bd61', near ? 0.65 : 1.1);
        for (const s of field.stands) {
          path(s.p, '#5e584a', 0.8);
          path(s.p, '#ffcb57', 0.48);
        }
        for (const p of park) {
          const [dx,dz] = p.dir, L = p.length;
          g.save();
          g.translate(...p.nose);
          g.rotate(Math.atan2(-dz, -dx));
          if (p.gate) {
            const a = p.span * 0.53;
            path([[L,-a],[-3,-a],[-3,a],[L,a]], '#aa5945', 0.32);
            g.fillStyle = '#423f38';
            g.fillRect(L+3, -2.3, 3.8, 4.6);
            g.save();
            g.translate(L+4.9,0);
            g.rotate(Math.PI/2);
            g.fillStyle = '#ffe69a';
            g.font = 'bold 2.7px sans-serif';
            g.textAlign = 'center';
            g.fillText(p.gate,0,0.92);
            g.restore();
          }
          const h = -p.spec.ground;
          g.translate(h*(-dx+0.5*dz), h*(dz+0.5*dx));
          g.beginPath();
          g.ellipse(L*0.49,0,L*0.49,Math.min(3.1,L*0.066),0,0,2*Math.PI);
          for (const wing of [p.spec.wing.stations, p.spec.stabilizer || []]) {
            if (!wing.length) continue;
            for (const side of [-1,1]) {
              g.moveTo(wing[0].s, 0);
              for (const s of wing) g.lineTo(s.s, side*s.z);
              for (let j=wing.length-1;j>=0;j--) g.lineTo(wing[j].s+wing[j].c,side*wing[j].z);
              g.closePath();
            }
          }
          g.fillStyle = '#22273548';
          g.fill();
          g.restore();
        }
      }
      if (!software) wear(g, near, path);
      if (!near) g.clearRect(-1040, -410, 1340, 670);
    });
    map.anisotropy = software ? 4 : 16;   // the runways are seen edge on from the terminal, and blur away without it
    const material = new THREE.MeshStandardMaterial({ map, roughness: 1, alphaTest: 0.5, envMapIntensity: software ? 0.38 : 0.6, color: 0xcdcdca });
    if (!software) landShader(material, patterns, `
        float green = ( diffuseColor.g - diffuseColor.b ) / max( 0.001, diffuseColor.g );
        ldPaved = 1.0 - smoothstep( 0.3, 0.45, green );
        vec3 slab = texture2D( ldSlabs, mat2( 0.99975, -0.0225, 0.0225, 0.99975 ) * vLand / 24.384 ).rgb * 2.0;
        float concrete = ldPaved * smoothstep( 0.13, 0.26, diffuseColor.g );
        diffuseColor.rgb *= mix( vec3( 1.0 ), slab, 0.85 * concrete ) * ( 1.0 + ( ( lA.g - 0.5 ) * 0.22 + ( lB.g - 0.5 ) * 0.2 ) * ldPaved );
        vec3 lC = texture2D( ldNoise, vLand * 0.071 ).rgb;
        float ldClose = exp( - length( vViewPosition ) / 160.0 );
        diffuseColor.rgb *= mix( ldGrass( lA, lB ) * vec3( 1.05, 1.16, 0.8 ) * ( 1.0 + ( ( lC.b - 0.5 ) * 0.55 + ( lC.g - 0.5 ) * 0.3 ) * ldClose ), vec3( 1.0 ), ldPaved );
        ${near ? '' : `vec2 rim = min( vLand - vec2( ${x.toFixed(1)}, ${z.toFixed(1)} ), vec2( ${(x + w).toFixed(1)}, ${(z + h).toFixed(1)} ) - vLand );
        diffuseColor.rgb = mix( ldLand( lA, lB ), diffuseColor.rgb, smoothstep( 0.0, 420.0, min( rim.x, rim.y ) + ( lB.r - 0.5 ) * 160.0 ) );`}`, 'uniform sampler2D ldSlabs;');
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    ground.receiveShadow = true;
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(x + w / 2, near ? 0.008 : 0, z + h / 2);
    group.add(ground);
  }
  /* what use leaves behind: rubber where aircraft touch down, grime along the taxi lines, stains at the stands */
  function wear(g, near, path) {
    const r = kit.rand(77);
    for (const t of field.taxiways) path(t.p, 'rgba(48,46,46,0.10)', 9);
    for (const rw of field.runways) {
      const [a, b] = [rw.p[0], rw.p.at(-1)], L = kit.dist(a, b), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (const [end, s] of [[a, 1], [b, -1]]) for (let k = 0; k < 9; k++) {
        const from = 120 + k * 60 + r() * 50, to = from + 260 + r() * 260, off = (k % 2 ? 1 : -1) * (3 + r() * 4);
        path([from, to].map((q) => [end[0] + d[0] * s * q - d[1] * off, end[1] + d[1] * s * q + d[0] * off]), 'rgba(38,36,38,0.14)', 4.5);
      }
    }
    if (!near) return;
    for (const s of field.stands) path(s.p, 'rgba(44,42,42,0.12)', 5);
    for (const { nose, dir, length } of park) for (let k = 0; k < 7; k++) {
      const along = length * (0.2 + r() * 0.7), side = (r() - 0.5) * 16, x = nose[0] + dir[0] * -along - dir[1] * side, z = nose[1] + dir[1] * -along + dir[0] * side, w = 1 + r() * 3.4;
      const c = g.createRadialGradient(x, z, 0, x, z, w);
      c.addColorStop(0, 'rgba(34,31,30,0.34)'); c.addColorStop(0.6, 'rgba(34,31,30,0.15)'); c.addColorStop(1, 'rgba(34,31,30,0)');
      g.fillStyle = c; g.fillRect(x - w, z - w, w * 2, w * 2);
    }
  }
  if (software) tile(-3100, -2400, 6200, 6800, 2048, 2048, false);
  else tile(...FIELD, 2048, 2048, false);
  tile(-1042, -412, 1344, 674, 2048, 1024, true);
};

/* The country past the airfield: ground out to the haze and belts of trees that hide where it ends. */
window.AUS.buildLightDistance = function ({ THREE, kit, group, scene }) {
  const [x0, z0, w, h] = FIELD, x1 = x0 + w, z1 = z0 + h, FAR = 30000, floor = scene.getObjectByName('floor');
  const X = [-FAR, x0, x1, FAR], Z = [-FAR, z0, z1, FAR], position = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    if (i === 1 && j === 1) continue;   // the airfield covers the middle
    const [a, b, c, d] = [X[i], X[i + 1], Z[j], Z[j + 1]];
    position.push(a, 0, c, a, 0, d, b, 0, d, a, 0, c, b, 0, d, b, 0, c);
  }
  const land = new THREE.BufferGeometry();
  land.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  land.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const country = new THREE.Mesh(land, landShader(new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.6, depthWrite: false }), lightPatterns(kit), 'diffuseColor.rgb = ldLand( lA, lB );'));
  country.renderOrder = -99; country.name = 'country';
  group.add(country);
  if (floor) floor.visible = false;

  // crowns of many sizes against the sky, a roof here and there
  const r = kit.rand(90210), W = 1024, H = 64;
  const trees = kit.canvasTexture(W, H, (g) => {
    const blob = (x, y, q, c) => { g.fillStyle = c; for (const o of [-W, 0, W]) { g.beginPath(); g.ellipse(x + o, y, q * 1.25, q, 0, 0, 7); g.fill(); } };
    for (let k = 0; k < 14; k++) { const x = r() * W, q = 22 + r() * 40; g.fillStyle = r() < 0.5 ? '#a39a92' : '#8d8580'; g.fillRect(x, H - 20 - r() * 14, q, 40); }
    for (const [n, low, high, tones] of [[150, 24, 40, ['#3d4a2c', '#46512f']], [190, 12, 26, ['#2f3d24', '#38472a', '#4c5530']]])
      for (let k = 0; k < n; k++) { const q = 5 + r() * 9; blob(r() * W, H - low - r() * (high - low) + q * 0.4, q, tones[r() * tones.length | 0]); }
    g.fillStyle = '#2d3a22'; g.fillRect(0, H - 14, W, 14);
  }, { repeat: [1, 1] });
  const pos = [], uv = [], index = [], cx = -400, cz = 700;
  for (const [rx, rz, tall, waves] of [[2350, 3400, 15, 3], [3000, 4300, 19, 5], [4100, 5400, 24, 4], [5800, 7000, 30, 7]]) {
    const n = 72, base = pos.length / 3, turn = r() * 6, round = Math.PI * (rx + rz), repeats = Math.round(round / (tall * 16));
    for (let i = 0; i <= n; i++) {
      const a = i / n * 2 * Math.PI, wob = 1 + 0.045 * Math.sin(a * waves + turn), x = cx + Math.cos(a) * rx * wob, z = cz + Math.sin(a) * rz * wob;
      pos.push(x, -1, z, x, tall, z); uv.push(i / n * repeats, 0, i / n * repeats, 1);
      if (i < n) { const o = base + i * 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
  }
  const belts = new THREE.BufferGeometry();
  belts.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); belts.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); belts.setIndex(index);
  const line = new THREE.Mesh(belts, new THREE.MeshBasicMaterial({ map: trees, alphaTest: 0.5, side: THREE.DoubleSide }));
  line.name = 'tree line'; line.frustumCulled = false;
  group.add(line);
};
}
