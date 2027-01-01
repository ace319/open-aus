// Former South Terminal approach. Local metres, north = -z. The service
// roads are scenery only. The old diagonal strip is closed to aircraft.
(() => {
  const A = window.AUS, u = A.util;
  const island = [-118, 866];
  const diagonal = [[-434,1239], [88,696]];
  const up = [0,1,0];
  const point = ([x,z],y) => [x,y,z];

  function routes(field) {
    // Several disconnected ways share a street name. Anchor by proximity
    // to surveyed junctions, independently of the order of the map ways.
    const nearest = (name, anchor) => field.roads.filter(r=>r.name===name)
      .flatMap(r=>r.p).reduce((a,b)=>u.dist(a,anchor)<u.dist(b,anchor)?a:b);
    const emma = 'Emma Browning Avenue';
    const metal = field.roads.find(r=>r.name==='Metal Road').p;
    const avenue = field.roads.find(r=>r.name===emma && r.p.some(p=>u.dist(p,[-110,1205])<5)).p;
    return {
      avenue: [island, [-112.2,1124], [-111.25,1167], ...avenue.filter(p=>p[1]<1800)],
      west: [nearest('Outlaw Country Drive',[-656,876]),island],
      north: [island,nearest(emma,[-56,766])],
      metal, diagonal
    };
  }

  function rectangle(x,z,w,d,a=0) {
    const c=Math.cos(a), s=Math.sin(a);
    return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>
      [x+(i*w*c-j*d*s)/2,z+(i*w*s+j*d*c)/2]);
  }

  function build(field,lite,{face,building,trees}) {
    const rand=u.rand(2065), colors=new Map();
    // Compensate for the grey concrete grain on the ground only.
    function tint(hex,texture=false) {
      const key=hex+texture;
      if (!colors.has(key)) colors.set(key,hex.match(/../g).map(h=>{
        const v=parseInt(h,16)/255;
        return (v<=.04045?v/12.92:((v+.055)/1.055)**2.4)*(texture?1.47:1);
      }));
      return colors.get(key);
    }
    const paved=[];
    function pad(ring,y,col,texture=true) {
      if(texture) paved.push(ring);
      // Keep paint on the same depth layer as the road underneath.
      const ground=texture || y<.1;
      face(ring.map(p=>point(p,y)),tint(col,ground),up,ground);
    }
    const slab=(x,z,w,d,y,col,a=0,texture=true)=>pad(rectangle(x,z,w,d,a),y,col,texture);
    function box(x,z,w,d,y,h,col,roof=col,a=0) {
      const p=rectangle(x,z,w,d,a);
      pad(p,y+h,roof,false);
      p.forEach(([px,pz],i)=>{
        const b=p[(i+1)%4], n=[b[1]-pz,0,px-b[0]];
        face([point(p[i],y),point(b,y),point(b,y+h),point(p[i],y+h)],tint(col),n);
      });
    }
    function strip(path,w,y,col,offset=0,texture=true) {
      const l=u.offset(path,offset-w/2), r=u.offset(path,offset+w/2);
      for(let i=1;i<path.length;i++) pad([l[i-1],l[i],r[i],r[i-1]],y,col,texture);
    }
    const drive=(path,w=7)=>strip(u.fillet(path,6,1.5),w,.044,'747573');
    const paths=routes(field);
    // Former military concrete, with gravel shoulders and patches of
    // exposed earth. It lines up with the old runway in pieces/ground.js.
    strip(diagonal,61,.018,'ab977a');
    strip(diagonal,46,.021,'a59e90');
    const length=u.length(diagonal), sample=d=>u.at(diagonal,d).p;
    for(let i=0;i<length-1;i+=15) {
      const line=[sample(i),sample(Math.min(length,i+14.85))];
      for(const offset of [-15,0,15]) strip(line,14.86,.023,
        ['969084','a09889','979389','a59e93'][Math.floor(rand()*4)],offset);
    }
    // Bergstrom Drive and the patrol road used to stop in the grass
    // beside the former terminal. The cleared site is a barricaded work pad.
    const entry=field.roads.find(r=>r.name==='Bergstrom Drive').p.at(-1);
    const patrol=field.roads.find(r=>r.p.some(p=>u.dist(p,[-939,906])<2)).p.at(-1);
    drive([entry,patrol],6.6);
    pad([[-916,903],[-755,901],[-753,974],[-913,977]],.022,'ac9e87');
    slab(-829,939,140,51,.025,'938e85',-.016);
    drive([[-938,957],[-897,957],[-896,916],[-747,914],[-747,978]]);
    drive([[-896,957],[-747,955]]);
    // Work-zone barricades separate the yard from the aircraft stands.
    for(let i=0;i<22;i++){
      const x=-911+7*i,z=905-i*.09;
      box(x,z,6.9,.65,0,.92,'bdb7a8','d4cab4');
      if(!lite && i%2===0) box(x,z,2,.68,.4,.32,'df752f');
    }
    // The former paved apron now serves as a staging yard. Keep the
    // crossing between the two work areas open.
    pad([[-652,851],[-154,841],[-137,897],[-652,910]],.026,'918c82');
    pad([[-647,856],[-168,847],[-158,892],[-647,902]],.028,'686967');
    const bank=[[-60,851],[4,785],[85,790],[78,882],[-46,873]];
    function basin(scale,y) {
      return bank.map(([x,z])=>[10+(x-10)*scale,y,834+(z-834)*scale]);
    }
    function rim(a,b,col) {
      a.forEach((p,i)=>{
        const j=(i+1)%a.length;
        face([p,a[j],b[j],b[i]],tint(col,true),up,true);
      });
    }
    rim(basin(1.21,.018),basin(1,1.9),'b29b74');
    rim(basin(1,1.9),basin(.94,1.9),'d6c4a2');
    rim(basin(.94,1.9),basin(.78,.09),'95886d');
    rim(basin(.78,.09),basin(.70,.09),'4a837d');
    const water=basin(.70,.09);
    water.forEach((p,i)=>face([p,water[(i+1)%water.length],[10,.09,834]],tint('2b6770',true),up,true));

    // Link the mapped stubs to the small circular junction. Use the
    // existing road's centre at the Metal Road and hangar entrances.
    const {avenue,west,north,metal}=paths;
    for(const path of [avenue,west,north,metal]) {
      strip(path,path===metal?13:11,.05,'999282');
      strip(path,path===metal?11:9,.056,'525456');
    }
    // The raised curb follows only the central island, leaving the
    // asphalt open where the three legs join the circle.
    const circle=(r,y)=>Array.from({length:32},(_,i)=>{
      const a=i*Math.PI/16;
      return [island[0]+Math.cos(a)*r,y,island[1]+Math.sin(a)*r];
    });

    rim(circle(17.8,.06),circle(8,.06),'525456');
    rim(circle(8,.06),circle(7.6,.25),'d8d3bc');
    rim(circle(7.6,.25),circle(6,.25),'b7a589');
    rim(circle(6,.25),circle(.01,.26),'788044');
    // Break the paint at each driveway and at the roundabout.
    for(const path of [avenue,west,north,metal]) {
      for(let i=1;i<path.length;i++) {
        const seg=path.slice(i-1,i+1), len=u.length(seg);
        const margin = j => {
          if(path[j]===island) return 20;
          if(path===metal && j>0 && j<path.length-1) return 0;
          return 6;
        };
        const from=margin(i-1), to=len-margin(i);
        if(to<=from) continue;
        const line=[u.at(seg,from).p,u.at(seg,to).p];
        for(const side of [-1,1]) {
          strip(line,.15,.066,'e8e4d8',side*(path===metal?4.7:3.85),false);
          strip(line,.13,.066,'d9af4b',side*.15,false);
        }
      }
    }

    // Support buildings face the existing service grid around Logistics
    // Lane. Leave the road centre and the drives into each court clear.
    let id=0;
    function hall(x,z,w,d,h,a=0) {
      building({p:rectangle(x,z,w,d,a),h},id++);
    }
    slab(-580,946,138,57,.032,'a9a69b');
    hall(-589,944,101,31,8,-.02);
    hall(-526,950,19,25,5);
    drive([[-647,978],[-645,959],[-645,921],[-645,875]]);
    drive([[-512,947],[-494,947],[-494,1078]]);
    slab(-704,942,80,46,.032,'979993');
    hall(-711,941,52,21,6);
    drive([[-671,947],[-658,947]]);
    hall(-582,1013,104,21,6,-.02);
    slab(-581,1012,127,42,.033,'b6b3a8');
    drive([[-654,1028],[-503,1025],[-494,1025]]);
    slab(-699,1063,79,36,.031,'aaa494');
    hall(-702,1061,54,21,6);
    drive([[-738,1060],[-750,1060]]);
    hall(-584,1124,71,26,7);
    drive([[-652,1144],[-538,1144],[-538,1086]]);
    slab(-582,1127,95,44,.031,'a7a599');

    // The southeast maintenance court and its two entrances on Emma.
    pad([[-363,1189],[-262,1083],[-133,1081],[-135,1193]],.03,'aaa89f');
    hall(-249,1139,80,39,10,-.05);
    hall(-178,1136,38,22,6,-.05);
    drive([[-111.25,1167],[-148,1167]]);
    slab(-411,1056,109,66,.031,'b4aea1',-.80);
    hall(-412,1053,77,40,8,-.80);
    drive([[-494,1078],[-473,1078],[-436,1119],[-376,1063],[-303,1119],
      [-339,1159],[-320,1179],[-148,1179],[-147,1125],[-112.2,1124]]);
    hall(-342,1248,53,23,5,.75);
    slab(-343,1248,72,41,.031,'a5917d',.75);
    drive([[-339,1266],[-364,1296]]);

    // Parking bays and their light standards. Each site has a through
    // aisle, with vehicles set back from both ends.
    function lot(x,z,n) {
      const width=n*3;
      slab(x,z,width+3,18,.035,'686b6c');
      for(const side of [-1,1]) {
        for(let i=0;i<=n;i++) {
          const px=x-width/2+i*3, pz=z+side*5.9;
          slab(px,pz,.12,5.2,.04,'dbd7bd',0,false);
          if(i===n || rand()>.53) continue;
          const col=['dedcd4','383e42','879297','a44839','485665','c8c7c2'][Math.floor(rand()*6)];
          box(px+1.5,pz,1.91,4.55,.18,.72,col);
          if(!lite) {
            box(px+1.5,pz,1.74,2.85,.9,.52,'384650',col);
            box(px+1.5,pz,1.78,3.81,.05,.18,'262a2c');
            slab(px+1.5,pz,2.06,4.7,.045,'333638',0,false);
          }
        }
      }
      box(x-width/2-1,z-8,.15,.15,0,7,'767b80');
      box(x-width/2-1,z-7.5,.46,1.4,7,.25,'525965');
    }
    lot(-240,1179,30);
    lot(-581,979,32);
    lot(-204,1101,20);
    drive([[-637,978],[-627,978]]);
    drive([[-174,1101],[-149,1101],[-147,1125]]);

    // Less occupied, weathered parking field west of Fighter Drive.
    slab(-819,1136,88,150,.019,'85847b',-.024);
    for(const z of [1065,1136,1207]) slab(-819,z,83,6.5,.025,'666765',-.024);
    slab(-819,1136,85,148,.02,'797972',-.024);
    for(let i=0;i<4;i++) {
      const x=-850+i*20.3;
      for(const z of [1100,1171]) {
        slab(x+(z-1100)*.024,z,1.8,58,.032,'999967',-.024);
        if(!lite) for(let j=-9;j<=9;j++) {
          slab(x+(z-1100+j*3)*.024,z+j*3,12,.12,.03,'b6b39d',-.024,false);
        }
      }
    }
    // Trailers and material stacks along the two edges of the work zone.
    const ochre='d49936', steel='656868';
    for(let i=0;i<9;i++){
      const x=-614+i*32,z=891-i*.55;
      box(x,z,19,5,.06,3.1,'bbb5a7',i%3?'e0ded3':'869ba5',-.018);
      if(!lite) {
        box(x-5,z,2,2,3.16,.7,steel);
        box(x+5,z-2.6,1.1,.16,.1,2.25,'5d6c72');
        for(const k of [-7,-3,1]) box(x+k,z-2.6,2,.2,1.32,1.05,'4d626b');
      }
    }
    for(let i=0;i<6;i++){
      const x=-606+i*49;
      for(let j=0;j<4;j++) box(x,858-i*.9+j*2,25,1.5,.06,1+rand(),'817c71','c1bbae',-.018);
    }
    // Safety drums and concrete stock along the edge of the strip.
    if(!lite) {
      for(let i=0;i<21;i++) {
        const [x,z]=sample(330+i*7);
        box(x-13,z-12,.65,.65,.03,.83,'d06a2c');
        box(x-13,z-12,.67,.67,.51,.18,'fff1cf');
      }
      for(let i=0;i<5;i++){
        const [x,z]=sample(341+i*18);
        for(let j=0;j<3;j++) box(x+j*1.6,z+j*1.5,13,1.7,.03,1.25,'938c7e','c2bfb3',-.8);
      }
    }
    // Low gravel piles beside the closed apron and the diagonal works.
    for(const [x,z,w] of [[-871,935,14],[-840,936,12],[-812,933,10],[-775,932,13],[-260,1014,8],[-244,996,10]]) {
      const edge=rectangle(x,z,w*1.7,w,-.1), crown=rectangle(x-1,z,w*.85,w*.22,-.1);
      const h=w*.32;
      rim(edge.map(p=>point(p,.03)),crown.map(p=>point(p,h)),'b49774');
      pad(crown,h,'c8b28d',false);
    }
    for(const [x,z] of [[-303,1167],[-185,1087],[-306,884],[-268,884],[-229,882],[-805,963],[-820,963]]) {
      // Short tipper trucks with open beds.
      box(x,z,9,2.6,.22,.72,'393b3a');
      box(x+3,z,2.6,2.5,.94,2.1,'364450',ochre);
      box(x-1.6,z,6,2.7,.94,1.6,ochre,steel);
      if(!lite) {
        box(x+3,z,2.62,2.52,.94,.81,ochre);
        for(const s of [-1,1]) {
          box(x-1.6,z+s*1.28,6,.14,2.54,.27,ochre);
          for(const axle of [-3.2,-1.9,3]) box(x+axle,z+s*1.22,.98,.4,.06,.94,'303235');
        }
      }
    }
    // Use the actual pad and drive polygons for both the original tree
    // candidates and the new clusters. Allow for the crown at full size.
    function clear(x,z,r) {
      const p=[x,z], margin=r*1.25;
      return !paved.some(poly=>u.inside(p,poly) ||
        poly.some((a,i)=>u.segDist(p,a,poly[(i+1)%poly.length])<margin));
    }
    for(let i=trees.length-1;i>=0;i--) {
      const [x,z,r]=trees[i];
      if(x< -960 || x>120 || z<660 || z>1810) continue;
      if(!clear(x,z,r) || (x>-92 && z>743 && z<915)) trees.splice(i,1);
    }
    const groves=[[-727,968],[-673,967],[-721,904],[-760,1044],[-759,1092],
      [-481,1001],[-480,1134],[-618,1165],[-511,1150],[-408,1164],[-367,1007],
      [-153,1211],[-211,1210],[-248,1215],[-310,1222],[-386,1246],[-388,1206],
      [-156,1047],[-152,996],[-439,945],[-456,932],[-407,934],[-480,941]];
    for(const [cx,cz] of groves) {
      for(let j=0;j<(lite?1:3);j++){
        const x=cx+j*6,z=cz+rand()*6-3,r=3+rand()*2;
        if(A.roads.clear(x,z,7) && clear(x,z,r)) trees.push([x,z,r]);
      }
    }
  }
  A.south={build,routes};
})();
