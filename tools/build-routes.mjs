// Run offline with the public Virtual Radar Server SQLite extract. Extract
// passenger legs serving Austin and plausible high-altitude crossings.
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import commercial from '../airport/commercial.js';

if(!process.argv[2]) throw Error('Pass the path to vrs-standing-data.sqb');
const db=new DatabaseSync(process.argv[2],{readOnly:true});
const {CreatedUtc}=db.prepare('SELECT CreatedUtc FROM DatabaseVersion').get();
const routes=db.prepare('SELECT RouteId,Callsign,FromAirportId,ToAirportId FROM Route ORDER BY Callsign');
const stops=db.prepare('SELECT AirportId FROM RouteStop WHERE RouteId=? ORDER BY SequenceNo');
const airports=new Map();
for(const a of db.prepare('SELECT AirportId,Icao,Iata,Location,Latitude,Longitude FROM Airport').iterate())
  airports.set(a.AirportId,a);
const aus=[...airports.values()].find(a=>a.Icao==='KAUS');
const names={PTY:'Panama City',GCM:'Grand Cayman',MFE:'McAllen',XNA:'Northwest Arkansas',FRA:'Frankfurt',MDW:'Chicago Midway'};
// Also name airports used by dated flights absent from the standing routes.
const cities={BDL:'Hartford / Bradley'},legs={},crossings={};
const rad=Math.PI/180;
function bearing(a,b){
  const dl=(b.Longitude-a.Longitude)*rad;
  return Math.atan2(Math.sin(dl)*Math.cos(b.Latitude*rad), Math.cos(a.Latitude*rad)*Math.sin(b.Latitude*rad)-
    Math.sin(a.Latitude*rad)*Math.cos(b.Latitude*rad)*Math.cos(dl));
}
function nearAustin(a,b){
  // Great-circle cross-track distance, excluding paths whose nearest point
  // falls beyond either end. The viewer also checks altitude and heading.
  const angle=bearing(a,aus)-bearing(a,b);
  if(Math.cos(angle)<=0 || Math.cos(bearing(b,aus)-bearing(b,a))<=0) return false;
  const h=Math.sin((a.Latitude-aus.Latitude)*rad/2)**2+
    Math.cos(a.Latitude*rad)*Math.cos(aus.Latitude*rad)*Math.sin((a.Longitude-aus.Longitude)*rad/2)**2;
  const arc=2*Math.asin(Math.sqrt(h));
  return Math.abs(Math.asin(Math.sin(arc)*Math.sin(angle)))*3440<60;
}
for(const row of routes.iterate()){
  const ident=row.Callsign;
  if(!/^[A-Z]{3}\d{1,4}[A-Z]?$/.test(ident) || !commercial.passenger({ident})) continue;
  const path=[row.FromAirportId,...stops.all(row.RouteId).map(s=>s.AirportId),row.ToAirportId]
    .map(id=>airports.get(id));
  const local=path.includes(aus);
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    if(a===b || [a,b].some(x=>!x || !/^[A-Z]{3}$/.test(x.Iata) || !x.Location)) continue;
    if(local ? a!==aus && b!==aus : !nearAustin(a,b)) continue;
    for(const x of [a,b]) cities[x.Iata]=names[x.Iata]||x.Location;
    const leg=a.Iata+'-'+b.Iata;
    if(local){
      const list=legs[ident]??=[];
      if(!list.includes(leg)) list.push(leg);
    } else {
      (crossings[ident]??=[]).push([leg,Math.round(bearing(aus,b)/rad+360)%360]);
    }
  }
}
db.close();
if(!cities.AUS || Object.keys(legs).length<100) throw Error('Incomplete AUS extract');
const data={date:CreatedUtc.slice(0,10),cities,legs,crossings};
writeFileSync(new URL('../airport/route-data.js',import.meta.url),
  '// Virtual Radar Server standing data (CC0). Regenerate using tools/build-routes.mjs.\n'+
  'window.AUS.routeData='+JSON.stringify(data).replaceAll('],"','],\n"')+';\n');
console.log(data.date,Object.keys(legs).length,'AUS callsigns,',Object.keys(crossings).length,'crossing callsigns');
