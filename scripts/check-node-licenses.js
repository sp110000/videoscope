import { readFile } from 'node:fs/promises';

const approved = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'BlueOak-1.0.0', 'CC0-1.0']);
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const packages = Object.entries(lock.packages || {}).filter(([name]) => name.startsWith('node_modules/'));
const unknown = packages.filter(([, info]) => !approved.has(info.license));
if (unknown.length) {
  process.stderr.write(`Unreviewed npm licenses (${unknown.length}): ${unknown.map(([name, info]) => `${name}=${info.license || 'missing'}`).join(', ')}\n`);
  process.exitCode = 1;
} else {
  console.log(`Reviewed ${packages.length} locked npm package licenses; all are in the approved permissive allowlist.`);
}
