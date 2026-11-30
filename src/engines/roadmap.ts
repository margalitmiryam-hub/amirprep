import { cardStatus } from './srs';
import type { SrsCard, Word } from '../types';

export interface Milestone {
  id: string;
  unitId: string;
  index: number;
  titleHe: string;
  titleEn: string;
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
  milestones: Milestone[];
}

export interface MilestoneProgress {
  seen: number;
  mastered: number;
  total: number;
  pct: number;
  completed: boolean;
}

function chunkWords(words: Word[], size: number): Word[][] {
  const chunks: Word[][] = [];
  for (let i = 0; i < words.length; i += size) {
    chunks.push(words.slice(i, i + size));
  }
  return chunks;
}

/**
 * Builds the 4-unit ordered Amirnet vocabulary roadmap from built-in words.
 * Order: Connectors & Phrasal Verbs -> Level 1 -> Level 2 -> Level 3 (Exemption 134+).
 */
export function buildRoadmap(words: Word[]): RoadmapUnit[] {
  const builtin = words.filter((w) => !w.isCustom);

  // Unit 1: Connectors & Phrasal Verbs (IDs w_0001..w_0120 or tagged connector/phrasal-verb)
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

  const unit1: RoadmapUnit = {
    id: 'unit_1_connectors',
    order: 1,
    titleHe: 'יחידה 1 — מילות קישור ולוגיקה',
    titleEn: 'Unit 1 — Connectors & Logic',
    subtitleHe: 'הבסיס המהיר ביותר להשלמת משפטים וניסוח מחדש',
    subtitleEn: 'Fastest score boost for Sentence Completion & Restatements',
    accent: 'teal',
    milestones: u1Groups.map((g, idx) => ({
      id: `u1_m${idx + 1}`,
      unitId: 'unit_1_connectors',
      index: idx + 1,
      titleHe: g.he,
      titleEn: g.en,
      wordIds: g.items.map((w) => w.id),
    })),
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
    return {
      id,
      order,
      titleHe,
      titleEn,
      subtitleHe,
      subtitleEn,
      accent,
      milestones: chunks.map((chunk, idx) => {
        const hasPsych = chunk.filter((w) => w.tags.includes('psychology')).length >= 5;
        const hasSci = chunk.filter((w) => w.tags.includes('science')).length >= 5;
        const topicHe = hasPsych ? 'פסיכולוגיה ואקדמיה' : hasSci ? 'מדע ומחקר' : 'אוצר מילים אקדמי';
        const topicEn = hasPsych ? 'Psychology & Academic' : hasSci ? 'Science & Research' : 'Academic Vocabulary';
        return {
          id: `${id}_m${idx + 1}`,
          unitId: id,
          index: idx + 1,
          titleHe: `שלב ${idx + 1} · ${topicHe}`,
          titleEn: `Step ${idx + 1} · ${topicEn}`,
          wordIds: chunk.map((w) => w.id),
        };
      }),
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

  return [unit1, unit2, unit3, unit4].filter((u) => u.milestones.length > 0);
}

export function getMilestoneProgress(
  milestone: Milestone,
  cards: Record<string, SrsCard>,
): MilestoneProgress {
  const total = milestone.wordIds.length;
  let seen = 0;
  let mastered = 0;
  for (const id of milestone.wordIds) {
    const c = cards[id];
    if (!c) continue;
    if (c.reps > 0 || c.known) seen++;
    if (cardStatus(c) === 'mastered') mastered++;
  }
  const pct = total > 0 ? Math.round((seen / total) * 100) : 0;
  return {
    seen,
    mastered,
    total,
    pct,
    completed: total > 0 && seen >= total,
  };
}

export function findActiveMilestoneId(
  units: RoadmapUnit[],
  cards: Record<string, SrsCard>,
): string | null {
  for (const u of units) {
    for (const m of u.milestones) {
      const p = getMilestoneProgress(m, cards);
      if (!p.completed) return m.id;
    }
  }
  return units[units.length - 1]?.milestones.slice(-1)[0]?.id ?? null;
}
