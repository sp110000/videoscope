// Automated accessibility checks for Playwright (tests only). They cover part of WCAG 2.2 AA and do not replace a
// review with assistive technology:
// - accessible names of interactive elements and images, from Chromium's own accessibility tree (CDP);
// - text and placeholder contrast (4.5:1, or 3:1 for large text), composing translucent backgrounds; text on a
//   gradient or image is skipped and counted, never assumed to pass;
// - target size of at least 24×24 px (2.5.8), with the inline-link exception and a checkbox measured together with
//   its clickable label;
// - duplicate IDs, skipped heading levels and horizontal overflow;
// - a visible focus indicator for each element reached with Tab.
// axe-core is not used because its MPL-2.0 licence is outside this repository's approved list.

const INTERACTIVE = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'slider', 'spinbutton', 'switch', 'tab', 'menuitem', 'listbox', 'option', 'DisclosureTriangle']);

function domChecks({ targets }) {
  const out = { contrast: [], skipped: 0, targets: [], overflow: false, headings: [], duplicateIds: [] };
  const parse = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; const p = m[1].split(',').map(Number.parseFloat); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const channel = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = c => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const ratio = (fg, bg) => { const a = lum(blend(fg, bg)), b = lum(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const describe = el => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : '');
  const visible = el => { const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false; const s = getComputedStyle(el); return s.visibility !== 'hidden' && s.display !== 'none'; };
  const background = el => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage && s.backgroundImage !== 'none') return null;
      const c = parse(s.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (const layer of layers.reverse()) bg = blend(layer, bg);
    return bg;
  };
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const el = t.parentElement;
    if (!t.textContent.trim() || !el || seen.has(el)) continue;
    seen.add(el);
    if (!visible(el) || el.closest('[hidden],[aria-hidden="true"],svg,canvas,option,select,.skip-link')) continue;
    // Inactive controls are exempt from 1.4.3.
    if (el.closest('button:disabled,input:disabled,select:disabled,textarea:disabled,fieldset:disabled,[aria-disabled="true"]')) continue;
    const s = getComputedStyle(el);
    let opacity = 1;
    for (let n = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
    const bg = background(el);
    const fg = parse(s.color);
    if (!bg || !fg) { out.skipped += 1; continue; }
    const size = Number.parseFloat(s.fontSize), bold = Number(s.fontWeight) >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    const value = ratio({ ...fg, a: fg.a * opacity }, bg);
    if (value < need) out.contrast.push(`${describe(el)} «${t.textContent.trim().slice(0, 40)}» ${value.toFixed(2)}:1 < ${need}:1`);
  }
  for (const el of document.querySelectorAll('input[placeholder],textarea[placeholder]')) {
    if (!visible(el) || el.value || el.disabled) continue;
    const ph = parse(getComputedStyle(el, '::placeholder').color), bg = background(el);
    if (!ph || !bg) continue;
    const value = ratio(ph, bg);
    if (value < 4.5) out.contrast.push(`${describe(el)} placeholder «${el.placeholder.slice(0, 30)}» ${value.toFixed(2)}:1 < 4.5:1`);
  }
  if (targets) {
    for (const el of document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]:not([tabindex="-1"])')) {
      if (!visible(el) || el.closest('[hidden]') || el.classList.contains('skip-link')) continue;
      if (el.tagName === 'A' && el.closest('p,li,td,label,small') && !el.classList.contains('button')) continue; // inline exception
      let r = el.getBoundingClientRect();
      if ((el.type === 'checkbox' || el.type === 'radio') && el.labels?.length) {
        const boxes = [r, ...[...el.labels].map(l => l.getBoundingClientRect())];
        r = { width: Math.max(...boxes.map(b => b.right)) - Math.min(...boxes.map(b => b.left)), height: Math.max(...boxes.map(b => b.bottom)) - Math.min(...boxes.map(b => b.top)) };
      }
      if (r.width < 24 || r.height < 24) out.targets.push(`${describe(el)} «${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}» ${r.width.toFixed(1)}×${r.height.toFixed(1)}`);
    }
  }
  out.overflow = document.documentElement.scrollWidth > innerWidth + 1;
  let last = 0;
  for (const h of document.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    if (!visible(h)) continue;
    const level = Number(h.tagName[1]);
    if (last && level > last + 1) out.headings.push(`h${last} → ${h.tagName.toLowerCase()} «${h.textContent.trim().slice(0, 40)}»`);
    last = level;
  }
  const ids = new Map();
  for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) || 0) + 1);
  out.duplicateIds = [...ids].filter(([, n]) => n > 1).map(([id]) => id);
  return out;
}

export async function unnamedControls(page) {
  const client = await page.context().newCDPSession(page);
  try {
    const { nodes } = await client.send('Accessibility.getFullAXTree');
    const bad = [];
    for (const n of nodes) {
      if (n.ignored) continue;
      const role = n.role?.value;
      if (!(INTERACTIVE.has(role) || role === 'image' || role === 'img') || (n.name?.value || '').trim()) continue;
      let desc = role;
      if (n.backendDOMNodeId) {
        try {
          const { node } = await client.send('DOM.describeNode', { backendNodeId: n.backendDOMNodeId });
          const attrs = Object.fromEntries((node.attributes || []).reduce((acc, v, i, arr) => (i % 2 ? acc : [...acc, [v, arr[i + 1]]]), []));
          desc += ` ${node.localName}${attrs.id ? `#${attrs.id}` : ''}${attrs.class ? `.${attrs.class.split(/\s+/).join('.')}` : ''}`;
        } catch { /* node gone */ }
      }
      bad.push(desc);
    }
    return bad;
  } finally {
    await client.detach();
  }
}

/** Elements reached with Tab (up to max) that show no focus indicator. */
export async function focusWithoutIndicator(page, max = 60) {
  const missing = [];
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const ring = (s.outlineStyle !== 'none' && Number.parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none');
      return ring ? null : `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} «${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}»`;
    });
    if (r) missing.push(r);
  }
  return [...new Set(missing)];
}

/** Runs the DOM and accessibility-tree checks on the current view. Returns a list of findings (empty when clean). */
export async function auditView(page, { targets = false } = {}) {
  const dom = await page.evaluate(domChecks, { targets });
  const names = await unnamedControls(page);
  return [
    ...names.map(n => `sin nombre accesible: ${n}`),
    ...dom.contrast.map(c => `contraste: ${c}`),
    ...dom.targets.map(t => `objetivo pequeño: ${t}`),
    ...dom.headings.map(h => `salto de encabezado: ${h}`),
    ...dom.duplicateIds.map(id => `id duplicado: ${id}`),
    ...(dom.overflow ? ['desbordamiento horizontal'] : [])
  ];
}

export const VIEWS = ['overview', 'globe', 'map', 'graph', 'discover', 'channels', 'research', 'growth', 'analytics', 'content', 'decisions', 'analyst', 'workspace'];
