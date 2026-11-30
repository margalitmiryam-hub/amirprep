import type { SrsCard, SrsGrade } from '../types';

export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

export function createNewCard(wordId: string, now = Date.now()): SrsCard {
  return {
    wordId,
    ease: 2.5,
    interval: 0,
    reps: 0,
    due: now,
    lapses: 0,
    updatedAt: now,
  };
}

export function createMasteredCard(wordId: string, now = Date.now()): SrsCard {
  return {
    wordId,
    ease: 2.6,
    interval: 21,
    reps: 3,
    due: now + 21 * DAY_MS,
    lapses: 0,
    known: true,
    updatedAt: now,
  };
}

/**
 * SM-2 variant spaced-repetition review.
 * grade: 0 = Again, 1 = Hard, 2 = Good, 3 = Easy
 */
export function reviewCard(card: SrsCard, grade: SrsGrade, now = Date.now()): SrsCard {
  if (grade === 0) {
    return {
      ...card,
      reps: 0,
      lapses: card.lapses + 1,
      interval: 0,
      due: now + 10 * MINUTE_MS,
      ease: Math.max(1.3, Number((card.ease - 0.2).toFixed(2))),
      known: false,
      updatedAt: now,
    };
  }

  const easeDelta = grade === 1 ? -0.15 : grade === 2 ? 0 : 0.15;
  const ease = Math.max(1.3, Number((card.ease + easeDelta).toFixed(2)));

  let interval: number;
  if (card.reps === 0) {
    interval = grade === 3 ? 4 : grade === 1 ? 1 : 1;
  } else if (card.reps === 1) {
    interval = grade === 3 ? 5 : grade === 1 ? 2 : 3;
  } else {
    const mult = grade === 1 ? 0.8 : grade === 3 ? 1.3 : 1;
    interval = Math.max(1, Math.round(card.interval * ease * mult));
  }

  return {
    ...card,
    ease,
    interval,
    reps: card.reps + 1,
    due: now + interval * DAY_MS,
    updatedAt: now,
  };
}

export function previewIntervalLabel(card: SrsCard, grade: SrsGrade, lang: 'he' | 'en'): string {
  const next = reviewCard(card, grade, 0);
  if (next.interval === 0) {
    return lang === 'he' ? '10 דק׳' : '10m';
  }
  if (next.interval === 1) {
    return lang === 'he' ? 'יום 1' : '1d';
  }
  if (next.interval < 30) {
    return lang === 'he' ? `${next.interval} ימים` : `${next.interval}d`;
  }
  const months = Math.round(next.interval / 30);
  return lang === 'he' ? `${months} חוד׳` : `${months}mo`;
}

export function xpForGrade(grade: SrsGrade, isNew: boolean): number {
  if (grade === 0) return 2;
  const base = isNew ? 10 : 6;
  return base + (grade === 3 ? 4 : grade === 2 ? 2 : 0);
}

export function cardStatus(card?: SrsCard): 'new' | 'learning' | 'mastered' {
  if (!card) return 'new';
  if (card.reps >= 3 && card.interval >= 14) return 'mastered';
  return 'learning';
}

export function computeStreak(lastStudyDate: string | null, currentStreak: number, today: string): number {
  if (!lastStudyDate) return 1;
  if (lastStudyDate === today) return Math.max(1, currentStreak);
  const last = new Date(`${lastStudyDate}T00:00:00`);
  const cur = new Date(`${today}T00:00:00`);
  const diffDays = Math.round((cur.getTime() - last.getTime()) / DAY_MS);
  if (diffDays === 1) return currentStreak + 1;
  return 1;
}
