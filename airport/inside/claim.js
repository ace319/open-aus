// One list drives both the monitors and the walking guide. A real board
// without an assignment stays unassigned. Estimates are for replay only.
(() => {
  const {AUS}=window;
  const clock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hour:'numeric',minute:'2-digit'});
  const overseas=new Set('AMS FRA LHR PTY MEX CUN GDL MTY BJX SJD PVR GCM PUJ SJO LIR MBJ CZM SAP SAL QRO'.split(' '));
  function estimate(row,arrivals){
    if(overseas.has(row.code)) return 8;
    const airline=row.number.slice(0,2);
    // Typical use on the sampled board, never a fixed airline reservation.
    if(airline==='WN') {
      // Use the second Southwest belt when flights arrive close together.
      const overlap=arrivals.some(other=>other.number.startsWith('WN') && other.number!==row.number &&
        other.at<row.at && row.at-other.at<5*60000);
      return overlap?5:4;
    }
    if(['DL','9E'].includes(airline)) return 2;
    if(['AA','MQ','OH'].includes(airline)) return 3;
    if(['UA','YV','AS','B6','F9','G4'].includes(airline)) return 1;
    return Number(row.gate)>20?6:7;
  }
  AUS.inside.claimRows=(report,now)=>{
    if(!report || !Number.isFinite(report.asOf) || Math.abs(now-report.asOf)>=120000) return [];
    return (report.arrivals||[]).filter(r=>r.at>=now-30*60000 && r.at<=now+3600000 &&
      !/cancel|divert/i.test(r.status)).map(r=>{
      const assigned=Number.isInteger(r.carousel) && r.carousel>=1 && r.carousel<=8;
      const estimated=!assigned && !!report.replay;
      return {number:r.number,code:r.code,city:AUS.routeData?.cities[r.code] || r.city || r.code || 'Pending',
        at:r.at,time:clock.format(r.at),status:r.status,estimated,
        carousel:assigned?r.carousel:estimated?estimate(r,report.arrivals):null};
    }).sort((a,b)=>a.at-b.at || a.number.localeCompare(b.number));
  };

  AUS.inside.claimDisplays=(plan,{box,texture,panel,dark,label})=>{
    // A single atlas serves both sides of all eight signs. Redraw on
    // changes only, independent of the animation loop for moving cases.
    const W=768,H=320;
    const screen=texture(W*2,H*4,()=>{});
    const c=screen.map.image.getContext('2d');
    for(const b of plan.belts){
      const i=b.number-1, x=b.number===8?b.x:b.x+1.58,z=b.number===8?-49:b.z;
      const y=b.number===8?2.32:2.34;
      const w=3.42,h=1.425,depth=b.number===8?.26:.91;
      box(x,y,z,w+.12,h+.12,depth,dark);
      if(b.number!==8) panel(label('Baggage Claim',b.number),x,y,z-depth/2-.012,w,w/4,Math.PI);
      for(const dir of [-1,1]){
        // Suspend the curb-facing monitor in front of the guitars so the
        // flight numbers stay readable from the entrance and at the belt.
        const front=dir<0 && b.number!==8;
        if(front){
          box(b.x,2.64,b.z-5.55,3.08,1.32,.18,dark);
          for(const side of [-1,1]) box(b.x+side*1.14,7.25,b.z-5.55,.041,7.92,.041,dark);
        }
        const face=front?panel(screen,b.x,2.64,b.z-5.65,2.98,1.24,Math.PI):
          panel(screen,x,y,z+dir*(depth/2+.012),w,h,dir>0?0:Math.PI);
        const uv=face.geometry.attributes.uv;
        for(let j=0;j<uv.count;j++) uv.setXY(j,(i%2+uv.getX(j))/2,(3-Math.floor(i/2)+uv.getY(j))/4);
      }
    }
    let previous='';
    function update(rows,turn,replay,selected,updating){
      const pages=plan.belts.map(b=>{
        const list=rows.filter(r=>r.carousel===b.number);
        const index=list.findIndex(r=>r.number===selected?.number && r.at===selected.at);
        const start=index>=0?Math.floor(index/3)*3:turn%Math.max(1,Math.ceil(list.length/3))*3;
        return list.slice(start,start+3);
      });
      const stamp=JSON.stringify([pages,replay,selected,updating]);
      if(stamp===previous) return false;
      previous=stamp;
      const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
      const text=(s,x,y,size,width,color='#fff',weight=600)=>{
        c.fillStyle=color;c.font=weight+' '+size+'px Arial';c.fillText(s,x,y,width);
      };
      c.textBaseline='middle';
      pages.forEach((list,i)=>{
        c.save();c.translate((i%2)*W,Math.floor(i/2)*H);
        rect(0,0,W,H,'#081d35');rect(0,0,W,77,'#13395c');rect(0,0,90,77,'#ffca50');
        text(i+1,27,43,63,47,'#081d35',800);
        text(i===7?'International':'Baggage Claim',111,41,43,348);
        text(replay?'REPLAY · EST.':'ARRIVALS',510,42,28,240,'#ffda82');
        if(!list.length){
          text(updating?'Updating flight information…':'No flights assigned',32,167,45,700);
          text(updating?'Actualizando vuelos…':'Sin vuelos asignados',32,226,31,655,'#aed0ec',400);
        }
        list.forEach((r,j)=>{
          const top=78+j*80;
          rect(0,top,W,78,r.number===selected?.number && r.at===selected.at?'#006859':j%2?'#0c2947':'#123356');
          text(r.number,19,top+41,41,159,'#ffd978');
          text(r.city,203,top+41,43,355);
          text(r.time,578,top+42,32,174,'#d8edf8',500);
        });
        c.restore();
      });
      screen.map.needsUpdate=true;
      return true;
    }
    return {update};
  };
})();
