// Private Windows launcher. The signing key never enters browser code or the URL.
import {execFileSync} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {fileURLToPath} from 'node:url';
export const origin='https://open-aus-private-grounds.aus-live.workers.dev';
export function session(){
  const secret=execFileSync('pwsh.exe',['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop';$s=ConvertTo-SecureString ((Get-Content -LiteralPath .wrangler/grounds.dpapi -Raw).Trim());[Net.NetworkCredential]::new('', $s).Password"],
    {cwd:new URL('../',import.meta.url),encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']}).trim();
  const until=Date.now()+8*3600000;
  return until+'.'+createHmac('sha256',secret).update('grounds:'+until).digest('hex');
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const link=origin+'/unlock#'+session();
  if(process.argv.includes('--invite'))console.log(link);
  else execFileSync('pwsh.exe',['-NoProfile','-Command','Start-Process -FilePath ([Console]::ReadLine())'],{input:link+'\n',windowsHide:true});
}
