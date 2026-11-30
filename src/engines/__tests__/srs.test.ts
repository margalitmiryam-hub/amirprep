import { describe, expect, it } from 'vitest';
import {
  cardStatus,
  computeStreak,
  createMasteredCard,
  createNewCard,
  DAY_MS,
  MINUTE_MS,
  previewIntervalLabel,
  reviewCard,
  xpForGrade,
} from '../srs';

describe('SRS engine (SM-2 variant)', () => {
  it('resets reps and schedules 10-minute retry on Again (grade 0)', () => {
    const now = 1_700_000_000_000;
    const card = { ...createNewCard('w_0001', now), reps: 3, interval: 12, ease: 2.5 };
    const next = reviewCard(card, 0, now);
    expect(next.reps).toBe(0);
    expect(next.lapses).toBe(1);
    expect(next.interval).toBe(0);
    expect(next.due).toBe(now + 10 * MINUTE_MS);
    expect(next.ease).toBe(2.3);
  });

  it('never drops ease below 1.3', () => {
    let card = createNewCard('w_0001', 0);
    for (let i = 0; i < 12; i++) {
      card = reviewCard(card, 0, i * 1000);
    }
    expect(card.ease).toBeGreaterThanOrEqual(1.3);
  });

  it('advances intervals on consecutive Good (grade 2) reviews', () => {
    const t0 = 1_000_000;
    let card = createNewCard('w_0002', t0);
    card = reviewCard(card, 2, t0);
    expect(card.reps).toBe(1);
    expect(card.interval).toBe(1);
    expect(card.due).toBe(t0 + 1 * DAY_MS);

    card = reviewCard(card, 2, t0 + 1 * DAY_MS);
    expect(card.reps).toBe(2);
    expect(card.interval).toBe(3);

    card = reviewCard(card, 2, t0 + 4 * DAY_MS);
    expect(card.reps).toBe(3);
    expect(card.interval).toBeGreaterThanOrEqual(7);
  });

  it('gives longer intervals and higher ease on Easy (grade 3)', () => {
    const card = createNewCard('w_0003', 0);
    const easy = reviewCard(card, 3, 0);
    const good = reviewCard(card, 2, 0);
    expect(easy.interval).toBeGreaterThan(good.interval);
    expect(easy.ease).toBeGreaterThan(good.ease);
  });

  it('computes preview labels in Hebrew and English', () => {
    const card = createNewCard('w_0004', 0);
    expect(previewIntervalLabel(card, 0, 'en')).toBe('10m');
    expect(previewIntervalLabel(card, 0, 'he')).toBe('10 דק׳');
    expect(previewIntervalLabel(card, 3, 'en')).toBe('4d');
  });

  it('classifies card status accurately', () => {
    expect(cardStatus(undefined)).toBe('new');
    expect(cardStatus(createNewCard('w_1'))).toBe('learning');
    expect(cardStatus(createMasteredCard('w_1'))).toBe('mastered');
  });

  it('computes daily streaks accurately', () => {
    expect(computeStreak(null, 0, '2026-11-29')).toBe(1);
    expect(computeStreak('2026-11-29', 4, '2026-11-29')).toBe(4);
    expect(computeStreak('2026-11-28', 4, '2026-11-29')).toBe(5);
    expect(computeStreak('2026-11-26', 4, '2026-11-29')).toBe(1);
  });

  it('awards XP proportionally', () => {
    expect(xpForGrade(0, true)).toBe(2);
    expect(xpForGrade(3, true)).toBeGreaterThan(xpForGrade(2, false));
  });
});
