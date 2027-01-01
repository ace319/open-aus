// Simplified, original vector markings. Draw on the same UVs as the regular
// fleet so changing paint never changes the doors, seating or landing gear.
(() => {
  const fleet=window.FLEET;
  const white='#fafbfc', red='#ce182b', blue='#183c8b', navy='#082857', gold='#ffbf18', green='#006d50';
  const tau=Math.PI*2;
  function oval(x,y,w,h=w,n=36){
    return Array.from({length:n},(_,i)=>[x+w*Math.cos(i*tau/n),y+h*Math.sin(i*tau/n)]);
  }
  function star(x,y,r,w=r){
    return Array.from({length:10},(_,i)=>{
      const t=i*tau/10,k=i%2?0.39:1;
      return [x+Math.sin(t)*w*k,y+Math.cos(t)*r*k];
    });
  }
  function brushes(p,side){
    const L=p.L;
    const poly=(color,pts)=>p.region(side,pts,color);
    const rect=(c,x,y,w,h)=>poly(c,[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
    const disk=(c,x,y,w,h)=>poly(c,oval(x,y,w,h));
    const title=(c,x,y,s,h,w,opts={})=>p.text(side,x,y,s,h,c,{span:w,weight:800,...opts});
    const below=(color,height)=>p.below(side,height,0,L,color);
    const gradient=(a,b,...colors)=>{
      const fill=p.g.createLinearGradient(p.sx(a),0,p.sx(b),0);
      colors.forEach((c,i)=>fill.addColorStop(i/(colors.length-1),c));
      return fill;
    };
    return {L,poly,rect,disk,title,below,gradient};
  }
  function install(type,carrier,key,label,base,draw,options={}){
    const paints=fleet[type].liveries, usual=paints[carrier];
    paints[key]={...usual,carrier,label,base,belly:base,...options,
      body(p){for(const side of [-1,1]) draw(brushes(p,side),p,side);},
      titles:options.titles
    };
  }
  // These markings belong to the painted airframe, never to a flight number.
  const saffron='#ffa305', scarlet='#c20d2b', cobalt='#153da6', midnight='#071633';
  function southwest(key,label,registration,base,draw,options={}){
    const {type='b738',cowl=base,patriotic=false,ink=white,aftInk=ink,outline=white}=options;
    install(type,'southwest',key,label+' One',base,draw,{
      cowl,dorsal:patriotic?midnight:cobalt,winglet:patriotic?midnight:'#afb9c4',
      fin:p=>heartTail(p,patriotic),
      titles(p){
        for(const side of [-1,1]){
          p.text(side,2.56,-0.42,label+' One',0.155,ink,{span:1.46,weight:600});
          p.text(side,p.L-7.97,0.86,registration,0.28,aftInk,{span:1.53,weight:700});
          p.text(side,p.L-6.64,1.48,registration.match(/\d+/)[0],0.105,aftInk,{span:0.48});
          // Small three-colour heart aft of the forward entry door.
          p.onSide(side,5.94,0.95,g=>{
            g.save();
            g.beginPath();g.moveTo(0,-0.115);
            g.bezierCurveTo(-0.27,0.05,-0.095,0.18,0,0.076);
            g.bezierCurveTo(0.095,0.18,0.27,0.05,0,-0.115);
            g.closePath();g.strokeStyle=white;g.lineWidth=0.024;g.stroke();g.clip();
            g.rotate(-0.38);
            for(const [color,v] of [[cobalt,-0.18],[white,-0.034],[scarlet,-0.019],[white,0.073],[saffron,0.088]]){
              g.fillStyle=color;g.fillRect(-0.2,v,0.4,0.38);
            }
            g.restore();
          });
          const {rect}=brushes(p,side);
          for(const [s,w,lo,hi] of p.spec.doors){
            const g=p.g, a=p.vy(side,s+w/2,lo), b=p.vy(side,s+w/2,hi);
            g.save();g.strokeStyle=outline;g.lineWidth=Math.max(1.25,p.sx(0.045));
            g.beginPath();g.roundRect(p.sx(s),Math.min(a,b),p.sx(w),Math.abs(a-b),p.sx(0.09));
            g.stroke();g.restore();
            rect('#53505a',s,lo-0.07,w,0.065);
            rect('#847571',s+w*0.27,0.32,w*0.46,0.065);
          }
        }
      }
    });
  }
  function heartTail(p,patriotic){
    p.fill(patriotic?midnight:cobalt);
    // Swept silver separators on the Heart tail, above a deep blue base.
    const band=(color,start,end,bow)=>{
      const edge=Array.from({length:33},(_,i)=>{
        const u=i/32;
        return [u,Math.min(1,start+(end-start)*u-bow*u*(1-u))];
      });
      p.polyN(color,[...edge,[1,1],[0,1]]);
    };
    band('#dce2e9',0.20,0.53,0.10);
    band(patriotic?white:'#e31838',0.216,0.56,0.10);
    band('#dce2e9',0.30,0.975,0.12);
    band(patriotic?scarlet:saffron,0.32,1.055,0.12);
    // The flag's canton faces the nose on both sides.
    const stripe=(color,u0,u1,v0,v1)=>{
      const point=(u,v)=>[31.39+u+v*0.35,2.11+v];
      p.poly(color,[point(u0,v0),point(u1,v0),point(u1,v1),point(u0,v1)],fleet.b738.fin);
    };
    stripe(white,0,0.56,0,0.325);
    for(let i=0;i<13;i+=2) stripe(scarlet,0,0.56,i*0.025,(i+1)*0.025);
    stripe(navy,0,0.23,0.15,0.325);
    finText(p,'Southwest',white,3.62,0.68,3.94,0.70);
  }
  function finText(p,label,color,center,baseline,span,height,font='900 100px "Helvetica Neue", Arial, sans-serif',angle=0){
    const g=p.g;
    g.save();g.font=font;
    g.textAlign='center';g.textBaseline='alphabetic';g.fillStyle=color;
    // Fit each glyph to the local taper so the name reads horizontally
    // on both sides of the fin, including near the trailing edge.
    const widths=Array.from(label,c=>g.measureText(c).width);
    const scale=span/widths.reduce((a,b)=>a+b,0);
    for(const side of [-1,1]){
      let offset=-span/2;
      widths.forEach((w,i)=>{
        const along=-side*(offset+w*scale/2);
        const project=(a,b)=>p.project(side,center+a*Math.cos(angle)-b*Math.sin(angle),
          baseline+a*Math.sin(angle)+b*Math.cos(angle));
        const [x,y]=project(along,0);
        const [dx,dy]=project(along-side*0.08,0);
        const [ux,uy]=project(along,height);
        g.save();g.transform((dx-x)*scale/0.08,(dy-y)*scale/0.08,(x-ux)/72,(y-uy)/72,x,y);
        g.fillText(label[i],0,0);g.restore();
        offset+=w*scale;
      });
    }
    g.restore();
  }

  // N8655D, Boston, July 2025. The Zia is on the forward cabin, with
  // the two longer rays ending just short of the doors at either end.
  southwest('new-mexico','New Mexico','N8655D',saffron,({poly,disk})=>{
    const x=10.42, y=-0.04;
    for(const i of [-1.5,-0.5,0.5,1.5]){
      const long=Math.abs(i)<1;
      for(const dir of [-1,1]){
        const end=dir*(long?4.92:4.00);
        const at=u=>y+0.46*i+0.105*u;
        // Round the ends in side elevation before projecting onto the skin.
        poly(scarlet,[[x,at(0)-0.166],[x+end,at(end)-0.166],
          [x+end,at(end)+0.166],[x,at(0)+0.166]]);
        disk(scarlet,x+end,at(end),0.18,0.166);
        const ray=(v,w)=>[x+i*0.625+w-0.135*v,y+v];
        poly(scarlet,[ray(0,-0.235),ray(dir*2.2,-0.235),
          ray(dir*2.2,0.235),ray(0,0.235)]);
      }
    }
    disk(scarlet,x,y,1.86,1.23);
    disk(saffron,x,y,1.425,0.925);
  },{ink:'#a7212c'});

  // Draw the flags in side elevation. Aft sweeps lift the design over the tail cone.
  function sweep(poly,color,x,slope,bow=0){
    const edge=Array.from({length:21},(_,i)=>{
      const y=i/4-2.5;
      return [x+slope*y+bow*y*y,y];
    });
    poly(color,[...edge,[44,2.5],[44,-2.5]]);
  }
  southwest('lone-star','Lone Star','N8660A','#002a6a',({poly})=>{
    sweep(poly,white,13.2,-1.15);
    poly('#dc132d',[[10.325,2.5],[40,2.5],[40,-2.5],[34,-1.9],[30,-0.55],[22,0.03],[13.2,0]]);
    poly(white,star(8.83,0.18,2.04,3.74).map(([x,y])=>[x-0.7*y,y+0.038*(x-8)]));
  },{cowl:'#093691',aftInk:navy});
  southwest('colorado','Colorado','N8690A','#172b71',({below,poly,disk})=>{
    below(white,x=>0.82-0.94*Math.exp(-x/5)+2*(x/38)**6);
    below('#172b71',x=>-0.94+1.8*(x/38)**5);
    const arc=(r,h)=>Array.from({length:51},(_,i)=>{
      const a=0.39+(tau-0.78)*i/50;
      return [7.24+r*Math.cos(a),0.02+h*Math.sin(a)];
    });
    poly('#d01632',arc(3.52,2.23).concat(arc(1.88,1.19).reverse()));
    disk('#ffaf00',7.24,0.02,1.93,1.23);
  },{aftInk:navy});
  southwest('arizona','Arizona','N955WN','#072375',({poly,gradient})=>{
    // Thirteen alternating rays converge on the copper star, just aft of L1.
    const ends=[[0,0.3],[0,1.3],[1.8,2.2],[4.5,2.2],[6.6,2.2],[9,2.2],[13,2.2],
      [22,2.2],[33,2.1],[33,1.15],[33,0.3],[33,-0.5],[33,-1.36],[30,-2.3]];
    for(let i=0;i<13;i++)poly(i%2?'#ffba00':'#de1528',[[6.2,0.32],ends[i],ends[i+1]]);
    poly(gradient(4,9,'#bb5522','#ffb776','#d86a25'),star(6.2,0.18,1.75,2.84));
  },{type:'b737'});
  southwest('tennessee','Tennessee','N8555Z','#e5102e',({poly,disk})=>{
    sweep(poly,white,31.6,-1.1,-0.24);
    sweep(poly,cobalt,32.05,-1.1,-0.24);
    disk(white,10.69,0,3.9,2.17);
    disk('#163c9e',10.69,0,3.59,2.01);
    for(let i=0;i<3;i++){
      const a=0.3+i*tau/3;
      poly(white,star(0,0,0.81).map(([x,y])=>[
        10.69+1.79*((y+1.02)*Math.cos(a)-x*Math.sin(a)),
        (y+1.02)*Math.sin(a)+x*Math.cos(a)]));
    }
  });
  southwest('maryland','Maryland','N214WN',white,({poly,disk,rect,L})=>{
    // A counterchanged cross bottony forward and the Calvert chevrons aft.
    const x=8.24;
    rect(red,0,-2.3,x,2.3);rect(red,x,0,10,2.3);
    for(const d of [-1,1]){
      const c=d>0?white:red, other=d>0?red:white;
      for(const [ink,k] of [[c,1],[other,-1]]){
        rect(ink,x,0,d*4.73,k*0.2);
        rect(ink,x,0,k*0.43,d*1.27);
        disk(ink,x+d*4.48,k*0.37,0.52,0.23);
        disk(ink,x+k*0.81,d*1.14,0.44,0.24);
        for(const [a,b,w,h] of [[d*4.79,0,d*0.73,k*0.22],[0,d*1.3,k*0.48,d*0.36]]){
          poly(ink,[[x+a,b],...Array.from({length:11},(_,i)=>[x+a+w*Math.cos(i*tau/40),b+h*Math.sin(i*tau/40)])]);
        }
      }
    }
    sweep(poly,'#ffc20a',16,-1);
    for(let i=0;i<6;i++){
      const x=16+i*3,y=1.8-0.63*i;
      const pt=(dx,h)=>[Math.min(L,x+dx-h),h];
      poly('#121117',[pt(0,y),pt(3,y-0.63),pt(3,i%2?-2.4:2.4),pt(0,i%2?-2.4:2.4)]);
    }
  },{type:'b737',cowl:white,aftInk:midnight});
  southwest('california','California','N8653A',white,({below,poly,disk,title})=>{
    below('#d81024',s=>-2.23+3.65*(1-Math.exp(-Math.max(0,s-22)/6.7)));
    poly('#c60a27',star(6.66,0.24,1.20,1.57));
    disk('#00764e',17.65,-1.13,6.92,0.27);
    for(let i=0;i<30;i++){
      const x=11.8+i*0.39;
      poly('#368348',[[x,-1.18],[x-0.15,-0.75-0.2*Math.cos(i*4)],[x+0.28,-1.2]]);
    }
    const shadow='#491916',brown='#8b391b',fur='#c8711a';
    // Hind legs, shoulder hump, ears and the turned-down muzzle.
    poly(shadow,[[12.9,0.51],[14,0.94],[16,1.42],[18,1.08],[21,1.32],[22.6,0.82],[23,0],
      [22.45,-0.35],[22.7,-1.05],[21.4,-1.11],[21.88,-0.7],[20.4,-0.25],[19.75,-0.99],
      [18.65,-1.06],[19.35,-0.25],[16,-0.26],[15.42,-1.15],[14.35,-1.15],[14.96,-0.57],
      [14.69,-0.19],[13.84,-0.52],[13.57,-0.37],[12.68,-0.76],[11.94,-0.7],[11.79,-0.48],[12.33,-0.13],[12.4,0.35]]);
    poly(brown,[[12,-0.59],[12.55,0.34],[14.2,0.66],[15.9,1.34],[18,0.94],[21.3,1.19],
      [22.59,0.68],[22.4,-0.16],[22.1,-0.67],[20.1,0.04],[19.75,-0.19],[16.1,-0.05],[15.16,-0.65],[15.4,0.14],[13.7,-0.2]]);
    poly(fur,[[12.43,-0.46],[12.78,0.3],[14.17,0.55],[15.93,1.23],[18.05,0.83],[21.12,1.09],
      [21.88,0.76],[20.58,0.26],[20.94,0.77],[19.92,0.35],[18.94,0.73],[18.72,0.18],[16.6,0.6],
      [16.17,0.05],[15.64,0.66],[15.1,0.16],[14.42,0.38],[14,-0.09],[13.02,0.12]]);
    for(const x of [12.9,13.74]){disk(shadow,x,0.54,0.25,0.18);disk(fur,x,0.57,0.12,0.1);}
    disk(midnight,12.02,-0.48,0.2,0.09);disk(midnight,12.87,-0.02,0.095,0.06);
    title(shadow,17.62,-1.59,'CALIFORNIA REPUBLIC',0.23,9.9,{font:'Georgia'});
  },{ink:navy,outline:'#8292a1',cowl:'#008254'});

  southwest('florida','Florida','N9019R',white,({poly,disk,rect,title})=>{
    for(const d of [-1,1])poly('#cb162b',[[0,3.48*d],[0,1.86*d],[26.5,-3.48*d],[26.5,-1.86*d]]);
    const x=13.2,umber='#74251a';
    for(const [c,r,h] of [[umber,6.57,3.08],[gold,6.43,2.98],[umber,5.21,2.51],['#bbe4ec',5.04,2.42]])disk(c,x,0,r,h);
    for(const d of [-1,1])for(let i=-4;i<=4;i++){
      const t=i*0.16;
      disk(umber,x+d*5.81*Math.cos(t),2.73*Math.sin(t),0.27,0.11);
      disk(gold,x+d*5.81*Math.cos(t),2.73*Math.sin(t),0.12,0.06);
    }
    disk('#ff7415',13.9,0.4,1.18,0.87);
    for(let i=0;i<10;i++)poly('#ffac18',[[13.9,0.31],[10.9+i*0.65,1.86],[11.1+i*0.65,1.86]]);
    rect('#189aaa',8.23,-0.72,9.83,0.8);
    for(let i=0;i<16;i++)disk('#9de3d6',8.72+i*0.58,-0.37+0.18*Math.sin(i*8),0.39,0.033);
    poly('#14663e',[[8.2,0.36],[12,-0.39],[15.9,-0.79],[18,-0.32],[17,-1.85],[9.8,-1.9]]);
    poly(umber,[[14.48,0.28],[17.78,0.28],[17.14,-0.15],[15,-0.15]]);
    rect(white,15,0.31,2.1,0.44);rect(umber,15.5,0.7,0.24,0.69);rect(umber,16.59,0.7,0.24,0.69);
    poly('#703618',[[9,-0.85],[9.86,1.19],[10.11,1.24],[9.44,-0.85]]);
    for(let i=-3;i<=3;i++)poly(green,[[9.96,1.28],[10+0.53*i,1.81-0.08*i*i],[10+0.48*i,1.41-0.13*i*i]]);
    disk('#703018',11.17,1.08,0.35,0.26);
    poly(red,[[10.84,0.94],[11.4,0.96],[12.83,0.49],[11.67,0.5],[11.67,0],[10.68,0]]);
    poly('#243983',[[10.68,0],[11.67,0],[12.25,-1.42],[10.42,-1.42]]);
    title(white,13.5,-1.43,'IN GOD WE TRUST',0.21,4.91,{font:'Georgia'});
  },{type:'b38m',ink:navy,outline:'#8292a1',cowl:green});
  southwest('nevada','Nevada','N8646B','#063d9f',({poly,disk,title})=>{
    // Sagebrush, yellow blossoms, and a folded Battle Born scroll.
    for(const d of [-1,1])for(let i=0;i<14;i++){
      const a=i*0.101, x=9.8+d*3.43*Math.sin(a),y=0.64-1.97*Math.cos(a);
      for(const k of [-1,1])poly(k>0?'#80bf63':'#459362',[[x,y],[x+d*0.45,y+0.13],
        [x+d*(0.27+k*0.53),y+0.42],[x-d*0.15,y+0.11]]);
      if(i>8)for(let j=0;j<4;j++)disk('#ffdb1f',x+0.23*Math.cos(j*4),y+0.37+0.14*Math.sin(j*4),0.09,0.066);
    }
    poly(white,star(9.77,0.4,1.34,2.08));
    title('#ffe134',9.75,-0.98,'NEVADA',0.34,3,{font:'Georgia'});
    poly('#ffb410',[[14,0.95],[16.93,0.7],[16.2,0.31],[17.2,0.06],[14.72,-0.16]]);
    poly('#ffdf26',[[8.41,2.04],[11.23,1.51],[12.18,0.72],[14.15,0.59],[15.55,-0.58],
      [14.56,1.23],[12.13,1.46],[10.51,2.13]]);
    title(navy,13.17,0.88,'BATTLE BORN',0.18,1.89);
  });
  southwest('missouri','Missouri','N280WN',white,({poly,disk,below,title})=>{
    below('#112983',s=>-0.99+1.6*(s/32)**5);
    poly(red,[[0,-0.19],[5.7,0.99],[23,1.24],[29,2.4],[0,2.4]]);
    const x=12.54;
    disk('#132e7a',x,0,6.25,2.7);disk(white,x,0,5.05,2.21);
    for(let i=0;i<24;i++)poly(white,star(x+5.66*Math.cos(i*tau/24),2.43*Math.sin(i*tau/24),0.205,0.34));
    for(const d of [-1,1]){
      const bear=(color,pts)=>poly(color,pts.map(([a,b])=>[x+d*a,b]));
      bear('#42231d',[[1.83,1.24],[2.43,1.72],[3.42,1.59],[3.88,0.98],[4.37,0.43],[4.68,-0.87],
        [3.87,-1.31],[2.15,-1.31],[2.57,-0.95],[3.32,-0.72],[2.93,0.37],[1.48,0.53],[1.41,0.8],[2.27,0.9]]);
      bear('#885441',[[2.29,1.29],[2.71,1.61],[3.4,1.38],[3.32,0.9],[4.08,0.26],[4.26,-0.71],
        [3.61,-0.94],[3.23,0.59],[1.84,0.73],[2.89,0.89]]);
      disk(midnight,x+d*2.61,1.29,0.09,0.07);
    }
    disk(midnight,x,-0.1,2.31,1.35);disk(gold,x,-0.1,2.18,1.26);disk('#133876',x,-0.1,1.75,1);
    disk(white,x+0.58,-0.1,1.09,0.89);poly(red,star(x+0.6,-0.08,0.58,0.92));
    disk(white,x-0.83,0.23,0.48,0.33);disk('#133876',x-0.72,0.36,0.46,0.31);
    title(white,x,-1.5,'MDCCCXX',0.17,2.7);
  },{type:'b737',cowl:blue,aftInk:navy});

  southwest('illinois','Illinois','N8619F',white,({poly,disk,rect})=>{
    const dark='#36171a';
    disk('#ffa41b',28.3,0,2.39,1.4);
    for(let i=0;i<16;i++)poly('#de6317',[[27.5,0],[27.9+3.1*Math.cos(i*0.39),1.72*Math.sin(i*0.39)],
      [27.9+2.72*Math.cos(i*0.39+0.12),1.72*Math.sin(i*0.39+0.12)]]);
    disk(dark,18,0,12.2,1.8);
    for(let i=0;i<9;i++){
      const y=1.63-i*0.36;
      poly(i%2?'#89312b':'#642124',[[10,y-0.51],[22,y-0.36],[29-i*0.49,y+0.17],[22,y-0.11],[10,y]]);
    }
    poly(white,[[4,0.52],[5.4,1.12],[8.6,1.34],[11.27,1.02],[9.54,0.55],[11.6,0.21],
      [9.63,0.04],[10.21,-0.51],[8.11,-0.12],[8.36,-0.8],[5.08,-0.35]]);
    poly(dark,[[5.23,0.66],[7.81,0.86],[6.81,0.57],[5.96,0.43]]);
    disk(gold,6.1,0.57,0.2,0.12);disk(midnight,6.11,0.57,0.085);
    poly('#de541a',[[5.48,0.49],[3.13,0.18],[2.89,-0.28],[3.54,-0.03],[5.89,-0.24],[4.86,0.07]]);
    for(const [w,h,c] of [[3.19,1.85,gold],[2.99,1.68,white]])poly(c,[[15-w,h*0.7],[15+w,h],[15+w*0.84,-0.57],[15,-h],[15-w*0.84,-0.57]]);
    for(let i=-3;i<=3;i++){
      const x=15+i*0.72;
      rect(red,x-0.18,-1.55+Math.abs(i)*0.31,0.36,1.96-Math.abs(i)*0.31);
    }
    poly(blue,[[12.09,1.12],[17.88,1.58],[17.76,0.58],[12.24,0.11]]);
    for(let i=0;i<13;i++)poly(white,star(12.64+i*0.39,0.48+i*0.032+i%2*0.37,0.14,0.2));
  },{ink:navy,outline:'#8292a1',cowl:'#622324'});
  southwest('louisiana','Louisiana','N8977G','#102c72',({poly,disk,title})=>{
    for(const d of [-1,1])for(let i=0;i<9;i++){
      const tip=13+d*(12.8-0.86*i), y=1.9-i*0.34;
      poly('#8595ad',[[13,0.69],[tip,y],[tip-d*0.57,y-0.51],[13,-1.22]]);
      poly('#fff9ed',[[13,0.69],[tip,y],[tip-d*0.72,y-0.37],[13,-1.22]]);
    }
    for(let i=0;i<6;i++)for(const d of [-1,1]){
      const y=1.25-0.31*i;
      poly('#a5aabe',[[13+d*3.4,y-0.39],[13+d*(10.65-i*0.58),y],[13+d*7,y-0.29]]);
    }
    disk(white,13,0,3.51,1.34);
    disk('#0d2449',9.86,0.7,1.64,1.71);disk(white,10.38,1.18,1.05,0.64);
    poly('#f8ab09',[[9.34,1.37],[10.49,0.87],[12.02,-0.52],[11.26,0.55]]);
    disk(midnight,10.14,1.32,0.12);
    disk('#ad6826',13.42,-0.94,3.44,0.51);
    for(let i=0;i<19;i++){
      const x=10.43+i*0.31;
      poly(i%2?'#713715':'#e59a22',[[x,-0.97],[x+0.44,-0.68],[x+0.85,-1.1]]);
    }
    for(let i=-1;i<=1;i++){
      const x=13.44+1.54*i;
      disk('#96a4ba',x,-0.41,0.79,0.57);disk(white,x,-0.45,0.61,0.51);
      poly('#de6a13',[[x-0.51,-0.22],[x-1.1,0.56],[x,-0.17]]);
      disk(midnight,x-0.2,-0.15,0.07);
    }
    poly(white,[[20,1.73],[31.27,1.46],[30.9,0.51],[19.92,0.78]]);
    title(navy,25.71,0.95,'UNION  JUSTICE  CONFIDENCE',0.32,9.64,{font:'Georgia'});
  },{type:'b38m',cowl:white,aftInk:navy});

  southwest('triple-crown','Triple Crown','N8681M','#3256bf',({poly,gradient})=>{
    for(let i=0;i<5;i++){
      const x=9+i*0.44;
      poly(i%2?'#ffe49a':'#d91b26',[[8.7,0],[x+0.27,1.49],[x+1.03,2.12],[x+1.58,2.12],[x+0.58,1.49],[9.23,0]]);
    }
    const heart=Array.from({length:64},(_,i)=>{
      const a=tau*i/64;
      return [8.77+1.74*Math.sin(a)**3+0.51*Math.cos(a),0.18+0.074*(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))];
    });
    poly(midnight,heart);
    poly(gradient(7,10,'#ba071d','#ff3030','#a4061c'),heart.map(([x,y])=>[8.77+0.92*(x-8.77),y*0.89]));
    for(const [c,k] of [[midnight,0.09],[gold,0]])poly(c,[[8.14-k,-0.83],[8.56+k,-0.83],[9.47+k,0.59],[9.03-k,0.59],[8.37-k,0.37],[8.44-k,0.17],[8.8-k,0.25]]);
  });
  function flag({poly,below},liberty){
    const bend=x=>0.18*Math.sin(x*0.94)+0.15*Math.sin(x*0.4)+1.32*(x/38)**6;
    for(let i=0;i<7;i++)below(i%2?white:'#d60930',x=>2.5-i*0.72+bend(x+i*0.42));
    const end=liberty?13.26:14.06;
    poly(midnight,[[0,-2.5],[end+3.12,-2.5],[end-2.85,2.5],[0,2.5]]);
    for(let j=-2;j<=2;j++)for(let i=0;i<5;i++){
      const x=end-1.22-2.07*i-0.91*j;
      poly(white,star(x,j*0.83+0.08*Math.sin(x),0.4,0.52));
    }
  }
  southwest('freedom','Freedom','N500WR',midnight,b=>flag(b,false));
  southwest('liberty','Liberty','N8719Q',midnight,b=>flag(b,true),{type:'b38m',patriotic:true});
  southwest('independence','Independence','N1776R',midnight,({below,poly,title})=>{
    const fold=x=>0.65*Math.sin((x-3)*0.2)-0.43+1.8*(x/38)**8;
    below('#cf0827',fold);below(white,x=>fold(x)-1.12);
    for(let i=0;i<13;i++)poly(white,star(13+i*1.31,1.09+0.2*Math.cos(i*0.54),0.24,0.32));
    const script={font:'"Snell Roundhand", "Brush Script MT", cursive',italic:true,weight:500};
    title(white,8.64,-0.62,'1776',1.72,6.03,{...script,italic:false});
    title(white,25.46,0.03,'Life, Liberty and the',0.5,7.49,script);
    title(white,26.3,-0.63,'Pursuit of Happiness.',0.49,7.19,script);
  },{type:'b38m',patriotic:true});

  southwest('imua','Imua','N8710M','#7778c3',({poly,rect,gradient,disk})=>{
    const ink='#130f1b';
    rect(gradient(0,33,'#9ca9ea','#515693','#cc213e','#f81b34','#fb6923','#ffbf17','#ffc83d'),0,-2.5,38,5);
    for(const [x,y,r] of [[5.74,-0.56,0.65],[6.94,0.97,0.72],[7.64,0.06,0.36]]){
      for(let i=0;i<5;i++){
        const t=i*tau/5;
        poly(ink,oval(0,0.6,0.3,0.49,16).map(([u,v])=>[x+1.26*r*(u*Math.cos(t)-v*Math.sin(t)),y+r*(v*Math.cos(t)+u*Math.sin(t))]));
      }
      disk(ink,x,y,0.16*r);
    }
    // Each block has its own motif, bounded by the same rising diagonal.
    for(const x of [8,12,16,20,24,28,32,34,36]){
      poly(ink,[[x-3.1,-2.4],[x-2.73,-2.4],[x+3.47,2.4],[x+3.1,2.4]]);
      for(let j=-2;j<=2;j++){
        const y=j*0.9,u=x+1.29*y;
        const motif=pts=>poly(ink,pts.map(([a,b])=>[u+a+1.29*b,y+b]));
        if(x<=12){
          for(const k of [1,3]){
            const curl=Array.from({length:21},(_,i)=>{
              const a=i*0.35,r=1-i/25;
              return [k+0.81*r*Math.cos(a),0.48*r*Math.sin(a)];
            });
            motif([...curl,...curl.reverse().map(([a,b])=>[k+(a-k)*0.53,b*0.52])]);
          }
        }else if(x<=20){
          for(const k of [0,2])motif([[k,-0.45],[k+2,-0.45],[k+0.42,0.45]]);
        }else if(x===24){
          motif([[0,0.39],[1,-0.04],[2,0.39],[2,-0.08],[1,-0.44],[0,-0.08]]);
          motif([[2,0.39],[3,-0.04],[4,0.39],[4,-0.08],[3,-0.44],[2,-0.08]]);
        }else if(x===28){
          for(const k of [1,3])motif([[k-0.89,0],[k,0.43],[k+0.89,0],[k,-0.43]]);
        }else motif([[0,0.45],[0.81,0.45],[2,-0.45],[1.19,-0.45]]);
      }
    }
  },{type:'b38m',cowl:'#a41931'});

  // The airline lettering must read left to right on either face of the swept fin.
  const silver='#c0c9d0';
  install('b738','american','twa','TWA retro',white,({below,title,poly})=>{
    below('#ac1429',x=>0.14+2.26*(x/38)**7);
    below(white,x=>-0.39+0.11*Math.cos(x/5)+2.41*(x/38)**7);
    below('#c41329',x=>-0.48+0.11*Math.cos(x/5)+2.41*(x/38)**7);
    below(white,x=>-0.76+2.4*(x/38)**7);
    title('#657789',9.1,0.76,'American',0.71,5.87,{weight:500});
    poly('#168dba',[[5.02,1.47],[5.49,1.47],[5.99,1.04],[5.38,1.04]]);
    poly(red,[[5.38,1.04],[5.91,1.04],[5.61,0.57],[5.09,0.57]]);
    title(navy,30,0.82,'N915NN',0.23,1.55);
  },{cowl:white,dorsal:white,winglet:white,fin(p){
    p.fill(white);
    p.polyN('#c60826',[[0.06,0.13],[1,0.13],[1,0.81],[0.06,0.81]]);
    finText(p,'TWA',white,4.85,2.96,2.47,1.1,'italic 900 100px Arial, sans-serif');
    p.leadingEdge(silver);
  }});
  install('b738','american','astrojet','AstroJet retro',silver,({poly,rect,title})=>{
    const dark='#121e3e';
    poly(dark,[[0,0.6],[3.41,0.6],[2.78,-0.04],[0,-0.04]]);
    for(const [c,w] of [[dark,0.14],[white,0.08],['#df1921',0]]){
      poly(c,[[1.4,-0.79],[5.21-w,-0.87-w],[5.94-w,-0.09-w],[35,-0.09-w],
        [35,0.16+w],[5.72+w,0.16+w],[5+w,-0.66+w]]);
    }
    rect(dark,3.1,-0.81,1.11,0.06);
    title(dark,3,-0.45,'ASTROJET',0.29,2.11,{italic:true});
    title(dark,13.73,0.87,'A M E R I C A N    A I R L I N E S',0.54,15.39,{weight:600});
    title(dark,30.23,0.89,'N905NN',0.25,1.61);
  },{cowl:silver,dorsal:silver,winglet:silver,fin(p){
    p.fill(silver);
    const ring=(c,r)=>p.poly(c,oval(35.17,5.04,r,r),fleet.b738.fin);
    ring(red,1.29);ring(white,1.18);ring(navy,1.05);
    p.poly(white,[[33.97,5.47],[34.89,5.21],[35.28,5.51],[35.69,5.39],[35.37,5.28],
      [36.34,5.5],[35.81,5.03],[35.32,4.91],[35.11,4.29],[34.9,4.96],[34.38,5.08]],fleet.b738.fin);
    finText(p,'AA',red,4.11,1.34,2.38,0.74);
    p.leadingEdge(white);
  }});
  install('b738','united','stars-stripes','Stars and Stripes','#073b99',({poly,title})=>{
    for(let i=0;i<7;i++){
      const x=14.49+i*0.97;
      poly(i%2?'#e51332':white,[[x,-2.24],[x+1.08,-2.24],[x+6.99,2.37],[x+5.91,2.37]]);
    }
    for(let j=-2;j<=2;j++)for(let i=0;i<6-Math.abs(j);i++){
      const x=23.81+1.01*i+0.51*(j+2)+0.21*Math.abs(j);
      poly(white,star(x,0.52*j,0.21,0.25));
    }
    title(white,11.19,0.12,'U N I T E D',1.08,10.38,{weight:900});
    title(white,30.98,-0.35,'N78285',0.23,1.49);
  },{cowl:'#063c9b',dorsal:'#063c9b',winglet:'#063c9b'});

  // Retain Alaska's standard script, tail portrait and green trim.
  const deep='#071f35',ice='#9edce2';
  const alaska=fleet.b39m.liveries.alaska;
  const kraken=({poly,title,gradient,L},p,side)=>{
    const point=(x,y)=>[23.99-side*x,y];
    sweep(poly,gradient(13,25,'#effbfe','#97d7ef','#0376a7'),15.3,-1);
    sweep(poly,gradient(22,32,deep,'#142a55','#007fbb'),21.62,-0.92);
    poly('#ee163b',[[20.07,1.87],[21.87,1.87],[24,-0.49],[22.37,0]]);
    for(const [c,k] of [['#a6dc45',0],['#39b9eb',0.28],[deep,0.67]])
      poly(c,[[24,-2.3],[25,-0.9-k],[28,0.24-k],[31.44,2.28-k],[L,2.28],[L,-2.3]]);
    const crest=(c,pts)=>poly(c,pts.map(([x,y])=>point(x,y)));
    crest(ice,[[1.57,1.21],[0.14,1.78],[-1.37,1.35],[-1.97,0.68],[-1.62,0.11],[0.88,-0.92],
      [0.36,-1.23],[-1.54,-0.83],[-0.1,-1.68],[1.52,-1.29],[1.92,-0.48],[1.51,0.03],[-0.91,0.99],[-0.39,1.29],[0.77,0.83]]);
    crest('#388493',[[-0.4,1.59],[-1.39,1.03],[-1.32,0.61],[1.1,-0.42],[1.39,-0.93],[0.91,-1.32],
      [1.05,-0.73],[0.82,-0.58],[-1.61,0.43],[-1.66,0.91]]);
    crest('#fd213a',[[-1.68,-0.14],[-0.52,-0.48],[-1.01,-0.51],[-1.49,-0.38]]);
    title(white,33.12,-0.27,'SEATTLE KRAKEN',0.25,3.12);
    title(white,33.12,0.87,'N933AK',0.23,1.53);
  };
  fleet.b39m.liveries.kraken={...alaska,carrier:'alaska',label:'Seattle Kraken',cowlBand:ice,
    body(p){
      alaska.body(p);
      for(const side of [-1,1])kraken(brushes(p,side),p,side);
    }
  };
  // N531JL, Blue Finest. The NYPD flag wraps around the rear pressure
  // bulkhead, with its blue canton and 24 white stars on the fin.
  const finestBlue='#10358b',finestGreen='#006348';
  install('a320','jetblue','blue-finest','Blue Finest (NYPD)',finestBlue,({L,poly,rect,title})=>{
    // The forward ends of the five stripes follow one diagonal across the body.
    const edge=y=>28.13+.88*y;
    const bands=[-2.2,-1.04,-.24,.53,1.27,2.15];
    for(let i=1;i<bands.length;i++){
      const a=bands[i-1],b=bands[i];
      poly(i%2?white:finestGreen,[[edge(a),a],[L,a],[L,b],[edge(b),b]]);
    }
    title(white,9.53,.04,'jetBlue',1.36,5.86,{weight:700});
    title(white,2.9,-.57,'Blue Finest',.17,1.42,{italic:true});
    title(white,25.28,1.15,"HONORED TO SUPPORT NEW YORK'S FINEST",.15,4.64);
    title(white,26.91,.83,'N531JL',.25,1.38);
    title(white,26.79,-.03,'AIRBUS A320',.17,1.46,{italic:true});
    // Two small flags above the last cabin windows.
    for(let i=0;i<5;i++)rect(i%2?finestGreen:white,24.88,.84+i*.048,.52,.048);
    rect(navy,24.88,.936,.23,.144);
    for(let i=0;i<13;i++)rect(i%2?white:red,25.52,.84+i*.019,.55,.019);
    rect(navy,25.52,.954,.24,.133);
  },{cowl:finestBlue,cowlText:'jetblue.com',doorOutline:s=>s>28?'#414c59':white,
    dorsal:finestBlue,winglet:finestGreen,fin(p){
    p.fill(finestBlue);
    const stars=[
      [33.46,5.19],[34.56,5.19],[33.02,4.78],[34.99,4.78],
      [33.57,4.59],[34.01,4.66],[34.45,4.59],[32.78,4.25],[35.24,4.25],
      [33.21,3.75],[33.78,3.92],[34.24,3.92],[34.81,3.75],[34.01,3.48],
      [33.32,3.24],[34.70,3.24],[32.83,3.06],[35.19,3.06],
      [33.61,2.83],[34.41,2.83],[33.14,2.56],[34.88,2.56],
      [33.54,2.16],[34.48,2.16]
    ];
    for(const [s,y] of stars)p.poly(white,star(s,y+.19,.17),fleet.a320.fin);
  }});

  const jetsGreen='#004f45';
  install('a320','jetblue','jets','New York Jets',jetsGreen,({poly,title})=>{
    for(const x of [18.2,24.04])poly(white,[[x,-2.25],[x+3.72,-2.25],[x+7.29,2.25],[x+3.57,2.25]]);
    title(white,9.99,-0.17,'jetBlue',1.39,6.82,{weight:700});
    title(white,2.99,-0.62,'J E T B L U E',0.14,1.63);
    title(deep,28.5,0.82,'N746JB',0.24,1.57);
    title(deep,27.67,-0.46,'Airbus A320',0.2,1.64);
  },{cowl:jetsGreen,cowlBand:jetsGreen,dorsal:jetsGreen,winglet:jetsGreen,fin(p){
    p.fill(jetsGreen);
    for(const [c,h] of [[white,1.48],[jetsGreen,1.32]]){
      const arc=Array.from({length:41},(_,i)=>[29.73+i*0.21,h*Math.sin(i*Math.PI/40)]);
      p.poly(c,arc.map(([x,y])=>[x,4.41+y]).concat(arc.reverse().map(([x,y])=>[x,4.41-y])),fleet.a320.fin);
    }
    finText(p,'JETS',white,4.51,2.32,3.21,0.87,'italic 900 100px Arial, sans-serif');
    p.poly(white,[[32.72,4.94],[34.91,5.15],[35.81,5.46],[35.53,5.16],[36.18,4.97]],fleet.a320.fin);
  }});

  // Use the same side elevation for both Airbus fins, independent of body plugs.
  function animal(type,key,name,species,draw){
    const base=fleet[type].liveries.frontier;
    fleet[type].liveries[key]={...base,carrier:'frontier',label:name+' the '+species,
      body(p){
        base.body({...p,text(side,x,y,text,...style){
          p.text(side,x,y,text==='Klondike'?name:text==='THE POLAR BEAR'?'THE '+species.toUpperCase():text,...style);
        }});
      },
      fin(p){
        const sky=p.g.createLinearGradient(0,0,p.W,0);
        for(const [t,c] of [[0,'#dee9f3'],[0.22,'#b9d7ec'],[0.57,'#309bd5'],[1,'#0061ab']])sky.addColorStop(t,c);
        p.fill(sky);
        const ref=[{s:0,y:0,c:5.54},{s:5.2,y:6.35,c:1.97}];
        const poly=(c,pts)=>p.poly(c,pts,ref);
        const disk=(c,x,y,w,h=w)=>poly(c,oval(x,y,w,h,18));
        for(let i=0;i<9;i++)disk('rgba(255,255,255,0.24)',0.84*i,0.76+0.31*Math.sin(i*5),1,0.57);
        draw(poly,disk);
        p.leadingEdge('#cad2db');
      }
    };
  }
  const airbusFin=[{s:0,y:0,c:5.54},{s:5.2,y:6.35,c:1.97}];
  const boeingFin=[{s:0,y:0,c:5.78},{s:5.96,y:7.5,c:1.37}];
  const spotlight='#003fa0', engineRed='#d60020';
  install('a320','jetblue','spotlight','Spotlight',spotlight,({title,disk})=>{
    title(white,11.7,-.56,'jetBlue',2.05,10.35,{weight:700});
    title(white,25.1,.82,'N706JB',.25,1.5);
    for(const [x,y,r,c] of [[28.5,-1.16,1.22,navy],[31,.58,1.5,'#1677ce'],
      [33.7,-.65,1.33,'#56d1f2'],[35.9,1.27,1.55,navy]]) disk(c,x,y,r);
  },{cowl:spotlight,cowlText:'jetblue.com',doorOutline:()=>white,dorsal:spotlight,winglet:'#56d1f2',fin(p){
    p.fill(spotlight);
    for(const [x,y,r,c] of [[1.4,.4,1.26,'#1677ce'],[4.18,.54,1.36,navy],
      [3.03,3,1.27,'#56d1f2'],[5.69,2.91,1.25,'#1677ce'],[4.52,5.26,1.32,navy],
      [7.21,5.29,1.32,'#56d1f2']]) p.poly(c,oval(x,y,r),airbusFin);
  }});

  // The fire department shield crosses the fin root on Blue Bravest.
  install('a320','jetblue','blue-bravest','Blue Bravest (FDNY)',engineRed,({title,poly})=>{
    title(white,9.55,.06,'jetBlue',1.34,5.83,{weight:700});
    title(white,2.92,-.58,'Blue Bravest',.18,1.5,{italic:true});
    title(white,26.35,1.13,"HONORED TO SUPPORT NEW YORK'S BRAVEST",.16,5.22);
    title(white,27.89,.74,'N615JB',.25,1.42);
    for(const [color,d] of [[gold,0],[navy,.14]])
      poly(color,[[30.6+d,2],[36.2-d,2],[35.66-d,.5],[33.77,-1.08+d],[31.45+d,.5]]);
    title(white,33.43,.29,'FDNY',.62,2.9);
  },{cowl:engineRed,cowlText:'jetblue.com',doorOutline:()=>white,dorsal:engineRed,winglet:engineRed,fin(p){
    p.fill(engineRed);
    for(const [color,d] of [[gold,0],[navy,.14]])
      p.poly(color,[[.9+d,0],[1.32+d,1.75],[2.37+d,3.16-d],[4.38,3.95-d],
        [6.37-d,3.16-d],[5.5-d,0]],airbusFin);
    finText(p,'FIRE DEPARTMENT',white,4.31,2.52,3.47,.34);
    finText(p,'CITY OF NEW YORK',white,4.15,1.97,3.47,.27);
    p.poly(gold,star(3.92,.91,.86),airbusFin);
    p.poly(red,oval(3.92,.91,.51),airbusFin);
    p.poly(white,star(3.92,.91,.4),airbusFin);
  }});

  // N75435 commemorates the 1940s Continental scheme with a navy tail sash.
  install('b739','united','continental','Continental Retro','#fffdf4',({L,below,title,poly})=>{
    below(silver,x=>-.69+1.7*(x/L)**9);
    for(const [c,y] of [[red,.64],['#fffdf4',.56],[red,-.07],['#fffdf4',-.17]])
      below(c,x=>y+.95*(x/L)**12-.86*Math.max(0,1-x/4));
    title(navy,14.4,.83,'CONTINENTAL  AIR LINES',.56,13.81,{weight:500});
    title(navy,32.61,.83,'N75435',.26,1.69);
    for(const [c,y] of [[navy,-.81],[red,-.65]])
      poly(c,[[1.96,y],[3.22,y+.54],[2.16,y+.38],[.72,y+.54]]);
  },{cowl:'#e1e2dc',dorsal:white,winglet:white,fin(p){
    p.fill('#fffdf4');
    p.polyN(navy,[[0,.36],[1,.36],[1,.68],[0,.68]]);
    finText(p,'Continental',white,4.77,3.46,2.88,.58,'italic 700 100px Georgia, serif');
    p.leadingEdge(silver);
  }});

  const canyon='#2446b6', sunset='#f63829';
  install('b38m','southwest','canyon-blue','Canyon Blue Retro',canyon,({L,below,disk})=>{
    for(const [c,y] of [[saffron,-.36],[scarlet,-.47]])
      below(c,x=>y-.58*Math.sin(Math.PI*x/L)+2.68*(x/L)**13);
    disk(saffron,2.55,.09,.51,.34);
    disk(red,2.55,.09,.43,.26);
  },{cowl:scarlet,dorsal:canyon,winglet:canyon,doorOutline:()=>white,
    titles(p){
      for(const side of [-1,1]){
        p.text(side,2.56,-.42,'Colleen Barrett',.16,white,{span:1.52,italic:true});
        p.text(side,p.L-8,.79,'N872CB',.27,white,{span:1.55,weight:700});
      }
    },
    fin(p){
      p.fill(canyon);
      for(const [c,x,y] of [[white,1.94,7.33],[sunset,2.05,7.19],[saffron,4.4,4.2]])
        p.poly(c,[[x,0],[7.44,y],[7.44,0]],boeingFin);
      finText(p,'SOUTHWEST',gold,4.31,3.87,6.01,.74,'900 100px Arial, sans-serif',.88);
    }
  });

  function heritageTitle({title,poly,L},reg){
    title('#526574',9.2,.79,'American',.68,5.82,{weight:500});
    poly('#168dba',[[5.08,1.48],[5.56,1.48],[6.06,1.06],[5.44,1.06]]);
    poly(red,[[5.44,1.06],[5.96,1.06],[5.64,.62],[5.14,.62]]);
    title(navy,L-8.8,-.35,reg,.24,1.61);
  }
  const reno='#00767b', desert='#00678b', mesa='#f03923';
  install('b738','american','reno-air','Reno Air Heritage',white,b=>{
    const {L,poly,below}=b;
    below(reno,x=>-.61+.94*(x/L)**11);
    below('#b9c3c9',x=>-.8+1.02*(x/L)**10);
    poly(reno,[[L-6.46,2.1],[L-5.67,-.77],[L,0],[L,2.1]]);
    heritageTitle(b,'N916NN');
  },{cowl:'#c2cbce',dorsal:white,winglet:white,fin(p){
    p.fill(white);
    p.poly(reno,[[0,0],[1.6,2],[2.59,2.42],[2.86,2.17],[3.54,2.87],[3.82,2.61],
      [4.31,3.34],[4.47,3.07],[4.94,3.78],[5.29,3.49],[5.74,4.09],[5.93,3.89],
      [6.55,4.22],[7.4,3.63],[7.4,0]],boeingFin);
    p.leadingEdge(silver);
  }});
  install('a321','american','america-west','America West Heritage',white,b=>{
    const {L,below}=b;
    const stripe=x=>-.48-.17*Math.sin(x*Math.PI/L)+.79*(x/L)**10;
    below(mesa,stripe);
    below('#005469',x=>stripe(x)-.16);
    heritageTitle(b,'N580UW');
  },{cowl:'#00798c',dorsal:white,winglet:desert,fin(p){
    p.fill(desert);
    for(let i=0;i<6;i++){
      const y=i*1.05;
      p.polyN('#00869b',[[0,y/6.35],[1,(y+.54)/6.35],[1,(y+1)/6.35],[0,(y+.46)/6.35]]);
    }
    const mark=pts=>p.poly(mesa,pts,airbusFin);
    mark([[2.2,2.44],[3.93,.35],[4.92,1.99],[5.72,.32],[6.46,2.34],[5.81,1.25],
      [4.89,3.09],[3.84,1.53],[2.66,3.06]]);
    mark([[2.8,3.23],[3.56,4.22],[4.14,4.77],[4.79,4.98],[5.43,4.88],[6.03,4.39],
      [6.56,3.34],[5.8,1.92],[4.87,3.91],[3.8,2.06]]);
    p.leadingEdge(silver);
  }});

  animal('a320','junior','Junior','Lynx',(poly,disk)=>{
    const fur='#b2784d', cream='#fff1d9', dark='#321f20';
    const mirror=pts=>pts.map(([x,y])=>[8.84-x,y]);
    disk('#c99d78',4.41,.41,1.7,1.19);
    disk(fur,4.42,2.57,1.64,1.69);
    for(const side of [1,-1]){
      const shape=(c,pts)=>poly(c,side===1?pts:mirror(pts));
      const dot=(c,x,y,w,h)=>disk(c,4.42+side*(x-4.42),y,w,h);
      shape(dark,[[4.45,3.71],[5.78,4.78],[6.08,5.76],[5.89,3.13]]);
      shape(fur,[[4.56,3.55],[5.85,4.73],[5.81,3],[6.24,2.19],[5.94,2.32],[6.01,1.46],[4.78,1.01]]);
      shape('#e7bb98',[[4.97,3.6],[5.7,4.31],[5.61,3.07]]);
      shape(cream,[[4.54,1.51],[5.6,2.41],[6.1,1.75],[5.73,1.86],[5.87,1.14],[5.5,1.34],
        [5.34,.65],[4.43,1.08]]);
      shape(dark,[[4.62,2.59],[5.54,2.89],[5.34,2.51],[4.94,2.37],[4.81,2.02]]);
      dot('#cdcb76',5.05,2.62,.22,.15);
      dot(dark,5.05,2.63,.085,.15);
      dot(white,5.1,2.69,.05);
      for(let i=0;i<3;i++) shape('#70432e',[[4.48+i*.24,4.11],[4.63+i*.24,3.95],[4.54+i*.21,3.28-i*.12]]);
      dot(cream,4.74,1.53,.5,.39);
      for(let i=0;i<3;i++)shape(white,[[4.79,1.53+i*.08],[5.92,1.12+i*.25],[4.81,1.56+i*.08]]);
    }
    disk(cream,4.42,1.15,.51,.24);
    poly(dark,[[4.07,1.96],[4.76,1.96],[4.42,1.59]]);
    poly('#ce827a',[[4.18,1.92],[4.65,1.92],[4.42,1.73]]);
  });

  function raptorEye(disk,x,y,r,ring){
    disk(ring,x,y,r);
    disk('#261c1a',x,y,r*.75);
    disk('#060609',x-.04,y,r*.47);
    disk(white,x-.09,y+.08,r*.17);
  }
  animal('a21n','spirit','Spirit','Golden Eagle',(poly,disk)=>{
    const bronze='#b57634', bark='#573528', amber='#efad3b';
    poly(bark,[[1.2,0],[3.44,2.09],[3.51,3.22],[4.16,4.32],[5.08,4.81],[5.92,4.55],
      [6.37,3.48],[6.42,0]]);
    for(let i=0;i<7;i++){
      const x=4.62+i*.28, y=4.63-.25*Math.abs(i-2);
      poly(i%2?bronze:'#da9d54',[[x,y],[x+.5,y+.03],[x+.73,1.2+i*.16],[x+.27,2.17],[x+.41,1.45]]);
    }
    disk('#714128',4.56,3.24,1.06,1.12);
    poly(amber,[[2.32,2.41],[2.91,3.03],[3.93,3.28],[4.52,2.42],[3.58,2.08],[2.91,2.35],[2.27,1.71]]);
    poly('#353338',[[2.21,1.56],[2.17,2.17],[2.61,2.78],[3.26,2.99],[2.95,2.37],[2.54,2.14]]);
    poly('#251516',[[2.77,2.52],[3.44,2.38],[4.44,2.5],[3.56,2.15]]);
    raptorEye(disk,4.19,3.39,.36,amber);
    poly('#d69851',[[3.24,3.78],[4.12,4.31],[5.41,4.32],[4.21,3.56],[3.08,3.4]]);
    for(let i=0;i<6;i++)poly(bronze,[[2.79+i*.5,1.53],[3.04+i*.5,.74],[3.19+i*.5,1.34],[3.01+i*.5,1.12]]);
  });
  animal('a321','fallon','Fallon','Falcon',(poly,disk)=>{
    const slate='#35465a', chest='#fff2d1', umber='#8e5c33';
    // Swept wings and fanned primaries in a banking pose.
    poly(slate,[[4.51,2.18],[4.61,5.91],[5.69,4.97],[5.84,2.87],[6.58,1.64],[5.37,1.14]]);
    for(let i=0;i<6;i++){
      const x=4.66+.19*i;
      poly(i%2?umber:'#bc9368',[[4.91,2.17],[x,6.21-.24*i],[x+.21,5.72-.24*i],[5.4,2.08]]);
    }
    poly(slate,[[4.52,2.55],[6.38,1.64],[6.05,.89],[4.85,1.36],[3.84,.3],[1.43,.06],[3.03,1.41]]);
    for(let i=0;i<6;i++)poly(umber,[[4.35,2.1],[1.31+i*.42,.1],[1.65+i*.41,.21]]);
    poly(chest,[[3.16,2.56],[4.38,2.92],[5.72,1.92],[4.48,1.67],[3.39,1.84]]);
    for(let i=0;i<5;i++)disk(umber,4.15+i*.25,2.39-i*.1,.06,.17);
    disk(slate,3.53,2.71,.78,.69);
    disk(chest,3.84,2.41,.31,.36);
    poly(gold,[[2.95,2.9],[2.38,2.64],[2.32,2.11],[2.72,2.44],[3.28,2.48]]);
    raptorEye(disk,3.24,2.82,.23,gold);
  });

  animal('a320','flower','Flower','Hummingbird',(poly,disk)=>{
    const rust='#a53614', charcoal='#202235',bronze='#9d642c';
    // Branch and overlapping bronze flight feathers behind the pale breast.
    poly('#493229',[[1.68,0],[3.73,1.42],[5.32,1.67],[3.77,1.26],[2.09,0]]);
    for(let i=0;i<5;i++)poly(i%2?bronze:charcoal,[[4.11,2.47],[4.94,2],[5.18-i*0.14,0.42+i*0.05],[4.94-i*0.18,0.62]]);
    disk('#653a28',4.41,2.77,1.12,1.55);disk('#bc642b',4.67,2.76,0.86,1.26);
    for(let i=0;i<7;i++)poly(i%2?'#395452':'#856733',[[3.67+i*0.09,3.39],[4.36+i*0.05,3.24],
      [4.58+i*0.055,1.52],[4.11+i*0.08,1.83]]);
    disk('#e3bd8a',4.9,2.74,0.81,1.21);disk('#fff2da',5.06,2.78,0.69,0.94);
    disk(bronze,4.83,3.83,0.94,0.91);disk('#ef8131',4.98,3.97,0.77,0.73);
    disk('#a20429',5.14,3.53,0.68,0.61);disk('#f73836',5.28,3.57,0.48,0.45);
    for(let i=0;i<8;i++)poly(i%2?'#ff8446':'#c71521',[[4.62+i*0.13,3.59],[4.72+i*0.13,3.22],[4.82+i*0.13,3.58]]);
    poly(charcoal,[[5.29,4.17],[6.79,3.82],[5.3,4.01]]);
    disk(white,4.92,4.11,0.215);disk(charcoal,4.96,4.13,0.184);disk(white,5.02,4.21,0.051);
    for(const x of [4.14,4.63])poly(charcoal,[[x,1.86],[x+0.11,1.49],[x-0.04,1.33],[x+0.27,1.53],[x+0.16,1.98]]);
  });
  animal('a21n','kevin','Kevin','Gila Monster',(poly,disk)=>{
    const black='#1c1821',sand='#ebb697';
    poly('#697786',[[1.08,0],[1.87,1.98],[3.55,2.36],[4.67,1.86],[6.37,1.98],[6.37,0]]);
    poly('#b7c6cc',[[1.27,0],[2.85,1.77],[4.61,1.87],[3.77,1.39],[4.11,0.62],[5.3,0]]);
    poly('#435261',[[2.16,0.02],[3.21,1.19],[3.56,1.41],[3.29,0.8],[4.48,0]]);
    disk(black,5.74,2.88,1.83,1.11);disk(black,3.93,2.94,1.42,0.74);
    disk('#745d56',3.79,2.55,1.21,0.29);
    // Offset rows of beaded scales follow irregular dark bands across the back.
    for(let i=0;i<21;i++)for(let j=0;j<9;j++){
      const x=2.69+i*0.18+0.09*(j%2),y=2.19+j*0.198+0.03*Math.sin(i*5+j);
      if(((x-5.74)/1.71)**2+((y-2.88)/1.03)**2>1 && ((x-3.93)/1.3)**2+((y-2.94)/0.69)**2>1)continue;
      if(Math.cos(7*x+Math.sin(y*7))+Math.sin(6*y+x*2)<-0.26)continue;
      poly(i%3?sand:'#bd775c',oval(x,y,0.098,0.102,7));
    }
    poly(black,[[2.49,2.79],[3.42,2.62],[4.52,2.67],[3.56,2.49],[2.52,2.66]]);
    disk(black,3.59,3.16,0.32,0.27);disk('#c89052',3.57,3.15,0.17);disk(black,3.52,3.16,0.098,0.146);
    disk(white,3.48,3.23,0.044);disk(black,2.81,2.99,0.085);
    poly(black,[[4.86,2.8],[5.74,2.1],[5.36,1.38],[4.16,1.57],[4.85,1.85],[4.57,2.39]]);
    for(let i=0;i<5;i++)disk(sand,4.91+0.1*i,2.49-0.19*i,0.157,0.09);
  });
})();
