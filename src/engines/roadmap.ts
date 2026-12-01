import { cardStatus } from './srs';
import type { LessonRecord, SrsCard, UnitProgress, Word } from '../types';

export type MilestoneKind = 'pretest' | 'lesson' | 'midtest' | 'game' | 'strategy' | 'sc_practice' | 'rs_practice' | 'rc_practice' | 'unlock_exam';

export interface Milestone {
  id: string;
  unitId: string;
  kind: MilestoneKind;
  gameId?: 'match' | 'synonym' | 'connector' | 'root';
  strategyId?: string;
  index: number;
  titleHe: string;
  titleEn: string;
  introHe?: string;
  introEn?: string;
  wordIds: string[];
}

export interface RoadmapUnit {
  id: string;
  order: number;
  titleHe: string;
  titleEn: string;
  subtitleHe: string;
  subtitleEn: string;
  accent: 'teal' | 'blue' | 'amber' | 'green';
  allWordIds: string[];
  milestones: Milestone[];
}

export interface MilestoneProgress {
  seen: number;
  mastered: number;
  total: number;
  pct: number;
  completed: boolean;
  score?: number | null;
  goldCrown?: boolean;
}

export const UNLOCK_PASS_THRESHOLD = 90;

/**
 * Dynamic batch size per learn round based on word difficulty level:
 * Level 1 / connectors = 5 words, Level 2 = 4 words, Level 3 (exemption) = 3 words.
 */
export function batchSizeForWords(words: Word[]): number {
  if (words.length === 0) return 4;
  const avgLevel = words.reduce((s, w) => s + w.level, 0) / words.length;
  if (avgLevel <= 1.35) return 5;
  if (avgLevel <= 2.35) return 4;
  return 3;
}

function chunkWords(words: Word[], size: number): Word[][] {
  const chunks: Word[][] = [];
  for (let i = 0; i < words.length; i += size) {
    chunks.push(words.slice(i, i + size));
  }
  return chunks;
}

function sampleEvenly(wordIds: string[], count: number): string[] {
  if (wordIds.length <= count) return [...wordIds];
  const out: string[] = [];
  const step = wordIds.length / count;
  for (let i = 0; i < count; i++) {
    out.push(wordIds[Math.floor(i * step)]);
  }
  return out;
}

