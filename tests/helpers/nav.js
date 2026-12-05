// Descubrir, Canales and Investigación live in the «Explorar» menu group: open it (as a person would) before using them.
export async function openExplore(page) {
  if (!(await page.locator('#nav-explore').evaluate(d => d.open))) await page.click('#nav-explore > summary');
}
