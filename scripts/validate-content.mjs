import fs from 'node:fs';
import path from 'node:path';

const WORDS_DIR = path.resolve(process.cwd(), 'content/words');
const VALID_POS = new Set(['n', 'v', 'adj', 'adv', 'conn', 'phr']);
const VALID_LEVELS = new Set([1, 2, 3, 4, 5]);

const files = fs.readdirSync(WORDS_DIR).filter((f) => f.endsWith('.json')).sort();
if (files.length === 0) {
  console.error('No word JSON files found in', WORDS_DIR);
  process.exit(1);
}

const seenIds = new Set();
const seenEn = new Map();
const errors = [];
let total = 0;

for (const file of files) {
  const fullPath = path.join(WORDS_DIR, file);
  let items;
  try {
    items = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch (err) {
    errors.push(`${file}: invalid JSON (${err.message})`);
    continue;
  }
  if (!Array.isArray(items)) {
    errors.push(`${file}: root must be an array`);
    continue;
  }

  for (let i = 0; i < items.length; i++) {
    const w = items[i];
    const loc = `${file}[${i}] (${w?.id || 'no-id'})`;
    total++;

    if (!w.id || typeof w.id !== 'string') errors.push(`${loc}: missing string id`);
    else if (seenIds.has(w.id)) errors.push(`${loc}: duplicate id ${w.id}`);
    else seenIds.add(w.id);

    if (!w.en || typeof w.en !== 'string') errors.push(`${loc}: missing en`);
    else {
      const key = w.en.trim().toLowerCase();
      if (seenEn.has(key)) errors.push(`${loc}: duplicate en "${w.en}" (also in ${seenEn.get(key)})`);
      else seenEn.set(key, `${file}:${w.id}`);
    }

    if (!w.he || typeof w.he !== 'string') errors.push(`${loc}: missing he`);
    if (!VALID_POS.has(w.pos)) errors.push(`${loc}: invalid pos "${w.pos}"`);
    if (!VALID_LEVELS.has(w.level)) errors.push(`${loc}: invalid level "${w.level}"`);
    if (!w.example || typeof w.example !== 'string') errors.push(`${loc}: missing example`);
    if (!Array.isArray(w.tags) || w.tags.length === 0) errors.push(`${loc}: tags must be non-empty array`);
  }
}

console.log(`Validated ${total} words across ${files.length} files.`);
if (errors.length > 0) {
  console.error(`Found ${errors.length} errors (showing first 30):`);
  for (const e of errors.slice(0, 30)) console.error(' -', e);
  process.exit(1);
}
console.log('Content validation passed!');
