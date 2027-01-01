// Independent of the renderer. Fetch only known public URLs, never links
// supplied by the response. No analytics code or credentials in the viewer.
import {pathToFileURL} from 'node:url';
const site='https://openausairport.com';
const property='sc-domain:openausairport.com';
export const paths=['/','/airport/','/terminal-map/','/runways/','/plane/','/evidence/'];
const urls=paths.map(path=>site+path);
const matches=(text,pattern)=>Array.from(text.matchAll(pattern),m=>m[1]);

export async function inspectSite(origin=site, get=fetch) {
  const failures=[], titles=new Set(), descriptions=new Set();
  async function read(path) {
    try {
      const r=await get(origin+path,{redirect:'manual',signal:AbortSignal.timeout(15000)});
      if(r.status!==200) throw Error('HTTP '+r.status);
      if(/\b(noindex|none)\b/i.test(r.headers.get('x-robots-tag'))) failures.push(path+' blocked by X-Robots-Tag');
      return await r.text();
    } catch(e) { failures.push(path+' '+e.message); return ''; }
  }
  const robots=(await read('/robots.txt')).replace(/#.*$/gm,'');
  if(!robots.includes('Sitemap: '+site+'/sitemap.xml')) failures.push('Missing sitemap in robots.txt');
  // The site deliberately has a single permissive policy. Review any change.
  if(!/^User-agent:\s*\*\s+Allow:\s*\/\s*$/im.test(robots) || /^Disallow:\s*\S/im.test(robots))
    failures.push('Review robots.txt crawl rules');
  const xml=await read('/sitemap.xml');
  const listed=matches(xml,/<loc>([^<]*)<\/loc>/g);
  if(!xml.includes('<urlset') || listed.length!==urls.length || urls.some(url=>!listed.includes(url)))
    failures.push('Sitemap differs from public routes');
  for(const path of paths) {
    const html=await read(path);
    if(!html) continue;
    if(!html.includes('<link rel="canonical" href="'+site+path+'">')) failures.push(path+' wrong canonical');
    if(/<meta\b(?=[^>]*name=["'](?:robots|googlebot)["'])(?=[^>]*content=["'][^"']*\b(?:noindex|none)\b)/i.test(html))
      failures.push(path+' indexing disabled');
    for(const [label,pattern,seen] of [['title',/<title>([^<]+)<\/title>/gi,titles],
        ['description',/<meta name="description" content="([^"]+)"/gi,descriptions]]) {
      const fields=matches(html,pattern);
      if(fields.length!==1 || !fields[0].trim() || seen.has(fields[0])) failures.push(path+' missing or duplicate '+label);
      seen.add(fields[0]);
    }
    const body=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
    if(!/<h1\b/i.test(body)) failures.push(path+' no initial heading');
    if(path==='/') {
      const links=matches(body,/<a\b[^>]*\bhref="([^"]+)"/gi).map(href=>new URL(href,site).href);
      for(const url of urls.slice(1)) if(!links.includes(url)) failures.push('Homepage missing link to '+url);
      try {
        const data=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
        if(data['@type']!=='WebSite'||data.name!=='Open AUS'||data.url!==site+'/') throw Error();
      } catch {failures.push('Homepage WebSite markup missing or invalid');}
    }
  }
  return failures;
}

export async function inspectGoogle(token,post=fetch,now=new Date()) {
  const lines=[], failures=[];
  async function api(url,body) {
    const r=await post(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(!r.ok) throw Error('Search Console HTTP '+r.status);
    return r.json();
  }
  for(const url of urls) {
    const data=await api('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
      {siteUrl:property,inspectionUrl:url,languageCode:'en-US'});
    const status=data.inspectionResult?.indexStatusResult;
    if(!status) throw Error('Missing Google index status');
    const path=new URL(url).pathname;
    lines.push(path+' '+status.verdict+' — '+status.coverageState);
    if(status.verdict==='FAIL'||status.robotsTxtState==='DISALLOWED'||status.indexingState?.startsWith('BLOCKED')||
      (status.googleCanonical && status.googleCanonical!==url)) failures.push(path+' review Google indexing');
  }
  // Finalized web search data, allowing three days for reporting lag.
  const day=n=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles'}).format(new Date(now.getTime()-n*86400000));
  const endpoint='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property)+'/searchAnalytics/query';
  for(const start of [9,16]) {
    const range={startDate:day(start),endDate:day(start-6)};
    const {rows=[]}=await api(endpoint,range);
    lines.push(range.startDate+' to '+range.endDate+' — '+(rows.length?
      rows[0].clicks+' clicks, '+rows[0].impressions+' impressions, '+(100*rows[0].ctr).toFixed(1)+'% CTR':'no data yet'));
  }
  return {lines,failures};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const local=process.argv[2];
  if(local && !/^http:\/\/127\.0\.0\.1:\d+$/.test(local)) throw Error('Expected local robot server');
  const failures=await inspectSite(local);
  console.log('Crawl checks for '+paths.length+' pages — '+(failures.length?'review needed':'passed'));
  if(!local && process.env.GSC_TOKEN) {
    const google=await inspectGoogle(process.env.GSC_TOKEN);
    console.log(google.lines.join('\n'));
    failures.push(...google.failures);
  } else console.log('Google index and search metrics not checked ('+(local?'local build':'no Search Console access')+').');
  if(failures.length) { console.error(failures.join('\n')); process.exitCode=1; }
}
