// Shared by the server, viewer and saved-board launcher. Older captures lack
// FlightAware's operation type, so also require a passenger airline identifier.
(() => {
  const allowed=new Set(('WN SWA DL DAL AA AAL UA UAL AS ASA F9 FFT BA BAW B6 JBU G4 AAY AC ACA AM AMX LH DLH KL KLM CM CMP VB VIV PD POE SY SCX WS WJA KX CAY '+
    'OO SKW OH JIA MQ ENY YX RPA 9E EDV YV ASH QX QXE PT PDT').split(' '));
  // Public fleet records checked in December 2026 (docs/SOURCES.md).
  // Only match individual airframes. A registration suffix can span several partners.
  const fleet=new Map();
  for(const [type,brand,tails] of [
    ['E175','delta','N243SY N244SY N250SY N253SY N286SY N316SY N322SY N323SY N326SY N327SY N603CZ N604CZ'],
    ['E175','united','N139SY N152SY N153SY N165SY N85369'],
    ['E175','american','N513SY N514SY N516SY N517SY'],
    ['E175','alaska','N185SY N409SY'],
    ['CRJ7','american','N708SK N715SK N751SK N770SK'],
    ['CRJ9','delta','N831SK N834SK N840SK']
  ]) for(const tail of tails.split(' ')) fleet.set(type+'/'+tail,brand);
  function skyWestPaint(type,registration,at){
    if(!Number.isFinite(at) || at<Date.UTC(2026,11,1) || at>=Date.UTC(2027,3,1)) return;
    const model=['E75L','E75S'].includes(type)?'E175':type;
    return fleet.get(model+'/'+String(registration||'').trim().toUpperCase().replace(/^N-/,'N'));
  }
  // Radio callsigns with a trailing letter can have completely different
  // ticket numbers. Share the verified AUS mapping with the board matcher.
  function skyWestAlias(ident,type,at){
    if(!['E75L','E75S','E175'].includes(type) ||
       !(at>=Date.UTC(2026,11,21,6) && at<Date.UTC(2027,0,4,6))) return;
    if(ident==='SKW107K' || ident==='OO107K')
      return {service:'DAL3772',ticket:'DL3772',leg:'AUS-JAX'};
  }
  // Public reference list, never populated from observations. Only the
  // design key crosses the live feed boundary, never the raw registration.
  const designs=new Map([
    ['SWA','B738','N8655D','new-mexico'],
    ['SWA','B38M','N9019R','florida'],
    ['SWA','B738','N8681M','triple-crown'],
    ['FFT','A20N','N318FR','flower'],
    ['FFT','A21N','N670FR','kevin'],
    ['SWA','B738','N500WR','freedom'],
    ['SWA','B38M','N8710M','imua'],
    ['SWA','B738','N8653A','california'],
    ['SWA','B738','N8660A','lone-star'],
    ['AAL','B738','N915NN','twa'],
    ['SWA','B738','N8646B','nevada'],
    ['SWA','B738','N8690A','colorado'],
    ['SWA','B38M','N8977G','louisiana'],
    ['SWA','B38M','N1776R','independence'],
    ['SWA','B738','N8619F','illinois'],
    ['AAL','B738','N905NN','astrojet'],
    ['SWA','B737','N955WN','arizona'],
    ['SWA','B738','N8555Z','tennessee'],
    ['SWA','B737','N280WN','missouri'],
    ['SWA','B737','N214WN','maryland'],
    ['SWA','B38M','N8719Q','liberty'],
    ['ASA','B39M','N933AK','kraken'],
    ['JBU','A320','N746JB','jets'],
    ['JBU','A320','N531JL','blue-finest'],
    ['JBU','A320','N615JB','blue-bravest'],
    ['JBU','A320','N706JB','spotlight'],
    ['FFT','A20N','N330FR','junior'],
    ['FFT','A21N','N680FR','spirit'],
    ['FFT','A321','N710FR','fallon'],
    ['SWA','B38M','N872CB','canyon-blue'],
    ['UAL','B739','N75435','continental'],
    ['AAL','B738','N916NN','reno-air'],
    ['AAL','A321','N580UW','america-west'],
    ['UAL','B738','N78285','stars-stripes'],
  ].map(([carrier,type,tail,key])=>[carrier+'/'+type+'/'+tail,key]));
  function specialPaint(carrier,type,registration){
    const tail=String(registration||'').trim().toUpperCase().replace(/^N-/,'N');
    return designs.get(carrier+'/'+type+'/'+tail);
  }
  function passenger(f) {
    if(f.operation && f.operation!=='Airline') return false;
    const id=String(f.ident||'').replace(/\s/g,'').toUpperCase();
    const code=id.match(/^([A-Z]{3}|[A-Z0-9]{2})\d+[A-Z]?$/)?.[1];
    const op=String(f.operator||code||'').trim().toUpperCase();
    return allowed.has(code) && allowed.has(op) && !/^(?:C208|B76[37]F|B77F|C172|GLF\d|CL3\d|C25.|E55P|C750|FA50|GLEX|BE40)$/i.test(f.type);
  }
  // Only known passenger jets. Never infer propulsion or size from an
  // unknown code. Prefer the exact fleet entry as Ace adds new models.
  const substitute=Object.freeze({
    A20N:'a320',BCS1:'a223',E90:'e175',E95:'e175',E190:'e175',E195:'e175',
    E290:'e295',CRJX:'crj9',B736:'b737',B37M:'b38m',B3XM:'b39m',
    B77W:'b772',B788:'b789',B78X:'b789',A359:'a35k',B752:'a321',
    B753:'a321',B762:'b772',B763:'b772',B764:'b772',B77L:'b772',
    A332:'b772',A333:'b772',A338:'b789',A339:'b789'
  });
  const aliases=Object.freeze({BCS3:'a223',E75L:'e175',E75S:'e175',E70:'e170',E170:'e170',E175:'e175'});
  function filterBoard(board){
    const result={...board};
    for(const k of ['arrivals','departures','scheduledArrivals','scheduledDepartures']){
      result[k]=(board[k]||[]).filter(passenger);
    }
    return result;
  }
  // Keep real gate events across overlapping board pages. Never project
  // yesterday's aircraft onto today's ramp, or carry predicted positions.
  function reconcile(board,prior) {
    const next=filterBoard(board),now=Date.parse(board.fetched);
    const previous=Date.parse(prior?.fetched);
    const windowMs=90*60000;
    if(!Number.isFinite(now)||!Number.isFinite(previous)||previous>=now ||
        now-previous>windowMs || prior.airport!==board.airport) return next;
    for(const [list,scheduled,event] of [['arrivals','scheduledArrivals','actualIn'],['departures','scheduledDepartures','actualOut']]){
      const identity=f=>[f.ident,f.registration,f[event]].join('/');
      const seen=new Set([...next[list],...next[scheduled]].map(identity));
      for(const f of [...(prior[list]||[]),...(prior[scheduled]||[])]){
        const at=Date.parse(f[event]);
        if(!passenger(f)||!Number.isFinite(at)||at>previous||now-at>windowMs||seen.has(identity(f))) continue;
        if(next[list].some(n=>n.ident===f.ident && (n.cancelled||n.diverted))) continue;
        next[list].push(f);
        seen.add(identity(f));
      }
    }
    return next;
  }
  if(typeof module!=='undefined') module.exports={passenger,substitute,aliases,filterBoard,reconcile,skyWestPaint,skyWestAlias,specialPaint};
  if(typeof window!=='undefined') window.AUS.commercial={passenger,substitute,aliases,filterBoard,skyWestPaint,skyWestAlias,specialPaint};
})();
