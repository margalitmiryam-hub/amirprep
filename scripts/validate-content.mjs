import fs from 'node:fs';
import path from 'node:path';

const WORDS_DIR = path.resolve(process.cwd(), 'content/words');
const QUESTIONS_DIR = path.resolve(process.cwd(), 'content/questions');
const VALID_POS = new Set(['n', 'v', 'adj', 'adv', 'conn', 'phr']);
const VALID_LEVELS = new Set([1, 2, 3, 4, 5]);
const VALID_QTYPES = new Set(['SC', 'RS', 'RC', 'GRAMMAR', 'WORDFORM', 'LISTEN']);

const errors = [];

// 1. Validate vocabulary words
const wordFiles = fs.readdirSync(WORDS_DIR).filter((f) => f.endsWith('.json')).sort();
if (wordFiles.length === 0) {
  console.error('No word JSON files found in', WORDS_DIR);
  process.exit(1);
}

const seenIds = new Set();
const seenEn = new Map();
let totalWords = 0;

for (const file of wordFiles) {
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
    totalWords++;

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

// 2. Validate Amirnet practice questions (if present)
let totalQuestions = 0;
if (fs.existsSync(QUESTIONS_DIR)) {
  const qFiles = fs.readdirSync(QUESTIONS_DIR).filter((f) => f.endsWith('.json')).sort();
  const seenQIds = new Set();
  const seenStems = new Set();

  for (const file of qFiles) {
    const fullPath = path.join(QUESTIONS_DIR, file);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    } catch (err) {
      errors.push(`questions/${file}: invalid JSON (${err.message})`);
      continue;
    }

    let items;
    const passageIds = new Set();
    if (Array.isArray(parsed)) {
      items = parsed;
    } else if (parsed && Array.isArray(parsed.passages) && Array.isArray(parsed.questions)) {
      for (const p of parsed.passages) {
        if (!p.id || !p.title || !Array.isArray(p.paragraphs) || p.paragraphs.length < 2) {
          errors.push(`questions/${file}: invalid passage ${p?.id || 'unknown'}`);
        } else {
          passageIds.add(p.id);
        }
      }
      items = parsed.questions;
    } else {
      errors.push(`questions/${file}: root must be an array or { passages, questions }`);
      continue;
    }

    for (let i = 0; i < items.length; i++) {
      const q = items[i];
      const loc = `questions/${file}[${i}] (${q?.id || 'no-id'})`;
      totalQuestions++;

      if (!q.id || typeof q.id !== 'string') errors.push(`${loc}: missing id`);
      else if (seenQIds.has(q.id)) errors.push(`${loc}: duplicate id ${q.id}`);
      else seenQIds.add(q.id);

      if (!VALID_QTYPES.has(q.type)) errors.push(`${loc}: invalid type "${q.type}"`);
      if (q.type === 'RC' && (!q.passageId || !passageIds.has(q.passageId))) {
        errors.push(`${loc}: RC question missing valid passageId`);
      }
      if (!q.unitId || typeof q.unitId !== 'string') errors.push(`${loc}: missing unitId`);
      if (!q.stem || typeof q.stem !== 'string') errors.push(`${loc}: missing stem`);
      else {
        if (q.type === 'SC' && !q.stem.includes('____')) errors.push(`${loc}: SC stem missing "____"`);
        const sk = `${q.passageId || ''}|${q.stem.trim().toLowerCase()}`;
        if (seenStems.has(sk)) errors.push(`${loc}: duplicate stem`);
        else seenStems.add(sk);
      }

      if (!Array.isArray(q.options) || q.options.length !== 4 || new Set(q.options.map((o) => String(o).toLowerCase())).size !== 4) {
        errors.push(`${loc}: options must be 4 distinct strings`);
      }
      if (![0, 1, 2, 3].includes(q.answer)) errors.push(`${loc}: answer must be 0..3`);
      if (!q.explanation?.he || !q.explanation?.en) errors.push(`${loc}: missing bilingual explanation`);
      if (!Array.isArray(q.skill) || q.skill.length === 0) errors.push(`${loc}: missing skill tags`);
    }
  }
}

// 3. Validate bilingual strategy lessons (if present)
let totalStrategies = 0;
const STRATEGIES_FILE = path.resolve(process.cwd(), 'content/strategies/lessons.json');
if (fs.existsSync(STRATEGIES_FILE)) {
  const VALID_CATS = new Set(['exam', 'SC', 'RS', 'RC', 'vocab']);
  const seenStratIds = new Set();
  try {
    const strategies = JSON.parse(fs.readFileSync(STRATEGIES_FILE, 'utf8'));
    if (!Array.isArray(strategies)) {
      errors.push('strategies/lessons.json: root must be an array');
    } else {
      for (let i = 0; i < strategies.length; i++) {
        const s = strategies[i];
        const loc = `strategies/lessons.json[${i}] (${s?.id || 'no-id'})`;
        totalStrategies++;
        if (!s.id || typeof s.id !== 'string') errors.push(`${loc}: missing id`);
        else if (seenStratIds.has(s.id)) errors.push(`${loc}: duplicate id ${s.id}`);
        else seenStratIds.add(s.id);
        if (!VALID_CATS.has(s.category)) errors.push(`${loc}: invalid category "${s.category}"`);
        if (!s.title?.he || !s.title?.en) errors.push(`${loc}: missing bilingual title`);
        if (!s.summary?.he || !s.summary?.en) errors.push(`${loc}: missing bilingual summary`);
        if (!s.keyTakeaway?.he || !s.keyTakeaway?.en) errors.push(`${loc}: missing bilingual keyTakeaway`);
        if (!Array.isArray(s.steps) || s.steps.length < 2) errors.push(`${loc}: needs at least 2 steps`);
        if (!Array.isArray(s.checks) || s.checks.length < 2) {
          errors.push(`${loc}: needs at least 2 mini-checks`);
        } else {
          for (let j = 0; j < s.checks.length; j++) {
            const c = s.checks[j];
            if (!c.stem || !Array.isArray(c.options) || c.options.length !== 4 || ![0, 1, 2, 3].includes(c.answer)) {
              errors.push(`${loc}.checks[${j}]: invalid check question`);
            }
            if (!c.explanation?.he || !c.explanation?.en) {
              errors.push(`${loc}.checks[${j}]: missing bilingual explanation`);
            }
          }
        }
      }
    }
  } catch (err) {
    errors.push(`strategies/lessons.json: invalid JSON (${err.message})`);
  }
}

console.log(`Validated ${totalWords} words, ${totalQuestions} questions, and ${totalStrategies} strategy lessons.`);
if (errors.length > 0) {
  console.error(`Found ${errors.length} errors (showing first 30):`);
  for (const e of errors.slice(0, 30)) console.error(' -', e);
  process.exit(1);
}
console.log('Content validation passed!');
