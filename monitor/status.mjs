// Never print the bearer token or source responses.
import {execFileSync} from 'node:child_process';
const token=execFileSync('pwsh.exe',['-NoProfile','-NonInteractive','-Command',
  "$ErrorActionPreference='Stop';$s=ConvertTo-SecureString ((Get-Content -LiteralPath .wrangler/observer-read.dpapi -Raw).Trim()); [System.Net.NetworkCredential]::new('', $s).Password"],
  {cwd:process.env.AUS_OBSERVER_HOME||new URL('../',import.meta.url),encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']}).trim();
const check=process.argv.includes('--check');
const privateReview=process.argv.includes('--equipment');
if(privateReview&&check)throw Error('Use --equipment separately from --check');
const r=await fetch('https://open-aus-observer.aus-live.workers.dev/'+(privateReview?'equipment':check?'check':'status'),{
  method:check?'POST':'GET',
  redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+token}});
if(!r.ok)throw Error('Observer status HTTP '+r.status);
if(privateReview){
  const {records}=await r.json();
  if(!Array.isArray(records))throw Error('Missing equipment evidence');
  console.log(JSON.stringify({records},null,2));
}else{
  const {trigger,polling,at,latest,streak,alerts,days,today,actionable}=await r.json();
  const seconds=Math.round((Date.now()-Date.parse(at))/1000);
  console.log(JSON.stringify({trigger,polling,at,seconds,latest,streak,alerts,actionable,today,previous:days?.[0]},null,2));
  if(!Number.isFinite(seconds)||seconds>240)process.exitCode=2;
}