function wrapUnitWithTests(
  unitId: string,
  lessonMilestones: Omit<Milestone, 'index' | 'kind'>[],
  allWordIds: string[],
  includeRs = false,
  includeRc = false,
): Milestone[] {
  const result: Milestone[] = [];
  let idx = 1;

  // 1. Unit Pre-Test
  result.push({
    id: `${unitId}_pretest`,
    unitId,
    kind: 'pretest',
    index: idx++,
    titleHe: 'מבחן פתיחה ליחידה',
    titleEn: 'Unit Pre-Test',
    wordIds: sampleEvenly(allWordIds, 12),
  });

  // 2. Blended Lessons with a Mid-Unit Re-Test halfway through
  const midPoint = Math.max(1, Math.floor(lessonMilestones.length / 2));
  const firstHalfWordIds: string[] = [];

  lessonMilestones.forEach((m, i) => {
    if (i < midPoint) firstHalfWordIds.push(...m.wordIds);
    result.push({
      ...m,
      kind: 'lesson',
      index: idx++,
    });
    if (i === midPoint - 1 && lessonMilestones.length >= 2) {
      result.push({
        id: `${unitId}_midtest`,
        unitId,
        kind: 'midtest',
        index: idx++,
        titleHe: 'מבחן ביניים — בדיקת התקדמות',
        titleEn: 'Mid-Unit Re-Test',
        wordIds: sampleEvenly(firstHalfWordIds, 12),
      });

      const gameMeta: Record<string, { id: 'connector' | 'match' | 'synonym' | 'root'; he: string; en: string }> = {
        unit_1_connectors: { id: 'connector', he: 'מיני-משחק · לוגיקת קישור', en: 'Mini-Game · Connector Logic' },
        unit_2_level1: { id: 'match', he: 'מיני-משחק · התאמת מילים מהירה', en: 'Mini-Game · Match Rush' },
        unit_3_level2: { id: 'synonym', he: 'מיני-משחק · ספרינט נרדפות', en: 'Mini-Game · Synonym Sprint' },
        unit_4_level3: { id: 'root', he: 'מיני-משחק · בונה שורשים', en: 'Mini-Game · Root Builder' },
      };
      const gm = gameMeta[unitId] ?? gameMeta.unit_2_level1;
      result.push({
        id: `${unitId}_game`,
        unitId,
        kind: 'game',
        gameId: gm.id,
        index: idx++,
        titleHe: gm.he,
        titleEn: gm.en,
        wordIds: [],
      });
    }
  });

  // 2.5 Strategy Lesson before Sentence Completion (Units 1, 2, 4)
  const scStratMeta: Record<string, { id: string; he: string; en: string }> = {
    unit_1_connectors: { id: 'strat_u1_2', he: 'אסטרטגיה · מלכודות ניגוד וויתור', en: 'Strategy · Contrast & Concession Traps' },
    unit_2_level1: { id: 'strat_u2_1', he: 'אסטרטגיה · לנחש לפני שמציצים בתשובות', en: 'Strategy · Predict Before Peeking' },
    unit_4_level3: { id: 'strat_u4_1', he: 'אסטרטגיה · פענוח מילים בעזרת שורשים', en: 'Strategy · Decoding Words with Roots' },
  };
  if (scStratMeta[unitId]) {
    const sm = scStratMeta[unitId];
    result.push({
      id: `${unitId}_strat_sc`,
      unitId,
      kind: 'strategy',
      strategyId: sm.id,
      index: idx++,
      titleHe: sm.he,
      titleEn: sm.en,
      wordIds: [],
    });
  }

  // 3. Amirnet Sentence Completion Practice for this unit
  result.push({
    id: `${unitId}_sc`,
    unitId,
    kind: 'sc_practice',
    index: idx++,
    titleHe: 'תרגול אמירנט — השלמת משפטים',
    titleEn: 'Amirnet Practice — Sentence Completion',
    wordIds: [],
  });

  // 4. Amirnet Restatements Practice (Units 2-4)
  if (includeRs) {
    if (unitId === 'unit_2_level1') {
      result.push({
        id: `${unitId}_strat_rs`,
        unitId,
        kind: 'strategy',
        strategyId: 'strat_u2_2',
        index: idx++,
        titleHe: 'אסטרטגיה · ניסוח מחדש ללא מלכודות',
        titleEn: 'Strategy · Restatements Core Meaning',
        wordIds: [],
      });
    }
    result.push({
      id: `${unitId}_rs`,
      unitId,
      kind: 'rs_practice',
      index: idx++,
      titleHe: 'תרגול אמירנט — ניסוח מחדש',
      titleEn: 'Amirnet Practice — Restatements',
      wordIds: [],
    });
  }

  // 5. Amirnet Reading Comprehension Practice (Units 3-4)
  if (includeRc) {
    if (unitId === 'unit_3_level2') {
      result.push({
        id: `${unitId}_strat_rc`,
        unitId,
        kind: 'strategy',
        strategyId: 'strat_u3_1',
        index: idx++,
        titleHe: 'אסטרטגיה · הבנת הנקרא — השאלות קודם!',
        titleEn: 'Strategy · Reading Comp: Questions First!',
        wordIds: [],
      });
    }
    result.push({
      id: `${unitId}_rc`,
      unitId,
      kind: 'rc_practice',
      index: idx++,
      titleHe: 'תרגול אמירנט — הבנת הנקרא',
      titleEn: 'Amirnet Practice — Reading Comprehension',
      wordIds: [],
    });
  }

  // 6. Unit Unlock Exam (90% unlocks next unit, 100% = Gold Crown)
  result.push({
    id: `${unitId}_exam`,
    unitId,
    kind: 'unlock_exam',
    index: idx++,
    titleHe: 'מבחן סיום יחידה 🏆',
    titleEn: 'Unit Unlock Exam 🏆',
    wordIds: sampleEvenly(allWordIds, 16),
  });

  return result;
}

