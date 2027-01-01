import { mkdir, rm, writeFile } from 'node:fs/promises';

// GitHub Pages serves static HTML. Replace history so Back skips the old address.
const base = 'https://openausairport.com';
const root = new URL('../pages-redirects/', import.meta.url);
// Clean previously generated management redirects on incremental builds.
for (const file of ['review/index.html', 'evidence/review/index.html']) {
  await rm(new URL(file, root), {force:true});
}
for (const path of ['', 'airport/', 'plane/', 'evidence/', '404.html']) {
  const fallback = base + '/' + (path === '404.html' ? '' : path);
  const file = path === '404.html' ? new URL(path, root) : new URL(path + 'index.html', root);
  await mkdir(new URL('.', file), {recursive:true});
  await writeFile(file, `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Open AUS has moved</title>
<link rel="canonical" href="${fallback}">
<meta name="robots" content="noindex">
<script>
  const target = new URL('${base}');
  const prefix = /^\\/open-aus(?:\\/|$)/;
  target.pathname = location.pathname.replace(prefix, '/');
  target.search = location.search;
  target.hash = location.hash;
  if (prefix.test(location.pathname) && !/^\\/(?:evidence\\/)?review(?:\\/|\\.|$)/.test(target.pathname)) {
    location.replace(target.href);
  }
</script>
${path === '404.html' ? '' : '<noscript><meta http-equiv="refresh" content="0;url=' + fallback + '"></noscript>'}
</head><body><a href="${fallback}">Continue to Open AUS</a></body></html>
`);
}
