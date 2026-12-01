import type { Word } from '../types';

const CONNECTOR_SUBCATS = ['contrast', 'concession', 'cause', 'effect', 'addition', 'emphasis', 'example', 'condition', 'time', 'sequence'];

function isSynonymOf(a: Word, b: Word): boolean {
  const aEn = a.en.trim().toLowerCase();
  const bEn = b.en.trim().toLowerCase();
  if (a.synonyms?.some((s) => s.trim().toLowerCase() === bEn)) return true;
  if (b.synonyms?.some((s) => s.trim().toLowerCase() === aEn)) return true;
  return false;
}

function getConnectorSubcats(w: Word): string[] {
  return w.tags.filter((t) => CONNECTOR_SUBCATS.includes(t));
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
 * Builds 4 Amirnet-authentic Hebrew multiple-choice options for `target`:
 * - Always matches Part of Speech (no verb giveaways on connector questions) and excludes synonyms.
 * - For connectors: mixes 2 connectors from OTHER logical categories (e.g. contrast/cause/time)
 *   + 1 from the same lesson/category — mirroring real Amirnet Sentence Completion.
 * - For verbs/nouns/adjectives: mixes 1 from the current lesson + 2 from other topics
 *   of the same POS so meanings stay distinct and fair.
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
  const samePosAll = eligible.filter((w) => w.pos === target.pos);

  if (target.pos === 'conn') {
    const targetSubcats = new Set(getConnectorSubcats(target));
    const otherCatConnectors = samePosAll.filter((w) => {
      const subs = getConnectorSubcats(w);
      return subs.length > 0 && !subs.some((s) => targetSubcats.has(s));
    });
    const sameCatConnectors = samePosAll.filter((w) =>
      getConnectorSubcats(w).some((s) => targetSubcats.has(s)),
    );

    // 2 connectors from other logical directions + 1 from same category/lesson
    distractors.push(...deterministicPick(otherCatConnectors, 2, target, existingHe, seed));
    if (distractors.length < 3) {
      const lessonSamePos = (lessonWords ?? []).filter(
        (w) => w.id !== target.id && w.pos === 'conn' && !isSynonymOf(target, w),
      );
      distractors.push(...deterministicPick(lessonSamePos.length ? lessonSamePos : sameCatConnectors, 1, target, existingHe, seed + 1));
    }
  } else {
    const lessonIdSet = new Set((lessonWords ?? []).map((w) => w.id));
    // 1 distractor from the same lesson (same POS)
    if (lessonWords && lessonWords.length >= 4) {
      const lessonSamePos = lessonWords.filter(
        (w) => w.id !== target.id && w.pos === target.pos && !isSynonymOf(target, w),
      );
      distractors.push(...deterministicPick(lessonSamePos, 1, target, existingHe, seed));
    }
    // 2 distractors of the same POS from other topics/lessons (same level preferred)
    if (distractors.length < 3) {
      const otherTopicSameLevel = samePosAll.filter(
        (w) => !lessonIdSet.has(w.id) && w.level === target.level,
      );
      distractors.push(...deterministicPick(otherTopicSameLevel, 3 - distractors.length, target, existingHe, seed + 2));
    }
  }

  // Fill any remaining slots with same POS (any level)
  if (distractors.length < 3) {
    distractors.push(...deterministicPick(samePosAll, 3 - distractors.length, target, existingHe, seed + 3));
  }

  // Fallback: same level (any POS)
  if (distractors.length < 3) {
    const sameLevel = eligible.filter((w) => w.level === target.level);
    distractors.push(...deterministicPick(sameLevel, 3 - distractors.length, target, existingHe, seed + 4));
  }

  // Final fallback: any word in pool
  if (distractors.length < 3) {
    distractors.push(...deterministicPick(eligible, 3 - distractors.length, target, existingHe, seed + 5));
  }

  const opts = [...distractors.slice(0, 3), target.he];
  const shift = (seed * 5 + target.en.length) % opts.length;
  const shuffled = opts.map((_, i) => opts[(i + shift) % opts.length]);
  return { options: shuffled, correctIndex: shuffled.indexOf(target.he) };
}
