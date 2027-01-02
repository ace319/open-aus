// Passenger airlines at AUS. Passenger totals are Jan–Oct 2026, both directions,
// from the City of Austin's October Passenger Detail Report, p. 14.
// https://austin.widen.net/view/pdf/y8hoqnhepd
(() => {
  const fleet = window.FLEET;
  const airlines = window.AUS_PASSENGER_AIRLINES = {};
  for (const [id, name, iata, icao, passengers, color] of [
    ['southwest','Southwest Airlines','WN','SWA',7802308,'#304cb2'],
    ['delta','Delta Air Lines','DL','DAL',3565697,'#c8102e'],
    ['american','American Airlines','AA','AAL',2605292,'#0f6cbd'],
    ['united','United Airlines','UA','UAL',2440231,'#0047ba'],
    ['alaska','Alaska Airlines','AS','ASA',551541,'#064263'],
    ['frontier','Frontier Airlines','F9','FFT',442879,'#008958'],
    ['ba','British Airways','BA','BAW',234956,'#1d4f91'],
    ['jetblue','JetBlue Airways','B6','JBU',230608,'#003876'],
    ['allegiant','Allegiant Air','G4','AAY',152847,'#ff7b00'],
    ['aircanada','Air Canada','AC','ACA',112294,'#d50724'],
    ['aeromexico','Aeroméxico','AM','AMX',84050,'#132748'],
    ['lufthansa','Lufthansa','LH','DLH',78129,'#05164d'],
    ['klm','KLM Royal Dutch Airlines','KL','KLM',66514,'#00a1de'],
    ['copa','Copa Airlines','CM','CMP',57688,'#093985'],
    ['viva','Viva Aerobus','VB','VIV',42952,'#00af69'],
    ['porter','Porter Airlines','PD','POE',20395,'#143961'],
    ['suncountry','Sun Country Airlines','SY','SCX',9499,'#ec641c'],
    ['westjet','WestJet','WS','WJA',9140,'#007d85'],
    ['cayman','Cayman Airways','KX','CAY',3041,'#ac2133']
  ]) airlines[id] = { name, iata, icao, passengers, color, also: iata + ' ' + icao + ' ' + id };

  // Approximate Porter's E195-E2 from the E-Jet fuselage, with a longer cabin,
  // larger geared turbofans and a 35.1 m swept wing without the E175 winglets.
  // https://www.flyporter.com/en-us/about-porter/our-fleet/embraer-e195-e2
  const stretch = window.Aircraft.stretch;
  const e2 = stretch(stretch(fleet.e175, 10, 4.92), 25, 4.9);
  Object.assign(e2, {
    name: 'Embraer E195-E2', registration: '', ground: -3.4,
    windows: [{from:6.45, to:32.3, pitch:0.79, y0:0.46, y1:0.76, w:0.27}],
    exits: [18.1, 19.1], wingPaint: { wingletFrom: 1 },
    engines: [{s:16.55, y:-1.79, z:5.05, d:2.24, len:3.5}],
    lights: [[0x7dffb0,25.3,0.95,17.5],[0xff5a4d,25.3,0.95,-17.5],[0xff3b30,17,1.7,0],[0xff3b30,22,-1.9,0]],
    liveries: {house:window.Aircraft.liveries.house()}, extras: null
  });
  e2.wing.stations = [
    {z:0,s:16.1,c:6.25,t:0.14,y:-1}, {z:1.5,s:16.8,c:5.55,t:0.14,y:-0.88},
    {z:5.4,s:18.4,c:3.6,t:0.12,y:-0.68}, {z:14.7,s:23.2,c:1.6,t:0.1,y:0.42},
    {z:17.55,s:25.2,c:0.65,t:0.09,y:0.96}
  ];
  fleet.e295 = e2;

  // Use the existing shared paint templates on compatible variants when
  // matching a recorded arrival. Do not create a livery for an unknown operator.
  fleet.a319.liveries.united = fleet.a320.liveries.united;
  for (const t of ['b737','b738','b739','b38m']) fleet[t].liveries.united = fleet.b39m.liveries.united;
  for (const t of ['b738','b38m']) fleet[t].liveries.american = fleet.a320.liveries.american;

  // The neo uses the A321 fuselage with larger, higher-mounted nacelles
  // and the overwing exits of the cabin-flex layout.
  const neo=window.Aircraft.clone(fleet.a321);
  neo.name='Airbus A321neo';
  neo.registration='';
  neo.engines=neo.engines.map(e=>({...e,s:e.s-0.48,y:e.y+0.16,d:2.57,len:3.84}));
  neo.doors.splice(1,1);
  neo.exits=fleet.a320.exits.map(exit=>({...exit,s:exit.s+4.27}));
  neo.liveries.united=fleet.a320.liveries.united;
  fleet.a21n=neo;

  const white = '#fbfcfd', navy = '#08254a', red = '#e41935';
  // Draw on the swept fin in side elevation so circular emblems remain round.
  const ref = [{s:0, y:0, c:0.82}, {s:0.8, y:1, c:0.25}];
  // A Catmull-Rom curve through traced points.
  const smooth = (pts, closed) => {
    const n = pts.length, at = i => closed ? pts[(i+n)%n] : pts[Math.max(0,Math.min(n-1,i))], out = [];
    for (let i=0; i<(closed?n:n-1); i++) for (let k=0; k<4; k++) {
      const t=k/4, [a,b,c,d]=[at(i-1),at(i),at(i+1),at(i+2)];
      out.push([0,1].map(j=>0.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(3*b[j]-a[j]-3*c[j]+d[j])*t*t*t)));
    }
    return closed ? out : [...out,pts[n-1]];
  };
  const mapleHalf = [[0,1],[0.18,0.62],[0.37,0.72],[0.29,0.18],[0.56,0.46],[0.59,0.29],[0.91,0.34],[0.8,0.04],[0.96,-0.03],[0.46,-0.44],[0.53,-0.6],[0.05,-0.54],[0.07,-0.92]];
  const maplePoints = mapleHalf.concat(mapleHalf.slice(1).reverse().map(([a,b])=>[-a,b]));
  function art(p) {
    const poly = (color, pts) => p.poly(color, pts, ref);
    const oval = (color, x, y, rx, ry = rx) => poly(color, Array.from({length:24}, (_,i) => {
      const a = i * Math.PI / 12;
      return [x + rx*Math.cos(a), y + ry*Math.sin(a)];
    }));
    const rays = (color,x,y,n,inner,outer,angle=0) => {
      for (let i=0; i<n; i++) {
        const a = angle + 2*Math.PI*i/n;
        poly(color, [[a-1.8/n,inner],[a,outer],[a+1.8/n,inner]].map(([b,r])=>[x+r*Math.cos(b),y+r*Math.sin(b)]));
      }
    };
    const maple = (color,x,y,r) => poly(color,maplePoints.map(([a,b])=>[x+a*r,y+b*r]));
    // Fill between an upper and a lower edge.
    const sweep = (color,top,low) => poly(color, smooth(top).concat(smooth(low).reverse()));
    return { poly, oval, rays, maple, sweep, stripe:p.polyN };
  }
  function paint(id, types, cfg) {
    const { color, name } = airlines[id] || cfg;
    const livery = {
      label:name, base:cfg.base || white, dorsal:cfg.dorsal || cfg.tail || color,
      cowl:cfg.engines || color, cowlBand:cfg.band, winglet:cfg.tip || cfg.tail || color, belly:cfg.underwing || cfg.belly || '#c9cdd2',
      body(p) {
        for (const side of [-1,1]) {
          if (cfg.belly) p.below(side,s=>p.marks.bellyY + Math.pow(s/p.L,6)*1.8,0,p.L,cfg.belly);
          // Paint before the cabin windows and exits so they stay visible.
          if (!cfg.title) { cfg.paint(p,side); continue; }
          const [word,cap,wide,center,base] = cfg.title;
          p.text(side,center,base,word,cap,cfg.ink || color,{wide,weight:cfg.weight || 700,italic:cfg.italic,font:cfg.font});
          if (cfg.extra) cfg.extra(p,side);
        }
      },
      fin(p) {
        p.fill(cfg.tail || color);
        cfg.draw(art(p),p);
        p.leadingEdge('#c6cdd1');
      }
    };
    if(cfg.wingletCap) livery.wingletCap=cfg.wingletCap;
    if(cfg.lowerWinglet) livery.lowerWinglet=cfg.lowerWinglet;
    for (const type of types) fleet[type].liveries[id] = livery;
  }

  // Regional paint uses the narrow-body tail art scaled to the smaller fin.
  fleet.e175.liveries.american={...fleet.crj7.liveries.american,fin:fleet.a320.liveries.american.fin};
  for(const type of ['crj7','crj9']) fleet[type].liveries.delta=fleet.e175.liveries.delta;
  fleet.crj7.liveries.united=fleet.e175.liveries.united;

  // Local schedule observations, each limited to an AUS route, dates and type.
  // ADS-B has no city pair. A supplied itinerary must agree with both airports.
  const schedule={
    5803:['united','SFO'], 3831:['delta','PHX'], 3960:['delta','BNA'],
    3876:['delta','DEN'], 3915:['delta','BZN'], 4121:['delta','MFE'],
    3293:['alaska','SAN'], 3489:['alaska','SAN'], 6186:['american','LAX'],
    4985:['american','DFW','crj7'], 6506:['american','LAX'], 3464:['alaska','SAN'],
    3678:['delta','PSP'], 3731:['delta','IND'], 3770:['delta','CMH'], 3772:['delta','JAX'], 3814:['delta','PSP']
  };
  // Extra routes independently matched against the Dec 27–28 AUS board.
  // Keep these separate from the longer holiday schedule above.
  const dec27and28={
    3292:['alaska','SAN'], 3650:['delta','MCI'], 3669:['delta','DEN'],
    3714:['delta','BZN'], 4015:['delta','IND'], 4028:['delta','CMH'],
    4048:['delta','PHX'], 4053:['delta','MFE'], 4067:['delta','MFE'],
    4103:['delta','PHX'], 4163:['delta','BNA'], 4175:['delta','MFE'],
    4632:['united','LAX'], 5652:['united','LAX'], 6201:['american','LAX'],
    6243:['american','DFW','crj7'], 6482:['american','ASE','crj7']
  };
  const partners={UA:'united',AA:'american',DL:'delta',AS:'alaska'};
  window.AUS ||= {};
  window.AUS.skyWestPartner=(row,type)=>{
    const ident=String(row.ident).toUpperCase().replace(/\s/g,'');
    const match=/^(SKW|OO|UA|AA|DL|AS)([0-9]{1,4}[A-Z]?)$/.exec(ident);
    const operator=String(row.operator||match?.[1]).trim().toUpperCase();
    if(!match || !['SKW','OO'].includes(operator) || !['e175','crj7','crj9'].includes(type)) return;
    if(type==='e175' && !['E75S','E75L','E175'].includes(row.type)) return;
    const [,prefix,flight]=match;
    const at=row.at??Date.parse(row.actualIn||row.actualOut||row.scheduledIn||row.scheduledOut||row.estimatedIn||row.estimatedOut);
    const tail=row.paintHint || window.AUS.commercial?.skyWestPaint(row.type,row.registration,at);
    const alias=window.AUS.commercial?.skyWestAlias(ident,row.type,at);
    const digits=alias?.ticket.slice(2) || flight;
    const ticket=String(row.partnerNumber||'');
    const leg=row.boardLeg || row.scheduleLeg;
    const airportCode=a=>String(a).toUpperCase().replace(/^K(?=.{3}$)/,'');
    if(alias && ((ticket && ticket!==alias.ticket) || (leg && leg!==alias.leg) ||
       (row.from && airportCode(row.from)!==alias.leg.slice(0,3)) ||
       (row.to && airportCode(row.to)!==alias.leg.slice(4)))) return;
    const marketed=partners[prefix] || (/^\d+$/.test(digits) && ticket.slice(2)===digits && partners[ticket.slice(0,2)]);
    // AA6189 uses one CRJ-700 for both morning legs at AUS (08:00–12:00 CST).
    const dfwTurn=digits==='6189' && at>=Date.UTC(2026,11,24) && at<Date.UTC(2027,0,1) &&
      at%86400000>=14*3600000 && at%86400000<18*3600000;
    // AS3301 leaves Austin for San Diego this winter. The number moves
    // to Pasco–Seattle in February, so limit the fallback to this leg.
    const sanDeparture=digits==='3301' && at>=Date.UTC(2026,11,24,6) && at<Date.UTC(2027,1,10,6) &&
      (!leg || leg==='AUS-SAN') && (!row.from || airportCode(row.from)==='AUS') &&
      (!row.to || airportCode(row.to)==='SAN') && !row.arrival && row.dir!=='A';
    const entry=schedule[digits] || (sanDeparture && ['alaska','SAN']) || (dfwTurn && ['american','DFW','crj7']) ||
      (at>=Date.UTC(2026,11,27,6) && at<Date.UTC(2026,11,29,6) && dec27and28[digits]);
    const airports=(leg?leg.split('-'):[row.from,row.to]).filter(Boolean).map(airportCode);
    const inWindow=alias || sanDeparture || (at>=Date.UTC(2026,11,24,6) && at<Date.UTC(2027,0,4,6));
    const scheduled=inWindow && !(row.alt>18000) && entry && (entry[2]||'e175')===type &&
      airports.every(a=>a==='AUS'||a===entry[1]) && (airports.length<2 ||
        (airports.includes('AUS') && airports.includes(entry[1]))) ? entry[0] : undefined;
    const brand=marketed || scheduled || tail;
    // Don't invent a ticket number from paint, or use contradictory evidence.
    if(!Object.values(partners).includes(brand) || (tail && tail!==brand) || (scheduled && scheduled!==brand) ||
        !fleet[type].liveries[brand]) return;
    return {brand,airport:scheduled?entry[1]:undefined,number:marketed||scheduled?airlines[brand].iata+digits:undefined,
      name:fleet[type].liveries[brand].label,callsign:'SKW'+flight,
      reason:marketed?'Board match':scheduled?(tail?'Schedule and aircraft match':'Schedule match'):'Estimated from aircraft paint'};
  };
  const e170=stretch(stretch(fleet.e175,10,-0.9),21,-0.88);
  e170.name='Embraer E170';
  e170.registration='';
  e170.liveries={american:fleet.crj9.liveries.american,united:fleet.e175.liveries.united,house:fleet.e175.liveries.house};
  fleet.e170=e170;

  // Keep the operator visible from above and at ramp level when the ticket
  // airline is uncertain. Scale the sweep and lettering to each airframe.
  paint('skywest',['e170','e175','e295','crj7','crj9'],{
    name:'SkyWest Airlines',color:'#173867',engines:'#173867',band:'#66b6df',
    tail:'#173867',tip:'#225b94',belly:'#bdcbd9',
    paint(p,side){
      const L=p.L, h=p.marks.titleY;
      const sweep=s=>h*(-0.72+4.1*(s/L)**6)-1.45*Math.max(0,1-s/6)**2;
      p.below(side,s=>sweep(s)+0.25*h,1,L,'#61b1d9');
      p.below(side,s=>sweep(s)+0.10*h,1,L,'#f7fbff');
      p.below(side,sweep,1,L,'#173867');
      p.text(side,9.5,h,'SKYWEST',0.60*h,'#173867',{span:7.4,weight:800,italic:true});
    },
    draw({stripe}){
      stripe('#62b7e4',[[0,0.08],[1,0.54],[1,0.28],[0,0.02]]);
      stripe('#f5faff',[[0,0.19],[1,0.89],[1,0.62],[0,0.13]]);
    }
  });

  // Rear body paint in metres forward of the tail. Follow the height of
  // the body so colour reaches the spine and the keel on shorter variants.
  function wrap(p,side,color,edge) {
    const pts=[];
    for(let i=0;i<=24;i++){
      const y=i/4-3;
      pts.push([p.tail(edge(y)),y]);
    }
    p.region(side,[...pts,[p.L,3],[p.L,-3]],color);
  }

  const pacific='#00365c', lagoon='#00b5da', lime='#a9d62d';
  // The pointed A and rising strokes are drawn in reading order on both sides.
  function alaskaTitle(p,side,regional){
    p.onSide(side,regional?9.65:10.1,regional?0.15:0.17,g=>{
      const w=regional?7.15:9.5,h=regional?1.49:2.6;
      g.scale(w/385,-h/139);g.translate(-192,-72);
      g.fillStyle=pacific;
      const fill=path=>g.fill(new Path2D(path),'evenodd');
      fill('M0 124L43 71H0Q5 56 21 56L58 57Q124 -6 160 1Q130 29 115 124H96Q100 76 125 27L79 57H99Q96 71 79 71H65L23 124Z');
      fill('M133 124Q151 6 190 8Q161 42 151 124Z');
      for(const x of [161,318]){
        g.save();g.translate(x,0);
        fill('M65 56Q53 93 52 124H36L37 112C12 143 -9 119 5 86Q20 44 65 56ZM43 68Q25 65 18 99C13 126 36 110 43 68Z');
        g.restore();
      }
      fill('M270 58L264 72C242 62 236 75 247 82C279 102 256 136 220 121L225 106C245 117 254 104 238 94C211 76 234 43 270 58Z');
      fill('M264 124Q285 14 319 20Q295 55 290 79L308 56H330L298 89L318 139Q296 138 283 96L281 124Z');
    });
  }
  const alaska={
    tail:pacific,engines:white,band:lagoon,tip:pacific,
    paint(p,side){
      const regional=p.L<33, k=regional?0.81:1;
      const curve=y=>k*(9.7+1.20*y+0.12*y*y);
      wrap(p,side,lime,curve);
      wrap(p,side,lagoon,y=>curve(y)-k*(0.55+0.12*y));
      wrap(p,side,'#007db0',y=>curve(y)-k*(1.75+0.08*y));
      wrap(p,side,pacific,y=>curve(y)-k*(2.55-0.12*y));
      alaskaTitle(p,side,regional);
    },
    draw({poly,sweep,stripe}) {
      // White highlights cut into the dark hood, with a separate brow,
      // cheeks, hairline, squinting eyes and the curved line of the smile.
      stripe('#00618a',[[0,0],[0.44,0],[0,0.34]]);
      sweep(lime,[[0,0.19],[0.24,0.13],[0.42,0]],[[0,0.14],[0.19,0.1],[0.37,0]]);
      sweep(lagoon,[[0,0.24],[0.21,0.16],[0.39,0.05]],[[0,0.19],[0.21,0.13],[0.39,0.03]]);
      sweep(lime,[[0.49,0.83],[0.72,0.86],[0.91,0.81],[1.08,0.68]],
        [[0.49,0.8],[0.7,0.82],[0.9,0.77],[1.08,0.63]]);
      sweep(lagoon,[[0.49,0.8],[0.73,0.82],[0.92,0.76],[1.08,0.63]],
        [[0.49,0.76],[0.71,0.79],[0.9,0.73],[1.08,0.62]]);
      const face=(color,pts)=>poly(color,smooth(pts.map(([x,y])=>[0.69-x*0.0023,0.43+y*0.00167]),true));
      face(white,[[51,70],[25,100],[3,110],[-12,85],[-12,99],[-25,84],[-29,94],[-38,68],[-35,34],[-9,54],[13,51],[25,37],[29,53],[55,53]]);
      face(white,[[-28,-2],[-16,4],[-2,0],[3,8],[13,25],[19,3],[42,-8],[50,-11],[59,-13],[57,-60],[51,-48],[46,-120],[22,-172],[12,-143],[34,-134],[36,-105],[39,-112],[39,-76],[28,-68],[23,-37],[12,-49],[1,-44],[-12,-49],[-11,-35],[-25,-69],[-26,-111],[9,-115],[19,-112],[21,-126],[-4,-128],[-9,-150],[-23,-154],[-27,-137],[-40,-126],[-44,-77],[-53,-20],[-42,-7],[-45,-19]]);
      face(pacific,[[-29,-6],[-23,-15],[-12,-15],[-11,-8],[-22,-9]]);
      face(pacific,[[21,-8],[25,-18],[39,-21],[41,-15],[31,-14]]);
      face(white,[[-46,4],[-35,4],[-24,22],[-17,19],[-28,18],[-36,0]]);
      face(white,[[25,14],[39,23],[51,16],[49,9],[36,14]]);
      face(white,[[-20,-88],[-14,-69],[2,-73],[13,-94],[-12,-97]]);
      face(white,[[25,-77],[36,-86],[34,-97],[29,-92]]);
      face(pacific,[[-32,-81],[-31,-119],[-28,-121],[-29,-79]]);
    }
  };
  paint('alaska',['b738','b739','b38m','b39m','e175'],alaska);
  // Traced from N653FR, "Klondike the Polar Bear": every Frontier tail carries a different animal.
  paint('frontier',['a320','a321','a21n'],{
    tail:'#1273b8', dorsal:'#e9eef2', engines:'#0d6448', band:'#22a5d6', tip:'#1f9fd2',
    paint(p,side) {
      const L=p.L, green='#0b6b4b', arrow='#1c84ad', tail=d=>L-d;
      // A slanted panel of sky wraps the rear body, over a white keel.
      const sky=p.g.createLinearGradient(0,0,0,p.H);
      for (const [v,c] of [[0,'#4f719c'],[0.13,'#6b90bf'],[0.24,'#a9c4e0'],[0.34,'#dfe9f2'],[0.5,'#eef3f7']]) { sky.addColorStop(v,c); sky.addColorStop(1-v,c); }
      p.region(side,[[tail(11.3),-1.77],[tail(10.2),-0.08],[tail(9.3),1.3],[tail(8),2.3],[L,2.3],[L,0.45],[tail(3.5),-0.15],[tail(7),-1]],sky);
      for (const [d,y,r] of [[8.4,0.1,1],[6.6,0.55,1.1],[9.2,-0.7,0.6]]) p.onSide(side,tail(d),y,g=>{
        const cloud=g.createRadialGradient(0,0,0,0,0,r);
        cloud.addColorStop(0,'rgba(255,255,255,0.75)'); cloud.addColorStop(1,'rgba(255,255,255,0)');
        g.fillStyle=cloud; g.fillRect(-r,-r,2*r,2*r);
      });
      // The arrow points at the nose on both sides and ends in a slanted block.
      p.region(side,[[6,-0.86],[7.5,-0.52],[7.25,-0.8],[tail(14.6),-0.8],[tail(11.9),-0.8],[tail(11.4),-1.36],[tail(14),-1.36],[tail(14.5),-0.94],[7.2,-0.94]],arrow);
      p.letters(side,L*0.33,-0.5,'FRONTIER',1.62,L*0.315,green,{stroke:0.26,gap:0.13,slant:0.2});
      p.text(side,tail(14.3),-0.6,'FLYFRONTIER.COM',0.37,green,{span:4.2,italic:true,bold:3});
      p.text(side,3.7,-0.12,'Klondike',0.3,'#2b3a42',{span:1.5,italic:true,bold:3});
      p.text(side,3.85,-0.5,'THE POLAR BEAR',0.19,'#2b3a42',{span:1.6,bold:3});
    },
    draw({poly},p) {
      const sky=p.g.createLinearGradient(0,0,p.W,0);
      for (const [v,c] of [[0,'#dde8f1'],[0.14,'#c3d7e8'],[0.3,'#8fbbdc'],[0.48,'#3f97cd'],[1,'#0f69ae']]) sky.addColorStop(v,c);
      p.fill(sky);
      poly('#2f3a48',smooth([[0.325,0.106],[0.374,0.243],[0.396,0.364],[0.424,0.416],[0.485,0.426],[0.552,0.413],[0.6,0.224],[0.769,0.235],[0.88,0.246],[0.85,0.081],[0.72,0.056],[0.537,0.057],[0.4,0.067]],true));
      poly('#4d5c70',[[0.394,0.101],[0.426,0.182],[0.487,0.243],[0.543,0.248],[0.557,0.159],[0.553,0.095],[0.445,0.075]]);
      poly('#f3f3ee',smooth([[0.437,0.519],[0.459,0.54],[0.5,0.58],[0.542,0.586],[0.591,0.578],[0.612,0.584],[0.626,0.568],[0.656,0.617],[0.694,0.656],[0.743,0.677],[0.796,0.668],[0.834,0.63],[0.857,0.57],[0.862,0.507],[0.85,0.437],[0.848,0.357],[0.86,0.267],[0.854,0.221],[0.815,0.214],[0.764,0.223],[0.758,0.182],[0.734,0.132],[0.729,0.103],[0.673,0.09],[0.629,0.108],[0.605,0.078],[0.554,0.066],[0.55,0.1],[0.557,0.159],[0.544,0.225],[0.528,0.304],[0.526,0.374],[0.535,0.422],[0.513,0.448],[0.485,0.473],[0.458,0.48],[0.438,0.495]],true));
      poly('#d3d8d8',smooth([[0.53,0.409],[0.596,0.385],[0.642,0.335],[0.697,0.355],[0.762,0.446],[0.743,0.339],[0.667,0.258],[0.641,0.305],[0.598,0.316],[0.541,0.329]],true));
      poly('#bcc4c6',[[0.762,0.446],[0.785,0.392],[0.778,0.299],[0.764,0.223],[0.752,0.227],[0.766,0.309],[0.75,0.375]]);
      poly('#4b535b',[[0.637,0.315],[0.65,0.292],[0.656,0.234],[0.648,0.164],[0.629,0.112],[0.624,0.17],[0.627,0.251]]);
      poly('#22262b',[[0.437,0.519],[0.453,0.526],[0.467,0.515],[0.464,0.5],[0.444,0.497]]);
      poly('#22262b',[[0.506,0.548],[0.517,0.557],[0.527,0.549],[0.517,0.539]]);
      poly('#b9bfbf',[[0.594,0.572],[0.611,0.579],[0.618,0.565],[0.609,0.546],[0.597,0.549]]);
    }
  });
  // JetBlue's blue fuselage carries different artwork on the A220 and A321.
  const cobalt='#003eb4', aqua='#34c7ed', iris='#9161cf', mint='#00dfc7';
  const blueBody={
    base:cobalt,tail:cobalt,engines:cobalt,underwing:cobalt,
    title:['jetBlue',1.98,2.0,10.8,-0.69],ink:white,font:'Arial, sans-serif'
  };
  paint('jetblue',['a223'],{
    ...blueBody,tip:iris,dorsal:aqua,tail:white,
    extra(p,side){
      const arc=y=>10.5+0.45*y-0.36*y*y;
      for(const [offset,color] of [[0,white],[1.55,aqua],[3.35,cobalt],[5.1,iris],[5.43,white],[7.4,aqua],[9,cobalt],[10.8,white]]){
        wrap(p,side,color,y=>arc(y)-offset);
      }
    },
    draw({sweep}){
      // Hops. The arcs continue from the tail cone to the fin tip.
      const band=(color,x)=>sweep(color,[[x,0],[x+0.13,0.35],[x+0.2,0.69],[x+0.21,1]],[[0,0],[0.8,1]]);
      // Leave the entire trailing edge white, even at the swept tip.
      band(cobalt,0.59);
      band(iris,0.28);
      band(aqua,0.24);
    }
  });
  // The Mint leaf tiles use the same outline on the body and on the fin.
  function leaf(x,y,size,flip){
    const pts=[[0,0],[0.52,0],[0.78,0.06],[0.94,0.22],[1,0.48],[1,1],[0.48,1],[0.22,0.94],[0.06,0.78],[0,0.52]];
    return pts.map(([u,v])=>[x+size*(flip?1-u:u),y+size*v]);
  }
  paint('jetblue',['a321','a21n'],{
    ...blueBody,tip:mint,
    extra(p,side){
      const rows=[[navy,aqua,white,mint,navy],[mint,white,navy,aqua,white]];
      rows.forEach((row,j)=>row.forEach((color,i)=>{
        p.region(side,leaf(p.tail(12.5-i*2.53),-2.4+j*2.53,2.38,(i+j)%2),color);
      }));
    },
    draw({poly}){
      for(const [x,y,c,flip] of [[0,0,navy,0],[1,0,mint,1],[2,0,aqua,0],[0,1,aqua,1],[1,1,white,0],[2,1,navy,1],[1,2,navy,1],[2,2,mint,0]]){
        poly(c,leaf(0.01+x*0.36,y*0.35,0.334,flip));
      }
    }
  });
  paint('jetblue',['a320'],{
    title:['jetBlue',1.65,1.75,10.3,-0.47],ink:navy,tail:navy,engines:'#003987',tip:cobalt,
    draw({oval}){
      const dots=['#2f77ba','#7dd7f5','#144897','#55a9d9'];
      for(let j=0;j<6;j++) for(let i=0;i<7;i++){
        const x=0.05+i*0.17,y=0.07+j*0.17;
        if(x>0.8*y-0.14 && x<0.96+0.23*y) oval(dots[(i+3*j+i*j)%4],x,y,0.079);
      }
    }
  });
  // Traced from N295NV, N286NV and N820NV: a blue rear body behind a yellow and orange ribbon, and a sunrise up the tail.
  paint('allegiant',['a319','a320','b38m'],{
    tail:'#17479e', engines:'#17479e',
    paint(p,side) {
      const k=p.L/37.57, blue='#17479e', orange='#f0642a', yellow='#fbc81a';
      const at=pts=>smooth(pts.map(([s,y])=>[s*k,y]));
      const rear=[[19,2.3],[19.6,1.6],[20.2,1.1],[21.1,0.4],[22.3,-0.26],[24,-1.46],[25.2,-2.3]];
      p.region(side,[...at(rear),[p.L,-2.3],[p.L,2.3]],blue);
      p.region(side,at([[16.3,2.3],[17.2,1.7],[18.3,1.17],[19.7,0.34],[21.5,-0.86],[23.1,-1.8],[23.8,-2.3]]).concat(at(rear).reverse()),orange);
      p.region(side,at([[18.1,2.3],[18.9,1.55],[20.1,0.94],[21.1,0.4]]).concat(at(rear.slice(0,4)).reverse()),yellow);
      p.region(side,at([[21.7,-1],[22.7,-1.75],[23.1,-2.3]]).concat(at([[21.7,-1],[23.2,-1.75],[24,-2.3]]).reverse()),yellow);
      p.text(side,9.15,0.08,'alleg\u0131ant',1.12,blue,{span:6.7,weight:800,bold:7});
      // The sun rises over the i.
      p.onSide(side,p.across(side,9.15,0.5),1.13,g=>{
        for (const [color,size,n] of [[orange,1,15],[yellow,0.55,11]]) {
          g.fillStyle=color; g.beginPath(); g.moveTo(-1.15*size,0);
          for (let i=0; i<=2*n; i++) {
            const a=Math.PI*(1-i/(2*n)), r=size*(i%2 ? 1 : 0.6);
            g.lineTo(1.15*r*Math.cos(a),0.72*r*Math.sin(a));
          }
          g.lineTo(1.15*size,0); g.closePath(); g.fill();
        }
      });
      if ((p.spec.registration || '').trim()) p.text(side,p.tail(11.3),0.98,p.spec.registration,0.3,white,{span:1.75});
    },
    draw({poly},p) {
      const {g,W,H}=p, glow=side=>{   // yellow at the foot of the trailing edge, orange above
        const y=side>0?H:0, sun=g.createRadialGradient(0,y,0,0,y,H*0.3);
        sun.addColorStop(0,'#fdd01f'); sun.addColorStop(0.35,'#fbb11f'); sun.addColorStop(1,'#f0642a');
        return sun;
      };
      poly(glow,[[0.82,0],[0.95,0.57],[0.96,0.706],[0.956,0.833],[0.897,0.666],[0.83,0.495],[0.809,0.645],[0.791,0.779],[0.767,0.895],[0.75,0.717],[0.731,0.499],[0.699,0.625],[0.653,0.7],[0.599,0.745],[0.581,0.721],[0.605,0.599],[0.625,0.461],[0.556,0.539],[0.472,0.574],[0.438,0.527],[0.485,0.466],[0.534,0.387],[0.459,0.425],[0.377,0.443],[0.344,0.396],[0.403,0.35],[0.463,0.277],[0.346,0.278],[0.223,0.265],[0.191,0.229],[0.314,0.196],[0.425,0.151],[0.312,0.113],[0.195,0.079],[0.2,0]]);
    }
  });
  // Air Canada. The black mask follows the outer cockpit panes on each type.
  const carbon='#11141a', mapleRed='#e00821';
  function roundel(oval,maple,x,y,r){
    oval(mapleRed,x,y,r);
    oval(carbon,x,y,r*0.89);
    maple(mapleRed,x,y,r*0.84);
  }
  paint('aircanada',['a319','a320','a321','a223','b38m'],{
    tail:carbon,engines:carbon,tip:carbon,belly:carbon,
    paint(p,side){
      const panes=p.spec.cockpit.flat(), right=Math.max(...panes.map(v=>v[0]));
      const bottom=Math.min(...panes.map(v=>v[1]).filter(Number.isFinite));
      const top=Math.max(...panes.map(v=>v[1]).filter(Number.isFinite));
      p.region(side,[[0.98,top+0.14],[right+0.28,top+0.14],[right+0.26,top-0.07],
        [right+0.16,bottom+0.07],[right-0.03,bottom-0.07],[right-0.34,bottom-0.12],[0.94,bottom-0.12]],carbon);
      const x=p.spec.doors[0][0]+1.55,y=p.spec.windows[0].y1+0.19;
      p.text(side,x+4.36,y,'AIR CANADA',0.72,carbon,{span:9.3,weight:600,font:'Helvetica Neue, Arial, sans-serif'});
      // Small forward maple-leaf badge sits below the cabin windows.
      p.onSide(side,x,-0.39,g=>{
        g.fillStyle=g.strokeStyle=mapleRed;g.lineWidth=0.07;
        g.beginPath();g.arc(0,0,0.54,0,2*Math.PI);g.stroke();
        g.beginPath();maplePoints.forEach(([u,v])=>g.lineTo(0.46*u,0.49*v));g.fill();
      });
      const flag=p.tail(10.1);
      p.region(side,[[flag,0.92],[flag+0.57,0.92],[flag+0.57,1.22],[flag,1.22]],mapleRed);
      p.region(side,[[flag+0.14,0.92],[flag+0.43,0.92],[flag+0.43,1.22],[flag+0.14,1.22]],white);
      p.region(side,maplePoints.map(([u,v])=>[flag+0.285+0.13*u,1.07+0.14*v]),mapleRed);
    },
    draw({oval,maple}){
      roundel(oval,maple,0.635,0.351,0.206);
    }
  });
  // Aeroméxico 737s. Keep the title by the forward door, the flag clear
  // of the windows and the blue sweep anchored to the tail on both lengths.
  const amBlue='#092449', amRed='#d8102b';
  paint('aeromexico',['b738','b38m','b39m'],{
    base:'#fafbfc',tail:amBlue,tip:amBlue,wingletCap:amRed,lowerWinglet:amRed,engines:amBlue,underwing:'#e8eaed',
    paint(p,side){
      const door=p.spec.doors[0][0], x=door+1.32;
      const wave=window.Aircraft.curve([[x,-0.1],[x+3.2,-0.32],[x+5.3,-0.21],
        [x+9.4,0.58],[x+12.5,0.96],[x+14.7,1.01],[x+16,0.9]]);
      const edge=sign=>Array.from({length:41},(_,i)=>{
        const s=x+16*i/40;
        return [s,wave(s)+sign*0.113*Math.sin(Math.PI*i/40)];
      });
      p.region(side,edge(1).concat(edge(-1).reverse()),amRed);
      const sweep=window.Aircraft.curve([[0,1.23],[2,0.75],[4,-0.23],[5.1,-0.28],
        [6.5,0.09],[8.5,0.96],[10.5,1.63],[12.5,1.93]]);
      for(const [offset,col] of [[0,'#0075be'],[0.16,amBlue]]){
        const pts=Array.from({length:51},(_,i)=>[p.tail(i/4),sweep(i/4)+offset]);
        p.region(side,[...pts,[p.tail(12.5),3],[p.L,3]],col);
      }
      p.text(side,x+3.15,0.79,'AEROMEXICO',0.61,amBlue,
        {span:6.44,font:'Helvetica Neue, Arial, sans-serif',weight:700});
      p.onSide(side,x+7.12,1.02,g=>{
        for(const [i,col] of ['#006847',white,amRed].entries()){
          g.fillStyle=col;g.fillRect((i-1.5)*0.24,-0.2,0.24,0.4);
        }
        g.fillStyle='#a77b39';g.beginPath();g.arc(0,0,0.062,0,Math.PI*2);g.fill();
      });
      p.text(side,2.67,-0.66,p.spec.name.includes('MAX')?'737 MAX':'737-800',0.12,amBlue,{span:0.83,italic:true});
    },
    draw({poly,oval,stripe}){
      stripe(amRed,[[0,0.973],[1,0.973],[1,1],[0,1]]);
      // Eagle warrior profile, negative-space eye and stepped feathers.
      poly(white,smooth([[0.305,0.31],[0.326,0.36],[0.38,0.383],[0.46,0.37],
        [0.40,0.392],[0.445,0.419],[0.56,0.43],[0.64,0.417],[0.627,0.396],
        [0.70,0.323],[0.776,0.239],[0.77,0.195],[0.713,0.192],[0.71,0.136],
        [0.653,0.136],[0.65,0.063],[0.565,0.082],[0.507,0.15],
        [0.495,0.289],[0.463,0.327],[0.385,0.336]],true));
      poly(amBlue,[[0.381,0.389],[0.478,0.393],[0.438,0.368]]);
      poly(white,[[0.353,0.311],[0.392,0.289],[0.424,0.31],[0.463,0.305],
        [0.478,0.282],[0.473,0.192],[0.455,0.164],[0.378,0.164],
        [0.366,0.178],[0.365,0.228],[0.335,0.236]]);
      oval('#d2dce6',0.438,0.23,0.018,0.021);
      for(const [x,y] of [[0.64,0.322],[0.604,0.289],[0.577,0.257],[0.557,0.225],
        [0.535,0.192],[0.529,0.16],[0.52,0.128],[0.522,0.096]])
        poly(amBlue,[[x,y],[0.8,y],[0.8,y-0.012],[x,y-0.014]]);
    }
  });
  // Traced from HP-9814CMP: white and gold arcs over a blue tail, a gold line and small titles above the windows.
  paint('copa',['b737','b738','b38m','b39m'],{
    tail:'#12349b', dorsal:white, engines:'#f1f2f2', belly:'#c9cdd1',
    paint(p,side) {
      const L=p.L, blue='#1540a0', line=window.Aircraft.curve([[0,-0.42],[L-16,-0.45],[L-8,-0.72],[L-3,-0.95],[L,-1]]);
      p.below(side,line,0,L-3.4,'#cf9d4c');
      p.below(side,s=>line(s)-0.1,0,L,'#d5d8da');
      p.text(side,10.85,0.8,'CopaAirlines',0.68,blue,{span:6.7,bold:4});
      if ((p.spec.registration || '').trim()) p.text(side,p.tail(11.6),-1.12,'HP-'+(p.spec.name.includes('MAX') ? '9814' : '1854')+'CMP',0.34,blue,{span:2.5});
    },
    draw({sweep}) {
      const gold='#e2a84f';
      sweep(white,[[0.16,0.051],[0.244,0.124],[0.348,0.193],[0.455,0.239],[0.554,0.262],[0.645,0.262],[0.728,0.233],[0.787,0.187],[0.818,0.138]],[[0.175,0.053],[0.246,0.104],[0.341,0.158],[0.448,0.2],[0.537,0.222],[0.617,0.229],[0.699,0.211],[0.763,0.176],[0.801,0.135]]);
      sweep(white,[[0.347,0.039],[0.418,0.086],[0.505,0.124],[0.594,0.141],[0.685,0.137],[0.768,0.107],[0.805,0.073]],[[0.382,0.041],[0.42,0.06],[0.498,0.092],[0.577,0.106],[0.647,0.104],[0.709,0.089],[0.761,0.06]]);
      sweep(white,[[0.224,0.266],[0.306,0.311],[0.403,0.349],[0.503,0.371],[0.594,0.374],[0.667,0.359],[0.731,0.325],[0.781,0.269],[0.813,0.167]],[[0.162,0.189],[0.29,0.272],[0.387,0.313],[0.486,0.335],[0.567,0.341],[0.638,0.334],[0.701,0.31],[0.755,0.272],[0.813,0.167]]);
      sweep(white,[[0.367,0.447],[0.432,0.46],[0.503,0.465],[0.575,0.462],[0.639,0.443],[0.693,0.407],[0.733,0.36],[0.754,0.322]],[[0.335,0.41],[0.395,0.428],[0.465,0.438],[0.547,0.438],[0.62,0.429],[0.673,0.406],[0.717,0.364],[0.754,0.322]]);
      sweep(white,[[0.436,0.533],[0.496,0.527],[0.561,0.504],[0.604,0.481],[0.632,0.459]],[[0.418,0.511],[0.467,0.515],[0.518,0.514],[0.578,0.49],[0.632,0.459]]);
      sweep(gold,[[0.25,0.307],[0.282,0.338],[0.369,0.379],[0.468,0.407],[0.579,0.423],[0.681,0.427],[0.784,0.423],[0.908,0.4]],[[0.224,0.27],[0.305,0.315],[0.393,0.353],[0.491,0.387],[0.601,0.407],[0.703,0.415],[0.805,0.411],[0.908,0.4]]);
      sweep(gold,[[0.405,0.493],[0.468,0.507],[0.549,0.517],[0.652,0.519],[0.735,0.513],[0.839,0.493]],[[0.382,0.466],[0.45,0.482],[0.53,0.499],[0.612,0.505],[0.694,0.504],[0.839,0.493]]);
      sweep(gold,[[0.488,0.594],[0.581,0.598],[0.685,0.594],[0.748,0.584],[0.796,0.574]],[[0.475,0.575],[0.562,0.584],[0.645,0.585],[0.728,0.581],[0.796,0.574]]);
    }
  });
  // Viva's 2024 design, based on both sides of the A320. All stations are
  // measured from the nose or tail so the same paint fits the A321 stretch.
  // https://commons.wikimedia.org/wiki/File:XA-VDJ_A320,_Viva,_Toluca_03-04-26_(55162395950).jpg
  // https://commons.wikimedia.org/wiki/File:VIVA320VER.jpg
  const vivaGreen='#00af69', vivaLime='#b9df1b', vivaRed='#eb1b25';
  const vivaHeart = smooth([[0,.02],[-.15,.09],[-.22,.22],[-.18,.37],[-.04,.45],
    [.22,.46],[.39,.42],[.45,.28],[.44,.01],[.38,-.13],[.24,-.19],[.09,-.13]],true);
  const disc = (x,y,r) => Array.from({length:56},(_,i)=>{
    const a=i*Math.PI/28;
    return [x+r*Math.cos(a),y+r*Math.sin(a)];
  });
  function vivaTitle(p,side) {
    // The rounded V and single-storey a cross the windows. Project each
    // outline onto the cabin before glazing, including the hollow lime mark.
    const glyph=(points,color=vivaGreen)=>p.region(side,points.map(([x,y])=>
      [p.across(side,9.03,(x-1.80)*1.55),-.28+y*1.53]),color);
    for (const x of [0,1.55]) {
      const v=[[0,1],[.248,1],[.504,.266],[.76,1],[1.01,1],[.687,.124]];
      v.push(...smooth([[.687,.124],[.62,.026],[.505,-.01],[.39,.026],[.323,.124]]).slice(1));
      glyph(v.map(([u,y])=>[u+x,y]));
    }
    glyph([[1.14,0],[1.37,0],[1.37,1],[1.14,1]]);
    glyph(disc(3.08,.5,.512));
    glyph([[3.38,0],[3.61,0],[3.61,1],[3.38,1]]);
    glyph(disc(3.09,.5,.302),white);
    for(const [size,color] of [[.86,vivaLime],[.50,white]])
      glyph(vivaHeart.map(([x,y])=>[3.73+(x-.12)*size,1.12+(y-.13)*size*.84]),color);
  }
  paint('viva',['a320','a321','a21n'],{
    tail:white,dorsal:white,tip:vivaGreen,engines:vivaGreen,underwing:'#e7ebed',
    paint(p,side) {
      vivaTitle(p,side);
      // The lowest roundel wraps around the aft door and under the belly.
      const aft = p.tail(7.46);
      p.region(side,disc(aft,-.58,1.56),vivaGreen);
      p.region(side,vivaHeart.map(([x,y])=>[aft+.39+1.2*x,-.24+1.2*y]),white);
      p.region(side,disc(p.tail(4.55),2.43,1.56),vivaLime);
      // The flag sits above the last windows. Never paint the simulator's
      // placeholder US registration on a Mexican aircraft.
      const flag=p.tail(10.86);
      for(const [i,color] of ['#006848',white,'#ce1126'].entries()){
        const x=flag+.23*(side>0 ? 2-i : i);
        p.region(side,[[x,.99],[x+.23,.99],[x+.23,1.36],[x,1.36]],color);
      }
      p.region(side,disc(flag+.345,1.17,.066),'#997241');
      const reg=p.spec.registration || '';
      if(/^XA-[A-Z]{3}$/.test(reg)) p.text(side,flag-.1,.02,reg,.28,'#22262c',{span:1.77});
    },
    draw(_,p) {
      // Use the A320 fin's own swept section, in metres. Hearts point
      // towards the trailing edge on both faces, unlike the cabin text.
      for(const [x,y,color] of [[33.02,2.43,vivaLime],[35.43,5.87,vivaRed]]){
        p.poly(color,disc(x,y,1.56),fleet.a320.fin);
        p.poly(white,vivaHeart.map(([u,v])=>[x+.19+1.20*u,y+.35+1.20*v]),fleet.a320.fin);
      }
    }
  });
  // Porter E195-E2, C-GKQK and C-GKON. Use the same rounded lowercase
  // lettering on the cabin and the swept fin, in units of one x-height.
  const porterBlue='#081f48';
  const porterMark=(()=>{
    const arc=(x,r,a=0,b=2*Math.PI)=>Array.from({length:25},(_,i)=>{
      const t=a+(b-a)*i/24;
      return [x+r*Math.cos(t),0.5+r*Math.sin(t)];
    });
    const r=x=>[[x,0],[x,1],[x+0.16,1],[x+0.16,0.8],
      ...smooth([[x+0.16,0.8],[x+0.34,0.97],[x+0.57,1.02]]),
      ...smooth([[x+0.57,0.84],[x+0.3,0.76],[x+0.17,0.48]]),[x+0.17,0]];
    const paths=[
      [[0,-0.38],[0,1],[0.16,1],[0.16,0.82],...arc(0.55,0.51,2.46,-2.46),[0.17,0.17],[0.17,-0.38]],
      arc(0.55,0.34),arc(1.72,0.51),arc(1.72,0.34),r(2.4),
      [[3.07,1],[3.26,1],[3.26,1.31],[3.43,1.31],[3.43,1],[3.72,1],[3.72,0.85],[3.43,0.85],
        ...smooth([[3.43,0.27],[3.49,0.15],[3.72,0.15]]),...smooth([[3.72,0],[3.38,0.02],[3.26,0.26]]),[3.26,0.85],[3.07,0.85]],
      [...arc(4.35,0.51,-0.09,5.76),...arc(4.35,0.34,5.76,3.01)],
      arc(4.35,0.34,0.28,2.86),r(5.03)
    ];
    return (g,project)=>{
      g.beginPath();
      for(const path of paths){
        g.moveTo(...project(...path[0]));
        for(let i=1;i<path.length;i++) g.lineTo(...project(...path[i]));
        g.closePath();
      }
      g.fill('evenodd');
    };
  })();
  paint('porter',['e295'],{
    tail:porterBlue,engines:white,underwing:'#989fa6',
    paint(p,side){
      const edge=s=>-1.08+0.05*Math.max(0,s-28);
      for(const [offset,color] of [[0,'#adb5bc'],[0.06,white],[0.10,'#848e99']])
        p.below(side,s=>edge(s)-offset,0,p.L,color);
      for(const [s,y,size] of [[9.83,-0.62,0.655],[2.89,-0.18,0.165]]){
        p.onSide(side,s,y,g=>{
          g.fillStyle=porterBlue;
          porterMark(g,(x,y)=>[(x-2.8)*size,y*size]);
        });
      }
      const flag=p.spec.doors[1][0]+1.42;
      p.region(side,[[flag,0.45],[flag+0.66,0.45],[flag+0.66,0.78],[flag,0.78]],mapleRed);
      p.region(side,[[flag+0.16,0.45],[flag+0.5,0.45],[flag+0.5,0.78],[flag+0.16,0.78]],white);
      p.region(side,maplePoints.map(([u,v])=>[flag+0.33+0.145*u,0.615+0.15*v]),mapleRed);
      if(p.spec.registration) p.text(side,flag+1.65,0.45,p.spec.registration,0.32,porterBlue,{span:1.74});
    },
    draw(_,p){
      // Stagger diagonal rows and reverse the reading direction across the fin.
      for(const side of [-1,1]) for(let row=0;row<15;row++){
        p.g.fillStyle=row%2 ? '#9cbbd4' : '#edf7ff';
        for(let col=-1;col<3;col++){
          const u=col*1.57+(row%2)*0.785, v=row*0.57;
          porterMark(p.g,(x,y)=>{
            const along=u-side*(x-2.8)*0.235, across=v+y*0.235;
            return p.project(side,(across+along)*Math.SQRT1_2,(across-along)*Math.SQRT1_2);
          });
        }
      }
    }
  });
  paint('suncountry',['b738'],{
    title:['SUN COUNTRY',1.14,1.16,12,0.05], base:'#fa6820', ink:white, engines:'#14305d', tail:'#102d60',
    draw({oval,rays}) {
      rays('#ff7226',0.665,0.418,10,0.128,0.354);
      rays(white,0.665,0.418,10,0.122,0.242,Math.PI/10);
      oval(white,0.665,0.418,0.129); oval('#ff7226',0.665,0.418,0.1);
    }
  });
  const midnight='#041d46', spruce='#008b95';
  paint('westjet',['b737','b738','b38m'],{
    tail:midnight,engines:white,tip:midnight,
    paint(p,side){
      const curve=y=>11.35-2*y+0.2*y*y;
      wrap(p,side,spruce,curve);
      wrap(p,side,midnight,y=>curve(y)-1.33+0.47*y);
      p.text(side,10.12,0.24,'WESTJET',1.24,midnight,{span:8.22,weight:900,bold:3,italic:true,font:'Arial Black, Arial, sans-serif'});
      p.text(side,17.75,1.02,'The Spirit of Canada',0.34,midnight,{span:4.8});
    },
    draw({poly}){
      // Faceted maple leaf with a silver chevron sweeping through its stem.
      poly(spruce,[[0.04,0.1],[0.54,0.64],[0.62,0.57],[0.81,0.84],[0.88,0.56],[1.04,0.63],[0.96,0.36]]);
      poly('#00677b',[[0.14,0.15],[0.97,0.41],[0.62,0.56]]);
      poly(spruce,[[0.54,0],[0.97,0.4],[0.88,0]]);
      poly('#e6edf1',[[0,0.1],[0.97,0.43],[0.58,0],[0.47,0],[0.71,0.23]]);
    }
  });
  const royal='#123d85', gold='#ffc338', scarlet='#c31631', green='#00804f';
  // Sir Turtle faces the nose on both sides of the forward door.
  function turtle(p,side){
    const shape=(color,points)=>p.region(side,points.map(([x,y])=>[6.61+x,0.19+y]),color);
    shape(scarlet,[[0,0.55],[0.96,0.97],[0.85,0.67],[1,0.4],[0.57,0.56],[0,0.37]]);
    shape(navy,[[-0.28,0.4],[-0.61,0.61],[-0.56,0.86],[-0.13,1.09],[0.33,0.94],[0.31,0.56],[0.12,0.4],[0.55,0.18],[0.68,-0.36],[0.35,-0.64],[0.46,-0.93],[0.17,-0.94],[-0.09,-0.6],[-0.42,-0.97],[-0.68,-0.88],[-0.32,-0.41],[-0.29,0.08],[-0.7,-0.15],[-0.73,0.07]]);
    shape(green,[[-0.66,0.66],[-0.43,0.78],[0.12,0.76],[0.03,0.51],[-0.23,0.48],[-0.61,0.53]]);
    shape(white,[[-0.36,0.74],[-0.21,0.75],[-0.22,0.61],[-0.35,0.63]]);
    shape(navy,[[-0.35,0.73],[-0.29,0.73],[-0.31,0.64],[-0.36,0.65]]);
    shape(scarlet,[[-0.6,0.8],[-0.16,1.03],[0.24,0.91],[0.29,0.77]]);
    shape(gold,[[0.12,0.29],[0.45,0.14],[0.6,-0.25],[0.23,-0.49],[0,-0.34]]);
    shape(green,[[0.19,0.15],[0.39,0.04],[0.49,-0.24],[0.23,-0.37],[0.1,-0.22]]);
    shape(scarlet,[[-0.4,0.43],[0.21,0.48],[0.23,0.26],[-0.38,0.31]]);
  }
  paint('cayman',['b38m'],{
    tail:royal,dorsal:scarlet,engines:white,tip:royal,
    paint(p,side){
      turtle(p,side);
      p.text(side,12.36,0.88,'Cayman Airways',0.74,navy,{span:9.17,italic:true,font:'Georgia, Times New Roman, serif'});
      wrap(p,side,scarlet,y=>5.45+1.6*y);
      wrap(p,side,gold,y=>4.91+1.6*y);
      wrap(p,side,royal,y=>3.91+1.6*y);
      for(const y of [0.24,1.25]){
        const wave=Array.from({length:16},(_,i)=>[p.tail(3.91+1.6*y)*(1-i/15)+p.L*i/15,y+0.13*Math.sin(i*0.84)]);
        p.region(side,wave.concat(wave.map(([x,h])=>[x,h-0.43]).reverse()),white);
      }
    },
    draw({poly,sweep,oval}){
      // The Cayman shield fills the fin, with three gold-edged stars over waves.
      for(const y of [-0.02,0.23,0.48]){
        const wave=Array.from({length:10},(_,i)=>[i*0.12,y+0.035*Math.cos(i*Math.PI/1.6)]);
        sweep(white,wave.map(([x,h])=>[x,h+0.119]),wave);
      }
      const star=(x,y,r)=>Array.from({length:10},(_,i)=>{
        const a=i*Math.PI/5,d=i%2?r*0.44:r;
        return [x+Math.sin(a)*d,y+Math.cos(a)*d];
      });
      for(const [x,y] of [[0.42,0.36],[0.79,0.38],[0.6,0.104]]){
        poly(gold,star(x,y,0.19));poly(green,star(x,y,0.169));
      }
      poly(scarlet,[[0.41,0.61],[1,0.61],[1.09,1],[0.74,1]]);
      poly(gold,[[0.53,0.7],[0.67,0.75],[0.65,0.85],[0.74,0.8],[0.85,0.78],[0.88,0.89],[0.98,0.83],[0.93,0.76],[1,0.67],[0.92,0.67],[0.84,0.72],[0.74,0.71],[0.64,0.65]]);
      oval(gold,0.91,0.86,0.055);
      poly(gold,[[0.86,0.87],[0.96,0.9],[0.96,0.82],[0.84,0.82]]);
      poly(scarlet,[[0.89,0.86],[0.88,0.84],[0.92,0.84],[0.92,0.86]]);
      poly(gold,[[0.75,0.74],[0.74,0.85],[0.8,0.89],[0.79,0.83],[0.765,0.82],[0.79,0.73]]);
    }
  });
})();
