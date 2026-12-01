import type { MockExamResult, Question, QuestionAttempt, ReadingPassage } from '../types';

export interface MockSectionSpec {
  index: number;
  type: 'SC' | 'RS' | 'RC';
  count: number;
  timeLimitSec: number;
  labelHe: string;
  labelEn: string;
}

/** Real 6-section Amirnet exam blueprint (39 minutes total, 23 questions). */
export const FULL_MOCK_SECTIONS: MockSectionSpec[] = [
  { index: 0, type: 'SC', count: 4, timeLimitSec: 240, labelHe: 'פרק 1 · השלמת משפטים', labelEn: 'Section 1 · Sentence Completion' },
  { index: 1, type: 'SC', count: 4, timeLimitSec: 240, labelHe: 'פרק 2 · השלמת משפטים', labelEn: 'Section 2 · Sentence Completion' },
  { index: 2, type: 'RC', count: 5, timeLimitSec: 900, labelHe: 'פרק 3 · הבנת הנקרא', labelEn: 'Section 3 · Reading Comprehension' },
  { index: 3, type: 'RS', count: 3, timeLimitSec: 360, labelHe: 'פרק 4 · ניסוח מחדש', labelEn: 'Section 4 · Restatements' },
  { index: 4, type: 'RS', count: 3, timeLimitSec: 360, labelHe: 'פרק 5 · ניסוח מחדש', labelEn: 'Section 5 · Restatements' },
  { index: 5, type: 'SC', count: 4, timeLimitSec: 240, labelHe: 'פרק 6 · השלמת משפטים', labelEn: 'Section 6 · Sentence Completion' },
];

/** Shorter 3-section Mini-Mock for busy days (25 min -> 12 questions, 1 of each type). */
export const MINI_MOCK_SECTIONS: MockSectionSpec[] = [
  { index: 0, type: 'SC', count: 4, timeLimitSec: 240, labelHe: 'פרק 1 · השלמת משפטים', labelEn: 'Section 1 · Sentence Completion' },
  { index: 1, type: 'RS', count: 3, timeLimitSec: 360, labelHe: 'פרק 2 · ניסוח מחדש', labelEn: 'Section 2 · Restatements' },
  { index: 2, type: 'RC', count: 5, timeLimitSec: 900, labelHe: 'פרק 3 · הבנת הנקרא', labelEn: 'Section 3 · Reading Comprehension' },
];

export interface AnsweredItem {
  difficulty: number;
  correct: boolean;
}

/**
 * IRT-inspired Amirnet 50-150 score estimator.
 * Combines weighted difficulty credit with overall accuracy so answering harder
 * items pushes the estimate into the 120-150 range, matching adaptive scoring.
 */
export function estimateAmirnetScore(items: AnsweredItem[]): number {
  if (items.length === 0) return 50;

  let weightedEarned = 0;
  let weightedMax = 0;
  let rawCorrect = 0;

  for (const it of items) {
    const d = Math.max(1, Math.min(3, it.difficulty || 1));
    // Harder questions carry higher IRT information weight
    const w = 0.75 + d * 0.35; // d=1 -> 1.10, d=2 -> 1.45, d=3 -> 1.80
    weightedMax += w;
    if (it.correct) {
      rawCorrect++;
      weightedEarned += w;
    }
  }

  const rawRatio = rawCorrect / items.length;
  const weightedRatio = weightedMax > 0 ? weightedEarned / weightedMax : rawRatio;

  // Avg difficulty bonus: solving high-difficulty adaptive sections unlocks the 134-150 band
  const avgDiff = items.reduce((s, it) => s + Math.max(1, Math.min(3, it.difficulty || 1)), 0) / items.length;
  const diffFactor = Math.min(1, Math.max(0.75, 0.78 + (avgDiff - 1) * 0.14));

  const blended = (weightedRatio * 0.65 + rawRatio * 0.35) * diffFactor;
  // Map [0, 1] -> [50, 150] with realistic Amirnet curve
  const score = Math.round(50 + Math.pow(blended, 0.92) * 100);
  return Math.max(50, Math.min(150, score));
}

