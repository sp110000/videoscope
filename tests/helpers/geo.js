// On wide screens the view options, layers, filters, legend and list of places live in a drawer over the globe
// (closed by default). Opens it when it is there and closed; on narrow screens the content is inline and this is a no-op.
export async function openGeoDrawer(page) {
  const toggle = page.locator('#geo-drawer-toggle');
  if (await toggle.isVisible() && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}
