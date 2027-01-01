// Compare only the region identified before editing. Never export photo pixels.
import assert from 'node:assert/strict';
import sharp from 'sharp';

export function validateBox(box){
  assert.ok(Array.isArray(box) && box.length===4 && box.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
  assert.ok(box[2]-box[0]>=.01 && box[3]-box[1]>=.01,'Feature too small to compare');
  return box;
}
async function pixels(image,box){
  const img=sharp(image,{limitInputPixels:16e6});
  const {width,height}=await img.metadata();
  const [left,top,right,bottom]=validateBox(box).map((v,i)=>Math.round(v*(i%2?height:width)));
  assert.ok(right-left>=12 && bottom-top>=10,'Insufficient detail');
  return img.extract({left,top,width:right-left,height:bottom-top})
    .resize(32,16,{fit:'fill'}).removeAlpha().toColourspace('srgb').raw().toBuffer();
}

// Average absolute colour and local gradient differences in 8-bit units.
// A lower distance is supporting evidence only. It cannot validate lettering.
export function distance(a,b){
  assert.equal(a.length,32*16*3);
  assert.equal(b.length,a.length);
  let color=0,edges=0,count=0;
  for(let i=0;i<a.length;i++){
    color+=Math.abs(a[i]-b[i]);
    for(const step of [3,96]){
      if(i<step || (step===3 && i%96<3)) continue;
      edges+=Math.abs((a[i]-a[i-step])-(b[i]-b[i-step]));
      count++;
    }
  }
  return Math.round((.6*color/a.length+.4*edges/count)*10)/10;
}
export async function compare(photo,before,after,sourceBox,renderBox){
  const [source,base,edited]=await Promise.all([pixels(photo,sourceBox),pixels(before,renderBox),pixels(after,renderBox)]);
  const previous=distance(source,base),current=distance(source,edited),change=distance(base,edited);
  return {previous,current,change,improved:change>=2 && previous-current>=2 && current<=previous*.95};
}
