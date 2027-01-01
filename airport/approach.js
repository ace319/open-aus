// The diagram and the full scene use the same world-space path. The eye turns
// west along the gates while the line of sight leads it into the bend.
(() => {
  function fly(camera, target, route, t) {
    const {from, at, home, endAt} = route;
    const u = 1 - t, bow = 2 * t * u;
    camera.position.lerpVectors(from, home, t);
    camera.position.x += 125 * bow;
    camera.position.y -= 19 * bow;
    camera.position.z -= 102 * bow;
    target.lerpVectors(at, endAt, t);
    target.x += 96 * bow;
    target.z -= 38 * bow;
    camera.lookAt(target);
    camera.rotateZ(-0.068 * Math.sin(Math.PI * t) ** 2);
  }

  if (typeof window !== 'undefined') {
    window.AUS.flyApproach = fly;
    return;
  }

  // The lightweight scene runs independently while the main thread assembles
  // aircraft, pavement and markings. Draw all the diagram meshes in one batch.
  async function prepare({canvas, meshes, route, solar, width, height, fov}) {
    const T = await import('../vendor/three-r160/three.module.min.js');
    const renderer = new T.WebGLRenderer({canvas, antialias:true, alpha:false});
    renderer.setSize(width, height, false);
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(fov, width/height, 1, 30000);
    const target = new T.Vector3();
    for (const key in route) route[key] = new T.Vector3(...route[key]);
    const size = meshes.reduce((n,m) => n + (m.index ? m.index.length : m.xyz.length/3), 0);
    const positions = new Float32Array(size*3), colors = new Float32Array(size*3);
    const point = new T.Vector3(), matrix = new T.Matrix4(), normal = new T.Vector3();
    const sun = solar ? new T.Vector3(solar.x,solar.y,solar.z) : new T.Vector3(-0.8, 0.65, 0.38).normalize();
    const day = solar ? T.MathUtils.smoothstep(solar.elevation,-8,9) : 1;
    const direct = solar ? T.MathUtils.smoothstep(solar.elevation,-0.8,12) : 1;
    const warm = solar ? T.MathUtils.smoothstep(solar.elevation,-10,-1)*(1-T.MathUtils.smoothstep(solar.elevation,3,22)) : 1;
    const horizon = new T.Color(0x293752).lerp(new T.Color(0xcfdff1),day).lerp(new T.Color(0xffdfbf),warm);
    const high = new T.Color(0x071329).lerp(new T.Color(0x589adc),day).lerp(new T.Color(0x88799e),warm);
    let offset = 0;
    for (const {xyz, index, rgb, transform, normals} of meshes) {
      matrix.fromArray(transform);
      const count = index ? index.length : xyz.length/3;
      for (let n=0; n<count; n++) {
        const j = (index ? index[n] : n)*3;
        point.fromArray(xyz,j).applyMatrix4(matrix).toArray(positions,offset);
        const light = 0.14 + day*0.44 + direct*(normals ? 0.72*Math.max(0,normal.fromArray(normals,j).transformDirection(matrix).dot(sun)) : 0.42);
        for (let i=0;i<3;i++) colors[offset++] = rgb[i]*light;
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(positions, 3));
    geo.setAttribute('color', new T.BufferAttribute(colors, 3));
    const mat = new T.MeshBasicMaterial({vertexColors:true, side:T.DoubleSide});
    scene.add(new T.Mesh(geo, mat));
    // Keep the sky fixed to the horizon through the bank.
    const sky = new T.Mesh(new T.SphereGeometry(19000, 32, 20), new T.ShaderMaterial({
      side:T.BackSide, depthWrite:false,
      uniforms:{horizon:{value:horizon}, high:{value:high}},
      vertexShader: `varying vec3 ray;
        void main() { ray = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec3 ray;
        uniform vec3 horizon, high;
        void main() {
          vec3 r = normalize(ray);
          float h = max(0.,r.y);
          gl_FragColor = vec4(mix(horizon,high,1.-exp(-3.9*h)),1.);
          #include <colorspace_fragment>
        }`
    }));
    sky.renderOrder = -1;
    scene.add(sky);
    scene.fog = new T.FogExp2(horizon, 0.00035);
    let previous, t = 0, ready = false, running = false, next = 0, velocity = 0.00031;
    const frames = [];
    function draw(now) {
      if (!running) return;
      if (now - previous < 12) return requestAnimationFrame(draw);
      const dt = Math.min(50, now - previous);
      previous = now;
      // Move continuously while details arrive. Keep the last turn in reserve.
      const speed = ready ? 0.00025 + 0.00065 * (1 - t) : 0.00031 * (1 - t / 0.90);
      velocity += (speed - velocity) * (1 - Math.exp(-dt / 280));
      t = Math.min(0.90, t + dt * velocity);
      fly(camera, target, route, t);
      renderer.render(scene, camera);
      frames.push(performance.timeOrigin + performance.now());
      if (t >= 0.90 && ready) {
        running = false;
        postMessage({type:'turn', t, frames});
        return;
      }
      if (now >= next) {
        postMessage({type:'pose', t});
        next = now + 60;
      }
      requestAnimationFrame(draw);
    }
    self.onmessage = ({data}) => {
      if (data === 'ready') {
        ready = true;
        if (!running) velocity = 0.00055;
      }
      if (data.t !== undefined && !running) {
        fly(camera, target, route, data.t);
        renderer.render(scene, camera);
      }
      if (data === 'start' && !running) {
        running = true;
        previous = performance.now();
        requestAnimationFrame(draw);
      }
    };
    fly(camera, target, route, 0);
    renderer.render(scene, camera);
    postMessage({type:'prepared'});
  }
  self.onmessage = ({data}) => prepare(data).catch(e => postMessage({type:'failed', error:String(e)}));
})();
