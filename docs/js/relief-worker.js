// Paints the relief texture onto the globe off the main thread, so rotating and dragging stay fluid.
// Same pure function as the synchronous path (geo.js, paintOrthographic). Receives the texture once.
import { paintOrthographic } from './geo.js';

let src = null;
self.onmessage = ({ data }) => {
  if (data.type === 'texture') { src = { width: data.width, height: data.height, data: new Uint8ClampedArray(data.buffer) }; return; }
  if (data.type !== 'paint' || !src) return;
  const { n, lon0, lat0, key } = data;
  const out = { width: n, height: n, data: new Uint8ClampedArray(n * n * 4) };
  const t = performance.now();
  paintOrthographic(src, out, { lon0, lat0 });
  self.postMessage({ key, n, ms: performance.now() - t, buffer: out.data.buffer }, [out.data.buffer]);
};