export interface AmirnetBand {
  id: 'exemption' | 'adv_b' | 'adv_a' | 'basic';
  labelHe: string;
  labelEn: string;
  color: string;
}

export function getAmirnetBand(score: number): AmirnetBand {
  if (score >= 134) {
    return { id: 'exemption', labelHe: 'פטור מאנגלית (134+)', labelEn: 'Exemption (134+)', color: 'var(--green)' };
  }
  if (score >= 120) {
    return { id: 'adv_b', labelHe: 'מתקדמים ב׳ (120–133)', labelEn: 'Advanced B (120–133)', color: 'var(--primary)' };
  }
  if (score >= 100) {
    return { id: 'adv_a', labelHe: 'מתקדמים א׳ (100–119)', labelEn: 'Advanced A (100–119)', color: 'var(--amber)' };
  }
  return { id: 'basic', labelHe: 'בסיסי / טרום-בסיסי (<100)', labelEn: 'Basic (<100)', color: 'var(--red)' };
}

/**
 * Picks target difficulty (1, 2, or 3) for the next adaptive section
 * based on cumulative accuracy so far.
 */
export function nextAdaptiveDifficulty(answeredSoFar: AnsweredItem[]): number {
  if (answeredSoFar.length === 0) return 2;
  const pct = answeredSoFar.filter((a) => a.correct).length / answeredSoFar.length;
  if (pct >= 0.78) return 3;
  if (pct >= 0.45) return 2;
  return 1;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Selects `count` unused questions closest to `targetDifficulty`.
 */
export function pickAdaptiveQuestions(
  pool: Question[],
  count: number,
  targetDifficulty: number,
  usedIds: Set<string>,
): Question[] {
  const avail = pool.filter((q) => !usedIds.has(q.id));
  const exact = shuffle(avail.filter((q) => Math.round(q.difficulty) === targetDifficulty));
  const near = shuffle(avail.filter((q) => Math.abs(Math.round(q.difficulty) - targetDifficulty) === 1));
  const rest = shuffle(avail.filter((q) => Math.abs(Math.round(q.difficulty) - targetDifficulty) > 1));
  const picked = [...exact, ...near, ...rest].slice(0, count);
  picked.forEach((q) => usedIds.add(q.id));
  return picked;
}

export function pickAdaptivePassage(
  passages: ReadingPassage[],
  targetDifficulty: number,
  usedPassageIds: Set<string>,
): ReadingPassage | undefined {
  const avail = passages.filter((p) => !usedPassageIds.has(p.id));
  const pool = avail.length > 0 ? avail : passages;
  const sorted = [...pool].sort(
    (a, b) => Math.abs(a.difficulty - targetDifficulty) - Math.abs(b.difficulty - targetDifficulty),
  );
  const topCandidates = sorted.slice(0, Math.min(3, sorted.length));
  const picked = shuffle(topCandidates)[0];
  if (picked) usedPassageIds.add(picked.id);
  return picked;
}

export interface ReadinessStatus {
  status: 'ready' | 'close' | 'building';
  latestScore: number | null;
  bestScore: number | null;
  gapTo134: number | null;
  mocksCount: number;
}

export function computeReadiness(mocks: MockExamResult[] = []): ReadinessStatus {
  if (mocks.length === 0) {
    return { status: 'building', latestScore: null, bestScore: null, gapTo134: null, mocksCount: 0 };
  }
  const sorted = [...mocks].sort((a, b) => a.completedAt - b.completedAt);
  const latestScore = sorted[sorted.length - 1].estimatedScore;
  const bestScore = Math.max(...sorted.map((m) => m.estimatedScore));
  const recent2 = sorted.slice(-2);
  const recent3 = sorted.slice(-3);

  let status: ReadinessStatus['status'] = 'building';
  if (
    (recent2.length >= 2 && recent2.every((m) => m.estimatedScore >= 134)) ||
    (recent3.length >= 3 && recent3.every((m) => m.estimatedScore >= 130))
  ) {
    status = 'ready';
  } else if (latestScore >= 120 || bestScore >= 125) {
    status = 'close';
  }

  return {
    status,
    latestScore,
    bestScore,
    gapTo134: Math.max(0, 134 - latestScore),
    mocksCount: mocks.length,
  };
}

export interface SkillStats {
  SC: { correct: number; total: number; pct: number | null };
  RS: { correct: number; total: number; pct: number | null };
  RC: { correct: number; total: number; pct: number | null };
}

export function computeSkillStats(attempts: QuestionAttempt[]): SkillStats {
  const init = () => ({ correct: 0, total: 0, pct: null as number | null });
  const stats: SkillStats = { SC: init(), RS: init(), RC: init() };
  for (const a of attempts) {
    if (a.type === 'SC' || a.type === 'RS' || a.type === 'RC') {
      stats[a.type].total++;
      if (a.correct) stats[a.type].correct++;
    }
  }
  for (const k of ['SC', 'RS', 'RC'] as const) {
    if (stats[k].total > 0) {
      stats[k].pct = Math.round((stats[k].correct / stats[k].total) * 100);
    }
  }
  return stats;
}

export interface StudyPlanItem {
  id: string;
  titleHe: string;
  titleEn: string;
  minutes: number;
  done: boolean;
}

export function buildDailySchedule(params: {
  dueCards: number;
  dailyReviewsDone: number;
  dailyGoal: number;
  skillStats: SkillStats;
  mocks: MockExamResult[];
}): StudyPlanItem[] {
  const { dueCards, dailyReviewsDone, dailyGoal, skillStats, mocks } = params;
  const items: StudyPlanItem[] = [];

  // 1. Vocabulary SRS & Roadmap
  items.push({
    id: 'vocab',
    titleHe:
      dueCards > 0
        ? `חזרה על ${Math.min(dueCards, 20)} מילים ממתינות + שיעור חדש במסלול`
        : `למידת ${dailyGoal} מילים חדשות במסלול היומי`,
    titleEn:
      dueCards > 0
        ? `Review ${Math.min(dueCards, 20)} due cards + 1 roadmap lesson`
        : `Learn ${dailyGoal} new words on your roadmap`,
    minutes: 8,
    done: dailyReviewsDone >= dailyGoal,
  });

  // 2. Weakest Amirnet skill drill
  const ranked = (['SC', 'RS', 'RC'] as const)
    .map((k) => ({ k, pct: skillStats[k].pct ?? -1, total: skillStats[k].total }))
    .sort((a, b) => a.pct - b.pct);
  const weakest = ranked[0]?.k ?? 'SC';
  const weakLabels: Record<'SC' | 'RS' | 'RC', { he: string; en: string }> = {
    SC: { he: 'פרק תרגול השלמת משפטים (4 שאלות)', en: '1 Sentence Completion drill (4 Q)' },
    RS: { he: 'פרק תרגול ניסוח מחדש (3 שאלות)', en: '1 Restatements drill (3 Q)' },
    RC: { he: 'קטע הבנת הנקרא אחד (5 שאלות)', en: '1 Reading Comprehension passage (5 Q)' },
  };
  items.push({
    id: 'skill',
    titleHe: `חיזוק נקודת תורפה: ${weakLabels[weakest].he}`,
    titleEn: `Focus weak spot: ${weakLabels[weakest].en}`,
    minutes: weakest === 'RC' ? 12 : 6,
    done: false,
  });

  // 3. Weekly Mock Exam or Quick Mini-Game
  const lastMockAt = mocks.length > 0 ? Math.max(...mocks.map((m) => m.completedAt)) : 0;
  const daysSinceMock = lastMockAt ? (Date.now() - lastMockAt) / 86_400_000 : 999;
  if (daysSinceMock >= 6) {
    items.push({
      id: 'mock',
      titleHe: 'סימולציה שבועית (מבחן מלא או מיני-סימולציה)',
      titleEn: 'Weekly Mock Exam (Full or Mini-Mock)',
      minutes: 15,
      done: false,
    });
  } else {
    items.push({
      id: 'game',
      titleHe: 'מיני-משחק מהיר לחיזוק מהירות שליפה',
      titleEn: '1 fast Mini-Game for recall speed',
      minutes: 2,
      done: false,
    });
  }

  return items;
}
