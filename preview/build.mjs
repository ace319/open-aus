import {cp,readFile,writeFile} from 'node:fs/promises';
const root='.wrangler/grounds',path=root+'/airport/live.js';
const source=await readFile('dist/airport/live.js','utf8');
const marker="const PUBLIC_TRAFFIC='combined';";
if(!source.includes(marker))throw Error('Expected combined build');
await cp('dist',root,{recursive:true});
await writeFile(path,source.replace(marker,"const PUBLIC_TRAFFIC='preview';"));