/**
 * Builds the 4-unit ordered Amirnet vocabulary roadmap with integrated
 * Pre-Test -> Blended Lessons -> Mid-Unit Re-Test -> Unit Unlock Exam.
 */
export function buildRoadmap(words: Word[]): RoadmapUnit[] {
  const builtin = words.filter((w) => !w.isCustom);

  const unit1Words = builtin.filter(
    (w) => w.tags.includes('connector') || w.tags.includes('phrasal-verb') || w.pos === 'conn' || w.pos === 'phr',
  );
  const unit1Set = new Set(unit1Words.map((w) => w.id));

  const contrast = unit1Words.filter((w) => w.tags.includes('contrast') || w.tags.includes('concession'));
  const usedU1 = new Set(contrast.map((w) => w.id));
  const cause = unit1Words.filter((w) => !usedU1.has(w.id) && (w.tags.includes('cause') || w.tags.includes('effect')));
  cause.forEach((w) => usedU1.add(w.id));
  const addition = unit1Words.filter(
    (w) => !usedU1.has(w.id) && (w.tags.includes('addition') || w.tags.includes('emphasis') || w.tags.includes('example')),
  );
  addition.forEach((w) => usedU1.add(w.id));
  const phrasal = unit1Words.filter((w) => !usedU1.has(w.id) && (w.tags.includes('phrasal-verb') || w.pos === 'phr'));
  phrasal.forEach((w) => usedU1.add(w.id));
  const otherConn = unit1Words.filter((w) => !usedU1.has(w.id));

  const u1Groups: { he: string; en: string; items: Word[] }[] = [
    { he: 'מילות ניגוד וויתור', en: 'Contrast & Concession', items: contrast },
    { he: 'סיבה ותוצאה', en: 'Cause & Effect', items: cause },
    { he: 'הוספה, הדגשה ודוגמאות', en: 'Addition & Emphasis', items: addition },
    { he: 'תנאי, זמן וסיכום', en: 'Condition, Time & Flow', items: otherConn },
    ...chunkWords(phrasal, 18).map((chunk, i) => ({
      he: `ביטויים ופעלי קישור ${i + 1}`,
      en: `Academic Phrasal Verbs ${i + 1}`,
      items: chunk,
    })),
  ].filter((g) => g.items.length > 0);

  const u1WordIds = u1Groups.flatMap((g) => g.items.map((w) => w.id));
  const unit1: RoadmapUnit = {
    id: 'unit_1_connectors',
    order: 1,
    titleHe: 'יחידה 1 — מילות קישור ולוגיקה',
    titleEn: 'Unit 1 — Connectors & Logic',
    subtitleHe: 'הבסיס המהיר ביותר להשלמת משפטים וניסוח מחדש',
    subtitleEn: 'Fastest score boost for Sentence Completion & Restatements',
    accent: 'teal',
    allWordIds: u1WordIds,
    milestones: wrapUnitWithTests(
      'unit_1_connectors',
      u1Groups.map((g, idx) => ({
        id: `u1_m${idx + 1}`,
        unitId: 'unit_1_connectors',
        titleHe: g.he,
        titleEn: g.en,
        wordIds: g.items.map((w) => w.id),
      })),
      u1WordIds,
    ),
  };

  const makeLevelUnit = (
    level: 1 | 2 | 3,
    order: number,
    id: string,
    titleHe: string,
    titleEn: string,
    subtitleHe: string,
    subtitleEn: string,
    accent: RoadmapUnit['accent'],
  ): RoadmapUnit => {
    const lvlWords = builtin.filter((w) => !unit1Set.has(w.id) && w.level === level);
    const chunks = chunkWords(lvlWords, 20);
    const allIds = lvlWords.map((w) => w.id);
    return {
      id,
      order,
      titleHe,
      titleEn,
      subtitleHe,
      subtitleEn,
      accent,
      allWordIds: allIds,
      milestones: wrapUnitWithTests(
        id,
        chunks.map((chunk, idx) => {
          const hasPsych = chunk.filter((w) => w.tags.includes('psychology')).length >= 5;
          const hasSci = chunk.filter((w) => w.tags.includes('science')).length >= 5;
          const topicHe = hasPsych ? 'פסיכולוגיה ואקדמיה' : hasSci ? 'מדע ומחקר' : 'אוצר מילים אקדמי';
          const topicEn = hasPsych ? 'Psychology & Academic' : hasSci ? 'Science & Research' : 'Academic Vocabulary';
          return {
            id: `${id}_m${idx + 1}`,
            unitId: id,
            titleHe: `שלב ${idx + 1} · ${topicHe}`,
            titleEn: `Step ${idx + 1} · ${topicEn}`,
            wordIds: chunk.map((w) => w.id),
          };
        }),
        allIds,
        true,
        level >= 2,
      ),
    };
  };

  const unit2 = makeLevelUnit(
    1,
    2,
    'unit_2_level1',
    'יחידה 2 — בסיס אקדמי (רמה 1)',
    'Unit 2 — Core Academic (Level 1)',
    'מילות מפתח להבנת מאמרים וטקסטים אוניברסיטאיים',
    'Essential academic words for university reading',
    'blue',
  );

  const unit3 = makeLevelUnit(
    2,
    3,
    'unit_3_level2',
    'יחידה 3 — ביניים ופסיכולוגיה (רמה 2)',
    'Unit 3 — Upper-Int & Psychology (Level 2)',
    'מילים ברמת מתקדמים א׳–ב׳ עם דגש על מדעי החברה',
    'Upper-intermediate words with social-science focus',
    'amber',
  );

  const unit4 = makeLevelUnit(
    3,
    4,
    'unit_4_level3',
    'יחידה 4 — רמת פטור 134+ (רמה 3)',
    'Unit 4 — Exemption 134+ (Level 3)',
    'מילים מתקדמות שסוגרות את הפער לציון פטור',
    'High-tier C1/C2 vocabulary for 134+ exemption',
    'green',
  );

  return [unit1, unit2, unit3, unit4].filter((u) => u.allWordIds.length > 0);
}

