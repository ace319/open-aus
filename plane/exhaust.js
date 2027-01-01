// Jet exhaust refracts the background. Copy only the patch behind a nearby
// nozzle, after opaque geometry has drawn, and keep the scene's depth test.
(() => {
  const clamp = x => Math.max(0, Math.min(1, x));

  // Reports do not include thrust. The simulation also supplies an engine
  // startup/shutdown envelope, including the seven seconds after docking.
  function thrust(plane) {
    const { pose, parked, flight } = plane;
    if (!pose || parked || flight?.row?.inferredGate) return 0;
    const { phase = '', engine = 1, speed = 0 } = pose;
    if (!engine || (flight?.gate && !pose.height && speed < 1.3)) return 0;
    let power;
    if (/^(Takeoff roll|Rotating)/.test(phase)) power = 0.76 + 0.24 * clamp(speed / 38);
    else if (/^Climbing/.test(phase)) power = 0.94 - 0.35 * clamp((pose.height || 0) / 1200);
    else if (/^Cleared for takeoff/.test(phase)) power = 0.52;
    else if (/^Ground roll/.test(phase)) power = flight?.direction === 'departure' ? 0.85 : 0.4;
    else if (/^Landing roll/.test(phase)) {
      // Target doors also divert the hot core stream. Fan reversers leave
      // the core flowing aft while redirecting the cooler bypass air.
      const diverted = plane.reverseRig?.kind === 'target' ? 1 : 0.5;
      power = (0.23 + 0.32 * clamp(speed / 60)) * (1 - diverted * (plane.reverse || 0));
    }
    else if (/^(Airborne|Final approach|Landing)/.test(phase)) power = 0.38;
    else if (/^(Taxiing|Exiting|Lining up|Holding|Starting engines|Tug disconnect|Connecting jet bridge|Parking at Gate)/.test(phase))
      power = 0.18 + 0.11 * clamp(speed / 10);
    else return 0;
    return power * clamp(engine);
  }

  const vertexShader = `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec3 plume;
    varying float facing;
    void main() {
      plume = position;
      vec4 mv = modelViewMatrix * vec4(position, 1.);
      facing = dot(normalize(normalMatrix * normal), normalize(-mv.xyz));
      gl_Position = projectionMatrix * mv;
      #include <logdepthbuf_vertex>
    }`;
  const fragmentShader = `
    #include <logdepthbuf_pars_fragment>
    uniform sampler2D background;
    uniform vec4 tile;
    uniform float seconds, strength;
    varying vec3 plume;
    varying float facing;
    vec2 hash(vec2 p) {
      vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
      q += dot(q, q.yzx + 33.33);
      return fract((q.xx + q.yz) * q.zy) * 2. - 1.;
    }
    vec2 noise(vec2 p) {
      vec2 a = floor(p), f = fract(p);
      f = f*f*(3.-2.*f);
      return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),
                 mix(hash(a+vec2(0,1)),hash(a+1.),f.x), f.y);
    }
    void main() {
      #include <logdepthbuf_fragment>
      vec2 px = gl_FragCoord.xy - tile.xy;
      vec2 edge = min(px, tile.zw-px);
      float mask = smoothstep(1., 12., min(edge.x,edge.y)) * smoothstep(0.,.52,facing);
      if (mask <= 0.) discard;
      float along = -plume.x;
      // Vary the speed through plume length so throttle changes never jump time.
      float flow = seconds * 6.;
      vec2 p = vec2(along * 10. - flow, plume.y*3. + plume.z*2. - seconds*.65);
      vec2 ripple = noise(p) + .48*noise(p*2.4 + vec2(-flow*.35,seconds));
      vec2 shift = ripple * mask * strength * (1. - smoothstep(.12, 1., along));
      // Framebuffer samples already have the display colour conversion.
      gl_FragColor = texture2D(background, (px + shift) / tile.zw);
    }`;

  function create(T, scene, renderer, lite) {
    const pool = [], tiles = new Map(), size = new T.Vector2();
    const center = new T.Vector3(), bounds = new T.Sphere(), view = new T.Matrix4(), frustum = new T.Frustum();
    const max = lite ? 2 : 6;
    let geometry, used = 0;
    function makePlume() {
      if (!geometry) {
        geometry = new T.SphereGeometry(1, 16, 10);
        const pos = geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const t = (1 - pos.getX(i)) * 0.5, r = 0.54 + t;
          pos.setXYZ(i, -t, pos.getY(i)*r, pos.getZ(i)*r);
        }
        geometry.computeVertexNormals();
      }
      const uniforms = {
        background: {value:null}, tile: {value:new T.Vector4()},
        seconds: {value:0}, strength: {value:0}
      };
      const material = new T.ShaderMaterial({vertexShader, fragmentShader, uniforms,
        transparent:true, depthWrite:false, toneMapped:false});
      const mesh = new T.Mesh(geometry, material);
      mesh.name = 'Engine heat shimmer';
      mesh.raycast = () => {};
      mesh.onBeforeRender = () => {
        renderer.copyFramebufferToTexture(uniforms.tile.value, uniforms.background.value);
      };
      scene.add(mesh);
      return mesh;
    }
    function nozzle(plane, e, side, power, now, camera) {
      const diameter = e.d || 2.14;
      const length = diameter * (2.4 + 4.8*power), radius = diameter * (0.37 + 0.32*power);
      // The engine station is inside the cowl. Begin at the core nozzle.
      const rear = plane.spec.origin - e.s - (e.len || 3.25) * (e.core === false ? 0.63 : 0.85);
      const world = plane.group.matrixWorld;
      center.set(rear - length*0.5, e.y, e.z*side).applyMatrix4(world);
      bounds.center.copy(center);
      bounds.radius = length*0.55;
      if (!frustum.intersectsSphere(bounds)) return;
      const depth = -center.applyMatrix4(camera.matrixWorldInverse).z;
      if (depth <= 0) return;
      const pixels = diameter * size.y * camera.projectionMatrix.elements[5] * 0.5 / depth;
      const strength = Math.min(6, pixels*0.085) * power * clamp((pixels-5)/10);
      if (strength < 0.1) return;
      const span = pixels * length / diameter;
      // Keep a bounded set of scratch textures even through continuous resizes.
      const limit = Math.min(size.x, size.y, lite ? 256 : 512);
      if (limit < 128) return;
      const extent = limit >= 512 && span > 220 ? 512 : limit >= 256 && span > 100 ? 256 : 128;
      // At very close range prioritize the nozzle over the faint end of the plume.
      const offset = Math.min(length*0.5, extent*0.4*diameter/pixels);
      center.set(rear-offset, e.y, e.z*side).applyMatrix4(world).project(camera);
      if (!tiles.has(extent)) {
        const texture = new T.FramebufferTexture(extent, extent);
        texture.minFilter = texture.magFilter = T.LinearFilter;
        tiles.set(extent, texture);
      }
      const mesh = pool[used] ??= makePlume();
      used++;
      mesh.visible = true;
      mesh.position.set(rear, e.y, e.z*side).applyMatrix4(world);
      mesh.quaternion.setFromRotationMatrix(world);
      mesh.scale.set(length, radius, radius);
      const u = mesh.material.uniforms;
      const start = (at,n) => Math.max(0, Math.min(n-extent, Math.round((at+1)*n/2 - extent/2)));
      u.tile.value.set(start(center.x,size.x),start(center.y,size.y),extent,extent);
      u.background.value = tiles.get(extent);
      u.strength.value = strength;
      u.seconds.value = now/1000 + side*17;
    }
    return (planes, camera, now, preview = false) => {
      used = 0;
      if (planes.length && camera.isPerspectiveCamera) {
        renderer.getDrawingBufferSize(size);
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        for (const plane of planes) {
          if (used >= max) break;
          if (!plane.group.visible || !plane.spec?.engines?.length) continue;
          const power = preview ? 0.85 : thrust(plane);
          if (!power) continue;
          plane.group.updateWorldMatrix(true, false);
          for (const e of plane.spec.engines) {
            if (used >= max) break;
            nozzle(plane, e, 1, power, now, camera);
            if (e.mirror !== false && used < max) nozzle(plane, e, -1, power, now, camera);
          }
        }
      }
      for (let i = used; i < pool.length; i++) pool[i].visible = false;
    };
  }
  window.Aircraft.exhaust = { create, thrust };
})();
