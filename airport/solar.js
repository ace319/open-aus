// Approximate solar coordinates (USNO, https://aa.usno.navy.mil/faq/sun_approx).
// Use UTC for the orbit and the airport's longitude for the hour angle.
// The visitor's timezone and the simulation speed never enter the calculation.
(() => {
  const AUS=window.AUS, rad=Math.PI/180, latitude=30.1945*rad, longitude=-97.6699;
  const {sin,cos,asin,atan2}=Math;
  const local=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
  const clock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  function minute(ms){
    const [h,m]=local.format(ms).split(':').map(Number);
    return h*60+m;
  }
  function preview(ms,minutes){
    // Correct once for the offset change on a daylight-saving transition.
    const t=Math.floor(ms/60000)*60000+(minutes-minute(ms))*60000;
    const delta=minutes-minute(t);
    const corrected=t+(delta>720?delta-1440:delta< -720?delta+1440:delta)*60000;
    return minute(corrected)===minutes?corrected:t;
  }
  function position(ms){
    const d=ms/86400000-10957.5;
    const g=(357.529+0.98560028*d)*rad, q=(280.459+0.98564736*d)*rad;
    const l=q+rad*(1.915*sin(g)+0.020*sin(2*g)), e=(23.439-0.00000036*d)*rad;
    const ra=atan2(cos(e)*sin(l),cos(l)), dec=asin(sin(e)*sin(l));
    const h=(ms%86400000/240000-180+longitude)*rad+q-ra;
    const x=-cos(dec)*sin(h), y=sin(latitude)*sin(dec)+cos(latitude)*cos(dec)*cos(h);
    const z=sin(latitude)*cos(dec)*cos(h)-cos(latitude)*sin(dec);
    const elevation=asin(y)/rad;
    const phase=elevation< -8?'Night':elevation< -0.833?(x>0?'Dawn':'Dusk'):
      elevation<6?(x>0?'Sunrise':'Sunset'):'Daylight';
    return {x,y,z,elevation,phase};
  }
  const fixed=typeof location!=='undefined' && Object.hasOwn(AUS.LOOKS,new URLSearchParams(location.search).get('look'));
  AUS.solar={position,minute,preview,clock,auto:!fixed};
  if(!fixed && typeof document!=='undefined'){
    const {elevation}=position(Date.now());
    document.body?.classList.toggle('after-dark',elevation< -3);
  }
})();