/**
 * Strict unit progression:
 * - Unit 1 is always unlocked.
 * - Unit N+1 unlocks only after passing Unit N's Unit Unlock Exam (>=90%).
 */
export function isUnitUnlocked(
  unit: RoadmapUnit,
  units: RoadmapUnit[],
  unitProgress: Record<string, UnitProgress> = {},
): boolean {
  if (unit.order === 1) return true;
  const prevUnit = units.find((u) => u.order === unit.order - 1);
  if (!prevUnit) return true;
  const prevProg = unitProgress[prevUnit.id];
  return Boolean(prevProg && (prevProg.unlockExamScore ?? 0) >= UNLOCK_PASS_THRESHOLD);
}

export function getMilestoneProgress(
  milestone: Milestone,
  cards: Record<string, SrsCard>,
  unitProgress: Record<string, UnitProgress> = {},
  crownedMilestones: string[] = [],
  lessonProgress: Record<string, LessonRecord> = {},
): MilestoneProgress {
  const up = unitProgress[milestone.unitId];
  const hasCrown = crownedMilestones.includes(milestone.id);

  if (milestone.kind === 'pretest') {
    const score = up?.preTestScore ?? null;
    return {
      seen: score !== null ? milestone.wordIds.length : 0,
      mastered: 0,
      total: milestone.wordIds.length,
      pct: score ?? 0,
      completed: score !== null,
      score,
      goldCrown: score === 100,
    };
  }

  if (milestone.kind === 'midtest') {
    const score = up?.midTestScore ?? null;
    return {
      seen: score !== null ? milestone.wordIds.length : 0,
      mastered: 0,
      total: milestone.wordIds.length,
      pct: score ?? 0,
      completed: score !== null && score >= UNLOCK_PASS_THRESHOLD,
      score,
      goldCrown: score === 100,
    };
  }

  if (milestone.kind === 'game') {
    const score = up?.gameScore ?? null;
    return {
      seen: score !== null ? 1 : 0,
      mastered: 0,
      total: 1,
      pct: score ?? 0,
      completed: score !== null,
      score,
      goldCrown: score === 100,
    };
  }

  if (milestone.kind === 'strategy') {
    const lr = lessonProgress[milestone.id];
    const completed = Boolean(lr?.completed) || hasCrown;
    return {
      seen: completed ? 2 : 0,
      mastered: 0,
      total: 2,
      pct: completed ? 100 : 0,
      completed,
      score: lr?.score ?? null,
      goldCrown: Boolean(lr?.crowned) || hasCrown,
    };
  }

  if (milestone.kind === 'sc_practice') {
    const score = up?.scPracticeScore ?? null;
    return {
      seen: score !== null ? 8 : 0,
      mastered: 0,
      total: 8,
      pct: score ?? 0,
      completed: score !== null && score >= UNLOCK_PASS_THRESHOLD,
      score,
      goldCrown: score === 100,
    };
  }

  if (milestone.kind === 'rs_practice') {
    const score = up?.rsPracticeScore ?? null;
    return {
      seen: score !== null ? 6 : 0,
      mastered: 0,
      total: 6,
      pct: score ?? 0,
      completed: score !== null && score >= UNLOCK_PASS_THRESHOLD,
      score,
      goldCrown: score === 100,
    };
  }

  if (milestone.kind === 'rc_practice') {
    const score = up?.rcPracticeScore ?? null;
    return {
      seen: score !== null ? 5 : 0,
      mastered: 0,
      total: 5,
      pct: score ?? 0,
      completed: score !== null && score >= UNLOCK_PASS_THRESHOLD,
      score,
      goldCrown: score === 100,
    };
  }

  if (milestone.kind === 'unlock_exam') {
    const score = up?.unlockExamScore ?? null;
    return {
      seen: score !== null ? milestone.wordIds.length : 0,
      mastered: 0,
      total: milestone.wordIds.length,
      pct: score ?? 0,
      completed: score !== null && score >= UNLOCK_PASS_THRESHOLD,
      score,
      goldCrown: score === 100,
    };
  }

  // Regular blended lesson milestone
  const lr = lessonProgress[milestone.id];
  const total = milestone.wordIds.length;
  let seen = 0;
  let mastered = 0;
  for (const id of milestone.wordIds) {
    const c = cards[id];
    if (!c) continue;
    if (c.reps > 0 || c.known) seen++;
    if (cardStatus(c) === 'mastered') mastered++;
  }
  const isCompleted = Boolean(lr?.completed) || hasCrown || (total > 0 && seen >= total);
  const pct = isCompleted ? 100 : total > 0 ? Math.round((seen / total) * 100) : 0;
  return {
    seen: isCompleted ? total : seen,
    mastered,
    total,
    pct,
    completed: isCompleted,
    score: lr?.score ?? null,
    goldCrown: Boolean(lr?.crowned) || hasCrown,
  };
}

export function isMilestoneUnlocked(
  unit: RoadmapUnit,
  milestoneIndex: number,
  cards: Record<string, SrsCard>,
  unitProgress: Record<string, UnitProgress> = {},
  lessonProgress: Record<string, LessonRecord> = {},
): boolean {
  if (milestoneIndex <= 0) return true;
  const self = unit.milestones[milestoneIndex];
  if (self && getMilestoneProgress(self, cards, unitProgress, [], lessonProgress).completed) return true;
  const prev = unit.milestones[milestoneIndex - 1];
  if (!prev) return true;
  return getMilestoneProgress(prev, cards, unitProgress, [], lessonProgress).completed;
}

export function findActiveMilestoneId(
  units: RoadmapUnit[],
  cards: Record<string, SrsCard>,
  unitProgress: Record<string, UnitProgress> = {},
  lessonProgress: Record<string, LessonRecord> = {},
): string | null {
  for (const u of units) {
    if (!isUnitUnlocked(u, units, unitProgress)) continue;
    for (const m of u.milestones) {
      const p = getMilestoneProgress(m, cards, unitProgress, [], lessonProgress);
      if (!p.completed) return m.id;
    }
  }
  return units[0]?.milestones[0]?.id ?? null;
}
