// Read only DateTimeOriginal from a JPEG's Exif IFD. An absent, partial or
// malformed header leaves the date unknown. Never infer it from file mtime.
export function captureDate(buffer) {
  const view=new DataView(buffer);
  try {
    if (view.getUint16(0)!==0xffd8) return '';
    for (let i=2;i+4<=view.byteLength;) {
      const tag=view.getUint16(i), size=view.getUint16(i+2);
      if (tag===0xffda || size<2 || i+2+size>view.byteLength) return '';
      const start=i+4;
      i+=2+size;
      if (tag!==0xffe1 || size<16 || view.getUint32(start)!==0x45786966 || view.getUint16(start+4)!==0) continue;
      const tiff=new DataView(buffer,start+6,size-8);
      const little=tiff.getUint16(0)===0x4949;
      const short=at=>tiff.getUint16(at,little);
      const long=at=>tiff.getUint32(at,little);
      if (short(2)!==42) return '';
      function pointer(offset,key,type,count) {
        const n=short(offset);
        for (let j=0;j<n;j++) {
          const at=offset+2+12*j;
          if (short(at)===key && short(at+2)===type && long(at+4)===count) return long(at+8);
        }
      }
      const exif=pointer(long(4),0x8769,4,1);
      const at=exif && pointer(exif,0x9003,2,20);
      if (!at || at+20>tiff.byteLength) return '';
      const value=String.fromCharCode(...new Uint8Array(buffer,tiff.byteOffset+at,10)).replaceAll(':','-');
      if (/^\d{4}-\d\d-\d\d$/.test(value) && new Date(value).toISOString().startsWith(value) &&
          value<=new Date().toISOString().slice(0,10)) return value;
    }
  } catch { /* Broken metadata should never block a photo. */ }
  return '';
}
