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
