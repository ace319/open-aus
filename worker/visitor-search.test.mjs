import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectSite,inspectGoogle,paths} from '../tools/visitor-search.mjs';

test('robot flags a blocked page, bad canonical, broken links and an incomplete sitemap',async()=>{
  const failures=await inspectSite('https://example.test',async url=>{
    if(url.endsWith('/robots.txt')) return new Response('User-agent: *\nDisallow: /');
    if(url.endsWith('/plane/')) return new Response(null,{status:404});
    if(url.endsWith('/runways/')) return new Response('',{headers:{'X-Robots-Tag':'noindex'}});
    return new Response('<meta content="noindex" name="googlebot">');
  });
  for(const issue of ['robots.txt','Sitemap differs','/plane/ HTTP 404','/runways/ blocked','/airport/ wrong canonical','/terminal-map/ indexing disabled','Homepage missing link','WebSite markup'])
    assert.ok(failures.some(s=>s.includes(issue)),issue);
});

test('read-only inspection separates pending pages from failures and compares complete weeks',async()=>{
  const calls=[];
  const result=await inspectGoogle('test',async(url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer test');
    assert.equal(options.redirect,'error');
    const body=JSON.parse(options.body);
    calls.push(body);
    if(body.inspectionUrl) {
      assert.equal(body.siteUrl,'sc-domain:openausairport.com');
      const verdict=body.inspectionUrl.endsWith('/plane/')?'FAIL':'NEUTRAL';
      return Response.json({inspectionResult:{indexStatusResult:{verdict,coverageState:'test'}}});
    }
    return Response.json({rows:[{clicks:12,impressions:200,ctr:0.06}]});
  },new Date('2027-01-22T12:00:00Z'));
  assert.equal(calls.length,paths.length+2);
  assert.deepEqual(calls.slice(-2),[{startDate:'2027-01-13',endDate:'2027-01-19'},{startDate:'2027-01-06',endDate:'2027-01-12'}]);
  assert.deepEqual(result.failures,['/plane/ review Google indexing']);
  assert.match(result.lines.at(-1),/12 clicks, 200 impressions, 6.0% CTR/);
  await assert.rejects(inspectGoogle('test',async()=>new Response(null,{status:403})),/HTTP 403/);
});
