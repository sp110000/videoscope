// Paints the relief texture onto the globe off the main thread, so rotating and dragging stay fluid.
// Same pure function as the synchronous path (geo.js, paintOrthographic). Receives the texture once.
import { paintOrthographic } from './geo.js';

let src = null;
self.onmessage = ({ data }) => {
  if (data.type === 'texture') { src = { width: data.width, height: data.height, data: new Uint8ClampedArray(data.buffer) }; return; }
  if (data.type !== 'paint' || !src) return;
  // The visible part (w × h) of the disc of radius r, whose square starts at (x0, y0), with bilinear sampling.
  const { w, h, r, x0, y0, lon0, lat0, key } = data;
  const out = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  const t = performance.now();
  paintOrthographic(src, out, { lon0, lat0, r, x0, y0, smooth: true });
  self.postMessage({ key, w, h, ms: performance.now() - t, buffer: out.data.buffer }, [out.data.buffer]);
};
