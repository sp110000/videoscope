import { expect } from '@playwright/test';
// On wide screens the view options, layers, filters, legend and list of places live in a drawer over the globe
// (closed by default). Opens it when it is there and closed; on narrow screens the content is inline and this is a no-op.
export async function openGeoDrawer(page) {
  const toggle = page.locator('#geo-drawer-toggle');
  if (await toggle.isVisible() && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

// The country panel opens with every section closed (owner's request, 0.30.0): tests open them to work inside.
export async function openCountrySections(page) {
  const closed = page.locator('#geo-panel details.geo-section:not([open]) > summary, #geo-panel details.geo-news-source:not([open]) > summary');
  // Opening an outer section reveals the inner ones: repeat until none is closed.
  for (let i = 0; i < 20 && await closed.count(); i += 1) await closed.first().click();
}

// The Globe and the Map 2D have two engines: MapLibre (default since 0.33.0, through «Automático») and the classic
// canvas, chosen in «Vista». The browser specs of those views run with both (projects in playwright.config.js).
// This Chromium draws WebGL, so «Automático» is MapLibre here.
export const globeEngine = page => page.evaluate(() => (localStorage.getItem('videoscope:globe-engine') === 'classic' ? 'classic' : 'gl'));

/** The surface that draws the globe or the map: the classic canvas, or MapLibre's canvas once that engine is ready. */
export async function globeSurface(page) {
  if ((await globeEngine(page)) === 'classic') return page.locator('#geo-canvas');
  await expect(page.locator('#geo-gl')).toHaveAttribute('data-ready', '', { timeout: 20000 });
  return page.locator('#geo-gl canvas.maplibregl-canvas');
}

/**
 * Colour [r, g, b, a] of the globe or map at a fraction (fx, fy) of its width and height. The classic canvas is read
 * directly; MapLibre's WebGL canvas through a screenshot of it, decoded in the page.
 */
export async function surfacePixel(page, fx = 0.5, fy = 0.5) {
  if ((await globeEngine(page)) === 'classic') {
    return page.evaluate(([x, y]) => { const c = document.getElementById('geo-canvas'); const d = c.getContext('2d').getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data; return [...d]; }, [fx, fy]);
  }
  const png = await (await globeSurface(page)).screenshot();
  return page.evaluate(async ([b64, x, y]) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    return [...ctx.getImageData(Math.floor(img.width * x), Math.floor(img.height * y), 1, 1).data];
  }, [png.toString('base64'), fx, fy]);
}
export const centrePixel = page => surfacePixel(page);

/**
 * Where «Calles» draws (0.34.0): its own street map with the classic engine; the MapLibre engine's map otherwise, with
 * the streets under our layers. `box` carries data-focus, `canvas` is the map's canvas.
 */
export async function streetsMap(page) {
  return (await globeEngine(page)) === 'classic'
    ? { box: page.locator('#geo-streets'), canvas: page.locator('#geo-streets-map canvas') }
    : { box: page.locator('#geo-gl'), canvas: page.locator('#geo-gl canvas.maplibregl-canvas') };
}
