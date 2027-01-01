// Run the same deterministic canvas painters as the main thread. Only
// transfer finished maps, leaving temporary height and noise data here.
self.window = self;
const finished = new Map();
self.onmessage = ({data:{scripts, layers, request}}) => {
  if (request) {
    const {paint, transfers} = finished.get(request);
    finished.delete(request);
    postMessage({layer:request, paint}, transfers);
    return;
  }
  importScripts(...scripts);
  const kit = {
    rand: AUS.util.rand,
    canvasTexture(w,h,draw,options={}) {
      const image = new OffscreenCanvas(w,h);
      draw(image.getContext('2d',{willReadFrequently:true}),w,h);
      return {image,options,dispose(){image.width=image.height=1;}};
    }
  };
  for (const layer of layers) {
    const paint=AUS.pieces[layer].paint(kit), transfers=[];
    function transfer(obj) {
      for (const v of Object.values(obj)) {
        if (v.image) {
          delete v.dispose;
          v.image=v.image.transferToImageBitmap();
          transfers.push(v.image);
        } else if (!Array.isArray(v)) transfer(v);
      }
    }
    transfer(paint);
    finished.set(layer, {paint, transfers});
  }
};
