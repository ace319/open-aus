// Same generator as the synchronous fallback. Only typed buffers and finished
// bitmaps cross the boundary. The renderer owns materials and GPU resources.
self.window = self;
self.onmessage = ({ data: { scripts, gates, lean } }) => {
  try {
    importScripts(...scripts);
    AUS.LOOK = { lean };
    const kit = {
      ...AUS.util,
      canvasTexture(w, h, draw, options = {}) {
        const canvas = new OffscreenCanvas(w, h);
        draw(canvas.getContext('2d', { willReadFrequently: options.readback !== false }), w, h);
        return { image: canvas.transferToImageBitmap(), options };
      }
    };
    const result = AUS.pieces.terminal.generate({ kit, gates });
    const transfers = Object.values(result.T).map(t => t.image);
    for (const tile of Object.values(result.BT)) {
      for (const b of Object.values(tile)) {
        for (const key of ['p', 'n', 't', 'i']) {
          const Type = key !== 'i' ? Float32Array : b.i.some(i => i >= 65535) ? Uint32Array : Uint16Array;
          b[key] = new Type(b[key]);
          transfers.push(b[key].buffer);
        }
      }
    }
    postMessage(result, transfers);
  } catch (error) {
    postMessage({ error: String(error) });
  }
};
