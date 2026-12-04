// One selection shared by the Globe, the Map, the Intelligence Graph and the Command Center.
// A selection is an object id or an external key (place "geo:country:CO", video, channel); every view reads the same one.
let current = { key: '', origin: '' };

export const currentSelection = () => current;

export function select(key, origin = '') {
  current = { key: String(key || ''), origin };
  window.dispatchEvent(new CustomEvent('videoscope:selection-changed', { detail: current }));
  return current;
}

/** Spanish name of a place key without loading geometry (Intl region names); areas without ISO code keep their code. */
export function placeLabel(key) {
  const m = /^geo:(country|area):([A-Z0-9]{2,3})$/.exec(String(key || ''));
  if (!m) return '';
  if (m[1] === 'area') return `Territorio ${m[2]}`;
  try { const n = new Intl.DisplayNames(['es'], { type: 'region' }).of(m[2]); return n && n !== m[2] ? n : m[2]; } catch { return m[2]; }
}
