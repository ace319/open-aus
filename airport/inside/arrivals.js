// Passenger-side views of the upper lobby and the international arrivals hall.
// Fixture locations come from the same plan used for walking and routing.
window.AUS.inside.arrivals = function (plan, kit) {
  const {box,drum,light,glazing,panel,texture,label,glass,ceiling,steel,chrome,dark}=kit;
  const {west,east,north,south,gallery,arrivals:a}=plan;
  const {back,height:deck}=gallery;
  const pi=Math.PI, white=0xecebe5, black=0x242a31, ochre=0xbd773d;
  const center=(north+south)/2, lobbyZ=(south+back)/2;
  const paintGlass=(...p)=>glazing.push([...p,0xffffff]);
  function plate(text,bg='#173861',ink='#fff',size=72){
    return texture(768,172,(c,w,h)=>{
      c.fillStyle=bg; c.fillRect(0,0,w,h);
      c.textAlign='center';c.textBaseline='middle';c.fillStyle=ink;
      c.font='bold '+size+'px Arial';c.fillText(text,w/2,h/2+4,w-48);
    });
  }
  function blade(text,x,y,z,w,yaw,roof,reverse) {
    box(x,y,z,w+.08,w/4+.08,.12,dark,yaw);
    panel(label(text),x+.071*Math.sin(yaw),y,z+.071*Math.cos(yaw),w,w/4,yaw);
    if(reverse) panel(label(reverse),x-.071*Math.sin(yaw),y,z-.071*Math.cos(yaw),w,w/4,yaw+pi);
    const bottom=y+w/8;
    for(const sign of [-1,1]){
      box(x+sign*w*.37*Math.cos(yaw),(roof+bottom)/2,z-sign*w*.37*Math.sin(yaw),.033,roof-bottom,.033,dark);
    }
  }
  // Original landscape panels and abstract washes suggest the two different
  // art programs without baking external images into the viewer.
  const landscape=texture(2048,256,(c,w,h)=>{
    c.fillStyle='#b8d7df';c.fillRect(0,0,w,h);
    c.fillStyle='#ffe6a9';c.beginPath();c.arc(460,73,39,0,pi*2);c.fill();
    ['#7996a3','#55737b','#546458','#b37645','#694731'].forEach((color,i)=>{
      c.fillStyle=color;c.beginPath();c.moveTo(0,h);
      for(let x=0;x<=w;x+=4) c.lineTo(x,94+33*i+26*Math.sin(x*.008+i*1.5)+17*Math.cos(x*.026+i)+5*Math.sin(x*.075));
      c.lineTo(w,h);c.fill();
    });
    c.fillStyle='#ffefc395';
    for(let i=0;i<70;i++) c.fillRect(500+Math.cos(i*.4)*i*2,141+i,30+28*Math.sin(i),1);
  });
  const mural=texture(2048,256,(c,w,h)=>{
    c.fillStyle='#3d5573';c.fillRect(0,0,w,h);
    for(let i=0;i<300;i++){
      const x=i*179%w,y=i*71%h;
      const grad=c.createRadialGradient(x,y,1,x,y,50+i%86);
      grad.addColorStop(0,['#6ba5b3ab','#13386fbc','#eee7cd97','#1f889d9a','#4e42728c','#f7bb5362'][i%6]);
      grad.addColorStop(1,'#d9f7ff00');c.fillStyle=grad;c.fillRect(x-140,y-140,280,280);
    }
    for(let i=0;i<21;i++){
      c.strokeStyle=i%2?'#e4eeed80':'#e7af5670';c.lineWidth=1+i%4;
      c.beginPath();c.ellipse(i*117,150*Math.sin(i*2)+123,190,48,.6*Math.cos(i),0,pi*2);c.stroke();
    }
  });
  const floor=texture(512,512,(c,w,h)=>{
    c.fillStyle='#d5d0c4';c.fillRect(0,0,w,h);
    let seed=311;
    for(let i=0;i<33000;i++){
      seed=seed*16807%2147483647;
      c.fillStyle=i%2?'#fff7e380':'#615f5e4a';
      c.fillRect(seed%w,Math.floor(seed/w)%h,1.35,1.2);
    }
    for(let i=0;i<w;i+=64){
      c.fillStyle='#655b5244';c.fillRect(i,0,.9,h);c.fillRect(0,i,w,.9);
      const r=c.createLinearGradient(i,0,i+64,0);
      r.addColorStop(0,'#ffffff00');r.addColorStop(.5,'#fffdf147');r.addColorStop(1,'#ffffff00');
      c.fillStyle=r;c.fillRect(i,0,64,h);
    }
  });
  for(let x=west+5;x<east;x+=10){
    panel(floor,x,deck+.004,lobbyZ,10,back-south).rotation.x=-pi/2;
    if(x>a.entrance) for(const dz of [-7,7]) panel(floor,x,.002,center+dz,10,14).rotation.x=-pi/2;
    for(const dz of [-5.8,5.8]){
      box(x,deck+.011,lobbyZ+dz,10,.01,.22,0x555d67);
      box(x,deck+.013,lobbyZ+dz+.21,10,.01,.055,ochre);
    }
    for(let j=0;j<3;j++) light(x+j*3-3,ceiling-.035,lobbyZ+3,.24,.08,.25);
    box(x,ceiling-.13,lobbyZ-3,9.96,.2,2.45,0xc7c8c6);
    light(x,ceiling-.24,lobbyZ-3,9.68,.035,2.16);
  }
  // The public ticket lobby wraps around the open overlook.
  const kioskScreen=plate('Check in     ›','#176895');
  const counterScreen=plate('Bag drop','#145481');
  const carriers=['American','Delta','Southwest','Southwest','United','Alaska','International'];
  const paint=['#335889','#1c3155','#304992','#304992','#154483','#1d5265','#234e64'];
  a.counters.forEach(({x,z,w},i)=>{
    box(x,deck+3,back,20,6,.22,0x726960);
    box(x,deck+3.45,back-1,20,1.42,.35,ochre);
    panel(landscape,x,deck+4.95,back-1.16,20,1.68,pi);
    for(let dx=-10;dx<=10;dx+=2.5) box(x+dx,deck+4.2,back-1.2,.065,3.2,.09,chrome);
    box(x,deck+2.65,back-1.04,20,.15,1.64,white);
    light(x,deck+2.556,back-1.69,19.55,.036,.115);
    panel(plate(carriers[i],paint[i]),x,deck+2,back-.13,12.9,.96,pi);
    box(x,deck+.53,z,w,1.05,1.2,steel);
    box(x,deck+1.075,z,w+.12,.07,1.32,dark);
    for(const dx of [-5,-2.5,0,2.5,5]){
      box(x+dx,deck+1.28,z,.085,.42,.1,black);
      box(x+dx,deck+1.49,z,.72,.41,.12,black);
      panel(counterScreen,x+dx,deck+1.49,z-.066,.66,.28,pi);
      box(x+dx,deck+.5,z-.62,1.3,.97,.066,0x39485a);
      box(x+dx,deck+.12,z-.68,1.28,.14,.17,steel);
    }
    // Glazed divisions, aluminum frames and a clear cross-aisle by the rails.
    for(const dx of [-8.5,8.5]){
      box(x+dx,deck+1.32,back-1.08,2.85,2.54,.18,0x819aa5);
      box(x+dx,deck+1.32,back-1.21,.07,2.64,.12,chrome);
      box(x+dx,deck+1.09,back-1.21,2.85,.085,.12,chrome);
    }
  });
  for(const {x,z} of a.kiosks){
    box(x,deck+.055,z,.67,.11,.69,dark);
    box(x,deck+.64,z,.49,1.13,.48,steel);
    box(x,deck+1.34,z,.6,.5,.25,black,0,-.18);
    panel(kioskScreen,x,deck+1.318,z-.14,.54,.37,pi).rotation.set(.18,pi,0,'YXZ');
    box(x,deck+.99,z-.255,.35,.065,.06,black);
    light(x,deck+.956,z-.28,.26,.015,.021);
  }
  for(const {x,z} of a.benches){
    for(const dx of [-1.68,-.84,0,.84,1.68]){
      box(x+dx,deck+.45,z,.785,.105,.62,0x364e60);
      box(x+dx,deck+.76,z-.31,.785,.63,.09,0x384c5c,0,-.09);
      box(x+dx+.41,deck+.625,z,.043,.065,.52,chrome);
    }
    for(const dx of [-1.6,1.6]) box(x+dx,deck+.2,z,.13,.4,.56,steel);
  }
  for(const bank of gallery.banks.slice(0,3)){
    blade('←   Baggage Claim',bank-4,deck+3.03,lobbyZ-1,4.7,-pi/2,ceiling,'Ticketing   ↑');
    blade('Baggage Claim   →',bank+4,deck+3.03,lobbyZ-1,4.7,pi/2,ceiling,'Ticketing   ↑');
  }

  // International arrivals overlook a separate inspection room.
  const span=east-a.entrance, cx=(a.entrance+east)/2;
  box(cx,deck+3,back,span,6,.16,0xaaa195);
  panel(mural,cx,deck+3.1,back-.1,span,3.4,pi);
  panel(plate('International Arrivals'),cx,deck+2.4,back-.18,7,1.42,pi);
  const low=6.35;
  box(-351,low+.1,center,27.9,.2,28,white);
  for(let i=0;i<8;i++){
    const z=north+1.8+i*3.5;
    box(-331,ceiling-.26,z,12,.53,.24,0x505354);
    light(-331,ceiling-.535,z,11.95,.044,.15);
    for(let j=0;j<8;j++) {
      const x=-363.5+j*3.5;
      box(x,low-.017,z,.54,.054,.56,0x979a97);
      light(x,low-.055,z,.44,.042,.46);
    }
  }
  box(-337.1,(ceiling+low)/2,center,.18,ceiling-low,28,white);
  box(east,ceiling/2,center,.17,ceiling,28,0xb79d79);
  for(let i=0;i<18;i++){
    const x=a.entrance+1.1+2.2*i;
    panel(glass,x,2.92,north+.14,2.16,5.84);
    box(x-1.1,3.06,north+.25,.16,6.12,.34,steel);
    box(x,2.24,north+.23,2.18,.095,.16,chrome);
    box(x,1.2,north+.24,2.14,.14,.08,white);
  }
  // Keep the wall and artwork below the comb plates at the landing.
  box(cx,(deck-.1)/2,south-.09,span,deck-.1,.14,steel);
  panel(mural,cx,deck-1.13,south-.19,span,1.9,pi);
  box(a.entrance+.02,3.12,north+1.65,.32,6.25,3.3,0xde9729);
  for(const {x,z} of a.pillars){
    drum(x,low/2,z,.41,low,0x57626b);
    drum(x,.12,z,.455,.24,chrome);
    drum(x,low-.075,z,.58,.14,black);
  }
  for(const {x,z,w} of a.queues){
    box(x,.91,z,w,.075,.044,black);
    for(let j=0;j<=6;j++){
      const u=x-w/2+j*w/6;
      drum(u,.026,z,.19,.052,black);
      drum(u,.51,z,.034,1,black);
      drum(u,.96,z,.061,.13,black);
    }
  }
  a.checkpoints.forEach(({x,z,w,d},i)=>{
    box(x,.54,z,w,1.08,d,0xe2e2dc);
    box(x,.11,z,w+.04,.22,d+.04,0x69727b);
    box(x,1.09,z,w+.13,.084,d+.09,0x38434c);
    paintGlass(x+.87,1.62,z,.044,1.07,d);
    for(const dir of [-1,1]){
      box(x+.87,1.78,z+dir*1.06,.087,1.5,.075,steel);
      paintGlass(x,1.63,z+dir*1.06,1.68,1.04,.05);
      box(x,1.46,z+dir*1.06,1.72,.06,.075,chrome);
    }
    box(x+.87,2.53,z,.14,.76,1.98,black);
    panel(plate('Passport Control     '+(i+1),'#1368b0'),x+.95,2.53,z,1.88,.65,pi/2);
    panel(plate(String(i+1),'#e9e9e4','#132338',139),x+1.14,.65,z,1.4,.46,pi/2);
    box(x+.13,1.4,z,.12,.54,.86,dark);
    box(x+.61,1.16,z+.65,.42,.12,.5,black);
    box(x+.72,1.56,z-.71,.14,.85,.14,dark);
    box(x+.8,1.9,z-.71,.12,.16,.2,black);
  });
  blade('Passport Control',-343,3.55,center,4.6,pi/2,low);

  // Folding dividers frame the international claim and the public exit.
  function portal(x,z,front,reverse){
    for(const [lo,hi] of [[north,z-2],[z+2,south]]){
      box(x,ceiling/2,(lo+hi)/2,.22,ceiling,hi-lo,white);
      for(let j=lo+.5;j<hi;j+=1.8) box(x,2,j,.28,4,.044,steel);
    }
    box(x,(ceiling+3.2)/2,z,.22,ceiling-3.2,4,white);
    box(x,deck+3,lobbyZ,.2,6,back-south,0xbeb6a7);
    for(const dir of [-1,1]){
      box(x,1.6,z+dir*2,.36,3.2,.16,chrome);
      for(let k=0;k<4;k++) box(x,1.54,z+dir*(1.86-k*.076),.28,3.08,.07,k%2?white:steel);
    }
    box(x,3.14,z,.37,.13,4.22,steel);
    panel(label(front),x+.14,3.78,z,3.8,.93,pi/2);
    panel(label(reverse),x-.14,3.78,z,3.8,.93,-pi/2);
  }
  portal(a.entrance,center,'Baggage Claim   8','Passport Control');
  portal(a.exit,-56,'Exit to Arrivals','International Arrivals');
  panel(mural,a.entrance+.19,4.91,center,27.9,1.62,pi/2);
  box(-375,5.9,center,20,.27,28,0xd8d9d6);
  for(let i=0;i<8;i++){
    const z=north+1.75+i*3.5;
    box(-375,5.67,z,20,.22,.16,steel);
    light(-375,5.54,z,18,.06,.118);
  }
  box(-375,2.9,north+.1,20,5.8,.2,white);
  box(-375,3.94,south-.26,20,.15,.17,steel);
  panel(plate('Oversized baggage   ·   8'),-380,2.58,south-.3,4.6,.99,pi);
  for(const x of [a.entrance,a.exit]){
    for(const dir of [-1,1]){
      const z=dir<0?-51:-37;
      box(x,4.94,z,.33,1.58,6.92,steel);
      for(let i=-1;i<=1;i++) box(x,4.95,z+i*2.28,.39,1.45,2.21,0x738695);
    }
  }
  panel(plate('International Arrivals'),-375,3.2,north+.25,8,1.32);
  for(const dx of [-1,1]) box(-375+dx,4.8,-49,.06,1.8,.06,black);
  box(-375,3.56,-49,3.45,1.22,.15,black);
  panel(label('International',8),-375,3.56,-49.09,3.36,1.12,pi);
  panel(label('International',8),-375,3.56,-48.91,3.36,1.12);
  blade('←   Exit to Arrivals',-369,3.22,-55,4.5,0,5.8);
};
