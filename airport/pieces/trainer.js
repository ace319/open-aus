// The retired freighter on the closed strip west of the terminal. Its
// position and heading are estimated from the overhead view of the two
// diagonal stubs. It belongs to the airfield, never to a flight or gate.
(() => {
  const AUS = window.AUS;
  const x = -1303, z = -268, heading = 134;
  const purple = '#62517f';

  // The cargo conversion has a large port door, no passenger window rows
  // and traces of the old paint. The exact extent of fading is illustrative.
  const paint = {
    label: 'Retired FedEx freighter', base: '#e5e3dc', cowl: '#c5c4bf', belly: '#aaa9a5',
    dorsal: purple, stab: '#c4c4c3',
    fin(p) {
      p.fill(purple);
      p.polyN('#74668b', [[0.68,0],[1,0],[1,1],[0.68,1]]);
      p.polyN('#aeaeb2', [[0,0],[0.035,0],[0.075,1],[0,1]]);
    },
    body(p) {
      for (const side of [-1,1]) {
        p.below(side, () => -1.05, 0, 36, '#c1c1bb');
        p.region(side, [[32,2],[36,-2],[44,-2],[44,2]], purple);
        p.region(side, [[11.2,1.06],[18.6,1.06],[18.6,-0.64],[11.2,-0.64]], '#edece7');
      }
      const {g,W,H} = p, rand = AUS.util.rand(487);
      g.fillStyle = 'rgba(95,82,66,0.055)';
      for (let i=0;i<2600;i++) g.fillRect(rand()*W,rand()*H,1+rand()*6,rand()*24);
      p.onSide(-1,6.1,0,(c)=>{
        c.beginPath(); c.roundRect(0,-0.73,3.5,2.17,0.18);
        c.fillStyle='#d8d8d3'; c.fill();
        c.lineWidth=0.038; c.strokeStyle='#767675'; c.stroke();
        c.fillStyle='#757577';
        for(let i=0;i<6;i++) c.fillRect(0.27+i*0.56,-0.62,0.16,0.07);
      });
    },
    titles(p) {
      for(const side of [-1,1]) p.text(side,30.3,0.21,'N487FE',0.29,'#68676d',{step:0.25});
    }
  };

  function airframe(boeing) {
    // Reuse the Boeing nose and windshield. Stations are metres aft of
    // the nose. The high stabilizer projects beyond the centre exhaust.
    const nose = key => boeing.body[key].filter(([s])=>s<=8);
    return {
      name:'Boeing 727-200F', registration:'N487FE', length:43.5, origin:23.34, ground:-3.26,
      liveries:{retired:paint}, cockpit:boeing.cockpit,
      body:{
        top:[...nose('top'),[9,1.98],[31,1.98],[35,1.86],[39,1.48],[42,1.12],[43.5,0.94]],
        bottom:[...nose('bottom'),[9,-2],[29,-2],[32,-1.83],[37,-0.95],[41,-0.33],[43.5,-0.11]],
        half:[...nose('half'),[9,1.88],[30,1.88],[34,1.77],[39,1.23],[42,0.71],[43.5,0.53]]
      },
      doors:[[4.35,0.8,-0.59,1.22],[31.55,0.76,-0.52,1.22]],
      joints:[1.2,5.6,10,14,18,22,26,30,34,38,41],
      wing:{stations:[
        {z:0,s:17.1,c:9.6,t:0.14,y:-1.32},
        {z:1.88,s:18.2,c:8.38,t:0.13,y:-1.22},
        {z:6.1,s:21.1,c:5.36,t:0.11,y:-0.93},
        {z:12,s:25.2,c:3.1,t:0.1,y:-0.53},
        {z:16.46,s:28.35,c:1.57,t:0.09,y:-0.2}
      ]},
      wingPaint:{base:'#bbbcb9',boxTo:0.95,wingletFrom:1},
      canoes:[[3.1,3.2],[5.8,2.7],[9.6,2.2],[12.1,1.8]],
      fairing:{s:23.4,y:-1.52,scale:[5.6,0.74,2.15]},
      fin:[
        {z:0,s:36.7,c:6.3,t:0.15,y:0.71,roll:90,camber:0},
        {z:0,s:37.7,c:5.52,t:0.12,y:2.57,roll:90,camber:0},
        {z:0,s:41.69,c:2.43,t:0.1,y:7.4,roll:90,camber:0}
      ],
      stabilizer:[
        {z:0,s:39.89,c:4.45,t:0.095,y:7.07,camber:0},
        {z:3.4,s:42.59,c:2.86,t:0.09,y:7.07,camber:0},
        {z:6.45,s:45.3,c:1.38,t:0.09,y:7.07,camber:0}
      ],
      engines:[
        {s:36.5,y:0.52,z:2.91,d:1.44,len:4.7,core:false,
          pylon:{at:[0.3,-0.1,-0.98],size:[3.38,0.26,1.65]}},
        {s:38.58,y:2.06,z:0,d:1.42,len:3.5,core:false,mirror:false,pylon:null}
      ],
      gear:[
        {s:4.23,z:0,top:-1.65,r:0.38,w:0.22,gap:0.19,strut:0.085},
        {s:23.53,z:2.86,top:-1.18,r:0.57,w:0.4,gap:0.4,strut:0.14}
      ]
    };
  }

  function build({THREE,kit,group,lite,software}) {
    const spec=airframe(window.FLEET.b738);
    const plane=window.Aircraft.build(THREE,spec,'retired',{
      detail:lite?0.28:0.6,merge:!software,software,externalLights:true
    }).group;
    plane.name='N487FE';
    plane.rotation.y=(90-heading)*Math.PI/180;
    plane.position.set(x,kit.y(kit.LAYER.pavement)-spec.ground,z);
    group.add(plane);

    // The long, narrow side nacelles end in recessed, unlit exhausts.
    const metal=new THREE.MeshStandardMaterial({color:0x646267,roughness:0.75});
    const dark=new THREE.MeshStandardMaterial({color:0x19191d,roughness:1});
    const nozzle=new THREE.CylinderGeometry(0.62,0.5,0.79,24,1,true);
    nozzle.rotateZ(-Math.PI/2);
    const cap=new THREE.CircleGeometry(0.51,24);
    cap.rotateY(-Math.PI/2);
    for(const side of [-1,1]){
      const aft=spec.origin-38.5;
      kit.mesh(nozzle,metal,plane).position.set(aft,0.52,side*2.91);
      kit.mesh(cap,dark,plane).position.set(aft-0.39,0.52,side*2.91);
    }
    const block=new THREE.BoxGeometry(0.24,0.16,0.76);
    const rubber=new THREE.MeshStandardMaterial({color:0x997327,roughness:1});
    for(const leg of spec.gear) for(const wheel of leg.z ? [-leg.z,leg.z] : [0]) {
      for(const sign of [-1,1]) kit.mesh(block,rubber,plane).position.set(
        spec.origin-leg.s+sign*(leg.r*0.68+0.11),spec.ground+0.08,wheel);
    }
    const strip=AUS.closedStrip.axis;
    const layer=kit.LAYER.paint, yellow=kit.surface('#dcb974',layer);
    const dx=(strip[1][0]-strip[0][0])/(strip[1][1]-strip[0][1]);
    for (const [cz,r] of [[-560,7],[-224,7],[-103,11],[54,8]]) {
      const cx=strip[0][0]+(cz-strip[0][1])*dx;
      for (const sign of [-1,1]) group.add(kit.ribbon([[cx-r,cz-sign*r],[cx+r,cz+sign*r]],2.1,layer,yellow));
    }
  }

  AUS.trainer = {
    x,z,heading,build,airframe,
    view:{
      get pos() {
        const scale=Math.max(1,1.14*(window.innerHeight/window.innerWidth || 1));
        return [x+65*scale,5+14*scale,z-14*scale];
      },
      at:[x,5,z],fov:36
    }
  };
})();
