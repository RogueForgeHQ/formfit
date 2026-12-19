// Validates every preset in presets/. Run: node scripts/validate-presets.mjs
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validatePreset } from '../js/presets.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'presets');
const index = JSON.parse(await readFile(join(dir, 'index.json'), 'utf8'));
let failed = 0;
const seen = new Set();

for (const id of index.presets) {
  let preset;
  try {
    preset = JSON.parse(await readFile(join(dir, `${id}.json`), 'utf8'));
  } catch (e) {
    console.error(`✗ ${id}: cannot read/parse (${e.message})`);
    failed++;
    continue;
  }
  const errs = validatePreset(preset);
  if (preset.id !== id) errs.push(`id "${preset.id}" must match file name "${id}"`);
  if (seen.has(id)) errs.push('listed twice in index.json');
  seen.add(id);
  if (errs.length) { failed++; console.error(`✗ ${id}:\n  - ${errs.join('\n  - ')}`); }
  else console.log(`✓ ${id}`);
}
if (failed) { console.error(`\n${failed} preset(s) invalid`); process.exit(1); }
console.log(`\nAll ${index.presets.length} presets valid`);
