// Browser binding of the action layer: loads current objects for validation, runs the action against
// IndexedDB and notifies the other modules. The write path for the studio, newsroom, notes, reference
// channels, backup restore, Growth, recommendations, places and AI proposals (see ACTIONS.md).
import { ACTORS, checkAction, runAction } from './actions.js';
import { GOAL_METRICS } from './growth.js';
import { deleteRecord, exclusive, listAllRecords, listRecords, replaceAllRecords, saveRecord } from './db.js';

const MAX_LOG = 500; // keeps backups under their record limit

export const todayLocal = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

async function context({ actor = ACTORS.user, approval = null, confirmed = false } = {}) {
  const records = await listAllRecords();
  const byId = new Map(records.map(r => [r.id, r]));
  return { actor, approval, confirmed, now: new Date().toISOString(), today: todayLocal(), newId: () => crypto.randomUUID(), metrics: GOAL_METRICS,
    get: id => byId.get(id), list: type => (type ? records.filter(r => r.type === type) : records),
    store: { save: saveRecord, remove: deleteRecord, replaceAll: replaceAllRecords } };
}

/**
 * Whether an objects-changed event concerns a module that shows these record types. Every action now
 * announces itself, so a module that re-renders forms must skip unrelated changes (a note saved in the same
 * view must not wipe a half-written research form). Events without types are treated as relevant.
 */
export const concerns = (event, types) => !Array.isArray(event?.detail?.types) || event.detail.types.some(type => types.includes(type));

export async function check(name, params, options) {
  return checkAction(name, params, await context(options));
}

export async function perform(name, params, options) {
  const result = await exclusive(async () => {
    const outcome = await runAction(name, params, await context(options));
    const log = await listRecords('action-log');
    for (const old of log.slice(MAX_LOG)) await deleteRecord(old.id);
    return outcome;
  });
  // origin lets the module that ran the action skip its own event when it already refreshed what it needs.
  window.dispatchEvent(new CustomEvent('videoscope:objects-changed', { detail: { action: name, ids: result.saved.map(r => r.id).concat(result.removed), types: result.types, origin: options?.origin || '' } }));
  if (result.saved.some(r => r.type === 'work-item') || result.removed.length) window.dispatchEvent(new CustomEvent('videoscope:workspace-changed'));
  return result;
}

/**
 * Deletes one object (or a project) after the person confirms it in the browser's own dialog: that answer
 * is the confirmation the sensitive action requires. Returns false when the person cancels.
 */
export async function confirmAndDelete(record, { what = 'este elemento', extra = '' } = {}) {
  const label = String(record?.title || record?.channelId || '').slice(0, 80);
  const question = `¿Borrar ${what}${label ? ` «${label}»` : ''}?${extra ? ` ${extra}` : ''} Quedará anotado en el registro de acciones.`;
  if (!window.confirm(question)) return false;
  await perform(record?.type === 'project' ? 'project.delete' : 'object.delete', { id: record?.id }, { confirmed: true });
  return true;
}
