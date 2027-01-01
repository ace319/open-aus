// Lower-level pickup, built in the same coordinates as the carousel hall.
window.AUS.inside.curbside = (plan,kit) => {
  const {box,drum,light,glazing,panel,texture,label,steel,chrome,dark,wheels}=kit;
  const {curb:c,west,north,arrivals,belts}=plan;
  const {edge,island,garage}=c;
  const pi=Math.PI, grey=0xc2bdb2, cream=0xefe9dc, navy=0x183951, yellow=0xffc342;
  const mid=(c.west+c.east)/2, span=c.east-c.west;
  const blades=new Map();
  function sign(title,x,y,z,w,yaw=0){
    if(!blades.has(title)) blades.set(title,label(title));
    panel(blades.get(title),x,y,z,w,w/4,yaw);
  }
  // Outside pavement, two crossing routes and shuttle island.
  box(mid,-.29,north-19,span+125,.27,46,0x535860);
  for(const [z,d] of [[north-4,8],[island,4],[garage+1.25,6.5]]){
    box(mid,-.14,z,span+90,.28,d,grey);
    for(let x=c.west-24;x<c.east+25;x+=2.5) box(x,.002,z,.024,.004,d,0x958f83);
    for(const dir of [-1,1]) box(mid,-.06,z+dir*d/2,span+90,.18,.09,yellow);
  }
  const crosses=(x,r=3)=>c.crossings.some(l=>Math.abs(l-x)<r);
  for(const z of [edge-3.35,edge-6.65,island-5.3,island-8.55]){
    for(let x=c.west-21;x<c.east+30;x+=6) if(!crosses(x,4.5)) box(x,-.149,z,2.9,.012,.105,cream);
  }
  for(const x of c.crossings){
    for(const z of [edge-5,island-7]){
      box(x,-.082,z,4.8,.164,10.2,0x706f6a);
      for(let i=-5;i<=5;i++) box(x,.008,z+i*.9,4.4,.013,.49,cream);
      for(const d of [-1,1]) box(x+d*2.32,.012,z,.085,.023,10,yellow);
      for(const d of [-1,1]) box(x,.022,z+d*5.19,4.76,.018,.56,yellow);
    }
    sign('↑   Red Garage',x,3.49,island,4,pi);
    for(const d of [-1,1])box(x+d*1.7,4.45,island,.045,1.1,.045,steel);
  }
  // Deck overhead, expansion joints, soffit lights and A–M meeting posts.
  box(mid,5.05,north-10,span+38,.68,20.2,0xa69c90);
  box(mid,5.5,north-20,span+38,1.5,.32,0xc6b69f);
  box(mid,6.34,north-20,span+38,.09,.36,steel);
  for(let x=c.west-12;x<c.east+14;x+=4.5){
    box(x,4.58,north-10,.36,.31,20.2,grey);
    for(const z of [-63.7,-70.8,-76]) light(x+2.25,4.67,z,2.7,.09,.38);
  }
  for(const {x,z,letter} of c.posts){
    const tile=texture(256,256,(g,w,h)=>{
      g.fillStyle='#f2f6f5';g.fillRect(0,0,w,h);g.fillStyle='#14539c';g.fillRect(6,6,w-12,h-12);
      g.textAlign='center';g.fillStyle='white';g.font='bold 186px Arial';g.fillText(letter,w/2,194);
    });
    box(x,2.35,z,.91,4.7,.91,grey);
    box(x,.29,z,1.02,.58,1.02,0x746d67);
    for(let k=0;k<4;k++){
      const yaw=k*pi/2;
      panel(tile,x+.465*Math.sin(yaw),2.72,z+.465*Math.cos(yaw),.91,.91,yaw);
    }
    if('BEHKM'.includes(letter)){
      box(x,2.35,island,.7,4.7,.7,grey);
      sign(letter==='M'?'CapMetro  ↑':'Parking shuttles',x,3,island+.38,3.7);
    }
  }
  for(const {x,z} of c.stops){
    drum(x,.47,z,.136,.94,steel);drum(x,.87,z,.139,.092,yellow);drum(x,.06,z,.18,.12,dark);
  }
  for(const x of [-548,-470,-445,-401]){
    const z=edge+2;
    for(const dx of [-1.5,1.5]) box(x+dx,.23,z,.095,.46,.64,steel);
    for(let i=0;i<5;i++){
      box(x,.46,z+i*.124-.24,3.8,.06,.104,0x92502c);
      box(x,.59+i*.108,z+.3,3.8,.088,.056,0x92502c);
    }
  }
  // Continuous glazed frontage. The clear gap in each portal is also
  // the only way through this wall in the collision grid.
  box((west+arrivals.exit)/2,4.46,north,arrivals.exit-west,1.06,.25,steel);
  box((west+c.west)/2,2.5,north,west-c.west,5,.32,grey);
  box((plan.east+arrivals.exit)/2,2.5,north,plan.east-arrivals.exit,5,.12,grey);
  for(let x=west+1;x<arrivals.exit;x+=2){
    const d=Math.abs(x-c.nearest(c.doors,x));
    if(d<2) continue;
    box(x-1,2,north,.105,4,.16,dark);
    glazing.push([x,1.99,north,1.98,3.91,.08,0xc2e0ee]);
    for(const y of [1.03,2.88]) box(x,y,north,2,.082,.11,steel);
  }
  for(const x of c.doors){
    for(const d of [-1,1]){
      box(x+d*2,1.99,north,.18,4,.24,steel);
      box(x+d*1.94,1.41,north,.055,2.82,.25,yellow);
    }
    box(x,3.36,north,4.4,1.13,.41,dark);
    sign('↑  Passenger pickup',x,3.36,north+.22,4.2);
    sign('Baggage Claim',x,3.36,north-.22,4.2,pi);
    box(x,.009,north,3.91,.012,1.66,0x424d57);
    for(let j=-3;j<=3;j++) box(x,.018,north+j*.221,3.91,.008,.018,steel);
  }
  // Counters in front of 3 and 5, oversized bags and the west service desk.
  for(const {x,z} of c.desks){
    box(x,.55,z,3.12,1.1,1.15,0x885333);
    box(x,.55,z+.58,2.85,.76,.032,navy);
    box(x,1.12,z,3.23,.095,1.28,cream);
    box(x+.7,1.36,z,.55,.37,.1,dark);
    for(const d of [-1,1]){
      sign('Information',x,2.68,z+.08*d,2.9,d>0?0:pi);
      box(x+d*1.1,3.74,z,.04,1.4,.04,steel);
    }
  }
  box(-523.95,1.3,-46,1.91,2.6,7.8,navy);
  sign('Lost & Found',-522.97,2,-46,4.7,pi/2);
  box(-470,.58,-32.85,6,1.16,1.62,steel);
  sign('Oversized baggage',-470,2.65,-32.99,5,pi);

  // Garage openings, stair towers and red spandrels across the roadway.
  box(mid,6,garage-6,span+58,12,.8,0x3b4246);
  for(let level=0;level<5;level++){
    const y=level*3.15;
    box(mid,y,garage-4,span+58,.34,6,grey);
    if(level) box(mid,y+.48,garage-1,span+58,.87,.23,0xb04935);
    for(let x=c.west-15;x<c.east+20;x+=8.8){
      box(x,y+1.57,garage-1.55,.66,3.16,.74,grey);
      light(x+4,y+2.91,garage-3.7,2,.08,.21);
    }
  }
  for(const x of c.crossings){
    for(const dx of [-5,5]){
      box(x+dx,6.8,garage-1.05,3.86,13.6,.92,navy);
      for(let i=0;i<4;i++) box(x+dx,i*3.2+2,garage-.56,3.75,2.68,.15,0x63879b);
    }
    sign('RED GARAGE',x,4.75,garage-.4,6.1);
    sign('Rental cars  ↑',x,2.48,garage-.4,3.75);
  }
  // Parked pickups stay out of both crossings and all walking routes.
  function vehicle(x,z,color,bus=false){
    const length=bus?9.8:4.6,roof=bus?3.12:1.57,w=bus?2.45:1.89;
    box(x,.67,z,length,.82,w,color);
    box(x,roof-.06,z,bus?length:3,.12,w*.95,color);
    box(x,roof/2+.48,z,bus?length-.08:3,roof-.98,w*.92,0x253746);
    for(const side of [-1,1]){
      for(const d of [-1,1]){
        const ax=x+d*length*.315,az=z+side*w*.5;
        wheels.push([ax,.24,az,.39,.39,.23,0x252830]);
        wheels.push([ax,.24,az+side*.13,.215,.215,.055,steel]);
        box(x+d*length*.5,.77,z+side*.62,.075,.2,.32,d>0?0xc43125:0xffedbb);
      }
      for(let j=0;j<=(bus?8:2);j++) box(x+(j/(bus?8:2)-.5)*(bus?9.7:3),roof/2+.48,z+side*w*.46,.088,roof-.96,.08,color);
    }
    if(!bus){
      for(const d of [-1,1]){
        box(x+d*1.65,1.26,z,.063,.72,1.71,0x355066,pi/2,d*.52);
        box(x+d*2.31,.42,z,.08,.09,1.84,steel);
        box(x+d*2.32,.6,z,.06,.18,.37,cream);
        for(const side of [-1,1]) box(x+d*.55,.91,z+side*.96,.23,.044,.035,steel);
      }
    }
    if(bus){
      box(x,1.43,z,9.8,.72,w,color);
      sign('Airport Parking',x,1.44,z+w/2+.02,2.64);
    }
  }
  for(const [i,x] of [-535,-518,-477,-451,-432,-397].entries())
    vehicle(x,edge-1.8,[0x52596b,0xeee8d8,0xa0492c,0x31557f,0xcac8c2,0x45464b][i]);
  vehicle(-462,island-3.85,0x145283,true);
  vehicle(-389,island-3.85,0x337768,true);
};
