#!/usr/bin/env node
// Local compatibility check of a YouTube Studio export with VideoScope's importer, for the channel owner:
//   node scripts/check-studio-export.mjs "<unzipped export folder>"     (or one or more .csv paths)
// It reads the files on this computer only, sends nothing anywhere, and prints the STRUCTURE (headers, layout,
// separators, period, Total row) and the cross-checks between files. Titles are never printed and video ids are
// masked, so the output can be shared to report a format difference. Do not commit an export to the repository.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { analyzeStudioCsv, crossCheckExport, isHeaderOnly, rowsVersusTotal, studioNamePeriod } from '../docs/js/analytics.js';

const args = process.argv.slice(2);
if (!args.length) {
  console.error('Uso: node scripts/check-studio-export.mjs <carpeta de la exportación | archivo.csv ...>');
  process.exit(2);
}
const files = args.flatMap(arg => statSync(arg).isDirectory()
  ? readdirSync(arg).filter(name => /\.(csv|tsv)$/i.test(name)).sort().map(name => join(arg, name)) : [arg]);
// Video ids: 11 characters of [A-Za-z0-9_-]; plain lowercase Spanish words of that length are left alone.
const mask = text => String(text).replace(/(^|[^A-Za-z0-9_-])([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/g, (all, lead, token) => (/[A-Z0-9_-]/.test(token) ? `${lead}<id>` : all));
let failed = false;
const parts = [];
for (const path of files) {
  const raw = readFileSync(path);
  const text = raw.toString('utf8');
  console.log(`\n${basename(path)}`);
  console.log(`  bytes ${raw.length} · BOM ${text.startsWith('﻿') ? 'sí' : 'no'} · saltos de línea ${/\r\n/.test(text) ? 'CRLF' : 'LF'}`);
  if (isHeaderOnly(text)) { console.log(`  sin filas: sólo encabezados (${text.split(/\r?\n/)[0].split(',').length} columnas). Studio lo exporta así cuando el periodo no tiene datos; no es un error.`); continue; }
  try {
    const a = analyzeStudioCsv(text);
    parts.push({ fileName: basename(path), analysis: a });
    console.log(`  tipo ${a.layout} · separador ${JSON.stringify(a.delimiter)} · decimal «${a.decimal}» · fechas ${a.dateFormat} · fila Total ${a.totals ? 'sí' : 'no'}`);
    console.log(`  columnas: ${a.headers.map((h, i) => `${h} → ${a.mapping[i]}`).join(' | ')}`);
    if (a.unknown.length) console.log(`  sin reconocer: ${a.unknown.join(' | ')}`);
    console.log(`  filas: ${a.videos.length} videos · ${a.days.length} días · ${a.contents.length} contenidos · ${a.countries.length} países${a.dataPeriod ? ` · ${a.dataPeriod.start} a ${a.dataPeriod.end}` : ''}`);
    const unparsedDates = a.videos.filter(v => v.publishedAt && !/^\d{4}-\d{2}-\d{2}$/.test(v.publishedAt)).length
      + a.contents.filter(c => c.publishedAt && !/^\d{4}-\d{2}-\d{2}$/.test(c.publishedAt)).length;
    if (unparsedDates) { failed = true; console.log(`  fechas de publicación no interpretadas: ${unparsedDates}`); }
    for (const c of a.columnChecks.filter(c => c.verdict !== 'ok')) console.log(`  columna ${c.key}: ${c.unparsed} no numéricos, ${c.outOfRange} fuera de rango`);
    for (const g of rowsVersusTotal(a)) console.log(`  ${g.key}: filas ${g.rows} · Total ${g.total}`);
    for (const issue of a.issues.slice(0, 5)) console.log(`  aviso: ${mask(issue)}`);
    if (a.blocking) failed = true;
  } catch (error) {
    failed = true;
    console.log(`  no importable: ${mask(error.message)}`);
  }
}
const folderPeriod = args.map(arg => studioNamePeriod(basename(arg))).find(Boolean);
if (folderPeriod) console.log(`\nPeriodo según el nombre (último día con datos = día anterior a la segunda fecha): ${folderPeriod.start} a ${folderPeriod.end}`);
if (parts.length > 1) {
  const cross = crossCheckExport(parts);
  console.log(`\nPeriodo según las series: ${cross.period ? `${cross.period.start} a ${cross.period.end}` : 'no deducible'}`);
  if (folderPeriod && cross.period && (folderPeriod.start !== cross.period.start || folderPeriod.end !== cross.period.end)) console.log('  (no coincide con el nombre: anótalo al informar)');
  for (const p of cross.problems) { failed = true; console.log(`problema: ${p}`); }
  for (const c of cross.checks) { if (c.ok === false) failed = true; console.log(`${c.ok === true ? 'coincide' : c.ok === false ? 'DISCREPANCIA' : 'sin comprobar'} · ${c.text}`); }
}
console.log(failed ? '\nResultado: hay diferencias con lo que espera el importador.' : '\nResultado: estructura compatible y archivos coherentes entre sí (no prueba que sea una exportación original sin modificar).');
process.exit(failed ? 1 : 0);
