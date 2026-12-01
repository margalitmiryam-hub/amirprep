import type { Word } from '../types';

const GENERIC_TAGS = new Set(['academic', 'general', 'common', 'custom']);

function isSynonymOf(a: Word, b: Word): boolean {
  const aEn = a.en.trim().toLowerCase();
  const bEn = b.en.trim().toLowerCase();
  if (a.synonyms?.some((s) => s.trim().toLowerCase() === bEn)) return true;
  if (b.synonyms?.some((s) => s.trim().toLowerCase() === aEn)) return true;
  return false;
}

function sharesSpecificTag(a: Word, b: Word): boolean {
  const aSpecific = a.tags.filter((t) => !GENERIC_TAGS.has(t));
  if (aSpecific.length === 0) return false;
  return aSpecific.some((t) => b.tags.includes(t));
}

function sharesAnyTag(a: Word, b: Word): boolean {
  return a.tags.some((t) => b.tags.includes(t));
}

function deterministicPick(
  candidates: Word[],
  needed: number,
  target: Word,
  existingHe: Set<string>,
  seed: number,
): string[] {
  if (candidates.length === 0 || needed <= 0) return [];
  const picked: string[] = [];
  let cursor = (seed * 17 + target.en.length * 7 + target.id.length * 3) % candidates.length;
  let guard = 0;
  while (picked.length < needed && guard < candidates.length * 2) {
    const cand = candidates[cursor];
    if (
      cand &&
      cand.id !== target.id &&
      cand.he !== target.he &&
      !existingHe.has(cand.he) &&
      !isSynonymOf(target, cand)
    ) {
      picked.push(cand.he);
      existingHe.add(cand.he);
    }
    cursor = (cursor + 11) % candidates.length;
    guard++;
  }
  return picked;
}

/**
 * Builds 4 multiple-choice Hebrew options for `target` where distractors match
 * the same part of speech and topic/tag whenever possible, preventing
 * giveaways where only 1 option matches the lesson's category.
 */
export function buildWordOptions(
  target: Word,
  pool: Word[],
  seed: number,
  lessonWords?: Word[],
): { options: string[]; correctIndex: number } {
  const existingHe = new Set<string>([target.he]);
  const distractors: string[] = [];

  const eligible = pool.filter(
    (w) => w.id !== target.id && w.he !== target.he && !isSynonymOf(target, w),
  );

  // Tier 0 (if inside a specific lesson): other words from the same lesson with same POS
  if (lessonWords && lessonWords.length >= 4) {
    const lessonSamePos = lessonWords.filter(
      (w) => w.id !== target.id && w.pos === target.pos && !isSynonymOf(target, w),
    );
    distractors.push(...deterministicPick(lessonSamePos, 2, target, existingHe, seed));
  }

  // Tier 1: Same POS + shares a specific topic tag (e.g., contrast, condition, psychology, science)
  if (distractors.length < 3) {
    const tier1 = eligible.filter((w) => w.pos === target.pos && sharesSpecificTag(target, w));
    distractors.push(...deterministicPick(tier1, 3 - distractors.length, target, existingHe, seed + 1));
  }

  // Tier 2: Same POS + same difficulty level (or shares any tag)
  if (distractors.length < 3) {
    const tier2 = eligible.filter(
      (w) => w.pos === target.pos && (w.level === target.level || sharesAnyTag(target, w)),
    );
    distractors.push(...deterministicPick(tier2, 3 - distractors.length, target, existingHe, seed + 2));
  }

  // Tier 3: Same POS (any level)
  if (distractors.length < 3) {
    const tier3 = eligible.filter((w) => w.pos === target.pos);
    distractors.push(...deterministicPick(tier3, 3 - distractors.length, target, existingHe, seed + 3));
  }

  // Tier 4: Fallback to same level (any POS)
  if (distractors.length < 3) {
    const tier4 = eligible.filter((w) => w.level === target.level);
    distractors.push(...deterministicPick(tier4, 3 - distractors.length, target, existingHe, seed + 4));
  }

  // Tier 5: Final fallback to any word in pool
  if (distractors.length < 3) {
    distractors.push(...deterministicPick(eligible, 3 - distractors.length, target, existingHe, seed + 5));
  }

  const opts = [...distractors.slice(0, 3), target.he];
  const shift = (seed * 5 + target.en.length) % opts.length;
  const shuffled = opts.map((_, i) => opts[(i + shift) % opts.length]);
  return { options: shuffled, correctIndex: shuffled.indexOf(target.he) };
}
