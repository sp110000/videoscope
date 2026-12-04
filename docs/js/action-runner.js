// Browser binding of the action layer: loads current objects for validation, runs the action against
// IndexedDB and notifies the other modules. The only write path for Growth, recommendations and AI proposals.
import { ACTORS, checkAction, runAction } from './actions.js';
import { GOAL_METRICS } from './growth.js';
import { deleteRecord, exclusive, listAllRecords, listRecords, saveRecord } from './db.js';

const MAX_LOG = 500; // keeps backups under their record limit

export const todayLocal = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

async function context({ actor = ACTORS.user, approval = null, confirmed = false } = {}) {
  const records = await listAllRecords();
  const byId = new Map(records.map(r => [r.id, r]));
  return { actor, approval, confirmed, now: new Date().toISOString(), today: todayLocal(), newId: () => crypto.randomUUID(), metrics: GOAL_METRICS,
    get: id => byId.get(id), store: { save: saveRecord, remove: deleteRecord } };
}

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
  window.dispatchEvent(new CustomEvent('videoscope:objects-changed', { detail: { action: name, ids: result.saved.map(r => r.id).concat(result.removed) } }));
  if (result.saved.some(r => r.type === 'work-item') || result.removed.length) window.dispatchEvent(new CustomEvent('videoscope:workspace-changed'));
  return result;
}
