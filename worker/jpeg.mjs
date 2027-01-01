// Accept the browser canvas encoder's baseline JPEG subset only. Rebuild the
// header without APP (EXIF, XMP, ICC, thumbnails) and COM segments. Reject
// additional scans, embedded headers and bytes after the end marker.
export function privateJpeg(bytes) {
  if (bytes[0]!==255 || bytes[1]!==216) return null;
  const output = new Uint8Array(bytes.length);
  output.set([255,216]);
  let written=2, frame=false, quant=false, huffman=false;
  for (let i=2; i+3<bytes.length;) {
    const start=i;
    if (bytes[i++]!==255) return null;
    const marker=bytes[i++];
    const size=bytes[i]*256+bytes[i+1];
    if (size<2 || i+size>bytes.length) return null;
    if (marker===192) {
      const height=bytes[i+3]*256+bytes[i+4], width=bytes[i+5]*256+bytes[i+6];
      if (frame || size!==17 || bytes[i+2]!==8 || bytes[i+7]!==3 ||
          !height || !width || Math.max(width,height)>2400) return null;
      frame=true;
    } else if (marker===219) quant=true;
    else if (marker===196) huffman=true;
    else if (marker!==218 && marker!==221 && marker!==254 && (marker<224 || marker>239)) return null;
    i+=size;
    if (marker>=224) continue;
    output.set(bytes.subarray(start,i),written);
    written+=i-start;
    if (marker!==218) continue;
    if (!frame || !quant || !huffman || size!==12 || bytes[start+4]!==3) return null;
    const scan=i;
    for (;i<bytes.length-1;i++) {
      if (bytes[i]!==255) continue;
      const code=bytes[++i];
      if (!code || (code>=208 && code<=215)) continue;
      if (code!==217 || i!==bytes.length-1 || i===scan+1) return null;
      output.set(bytes.subarray(scan),written);
      return output.slice(0,written+bytes.length-scan);
    }
    return null;
  }
  return null;
}
