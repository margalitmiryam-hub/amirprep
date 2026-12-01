import { describe, expect, it } from 'vitest';
import {
  buildDailySchedule,
  computeReadiness,
  estimateAmirnetScore,
  getAmirnetBand,
  nextAdaptiveDifficulty,
} from '../mockExam';

describe('mockExam engine', () => {
  it('estimates Amirnet scores across the 50-150 range', () => {
    const low = estimateAmirnetScore([
      { difficulty: 1, correct: false },
      { difficulty: 1, correct: false },
      { difficulty: 1, correct: false },
      { difficulty: 1, correct: false },
    ]);
    expect(low).toBe(50);

    const perfectHard = estimateAmirnetScore(
      Array.from({ length: 10 }, () => ({ difficulty: 3, correct: true })),
    );
    expect(perfectHard).toBeGreaterThanOrEqual(145);
    expect(perfectHard).toBeLessThanOrEqual(150);

    const mid = estimateAmirnetScore([
      { difficulty: 2, correct: true },
      { difficulty: 2, correct: true },
      { difficulty: 2, correct: false },
      { difficulty: 2, correct: false },
    ]);
    expect(mid).toBeGreaterThan(80);
    expect(mid).toBeLessThan(120);
  });

  it('maps OpenU bands accurately including 134+ exemption', () => {
    expect(getAmirnetBand(134).id).toBe('exemption');
    expect(getAmirnetBand(133).id).toBe('adv_b');
    expect(getAmirnetBand(110).id).toBe('adv_a');
    expect(getAmirnetBand(88).id).toBe('basic');
  });

  it('adapts section difficulty based on running accuracy', () => {
    expect(nextAdaptiveDifficulty([])).toBe(2);
    expect(
      nextAdaptiveDifficulty([
        { difficulty: 2, correct: true },
        { difficulty: 2, correct: true },
        { difficulty: 2, correct: true },
        { difficulty: 2, correct: true },
      ]),
    ).toBe(3);
    expect(
      nextAdaptiveDifficulty([
        { difficulty: 2, correct: false },
        { difficulty: 2, correct: false },
        { difficulty: 2, correct: false },
        { difficulty: 2, correct: true },
      ]),
    ).toBe(1);
  });

  it('computes Ready-to-Book status after consistent >=134 mocks', () => {
    expect(computeReadiness([]).status).toBe('building');
    expect(
      computeReadiness([
        { id: 'm1', completedAt: 100, estimatedScore: 126, totalCorrect: 18, totalQuestions: 23, durationSec: 1800, sections: [] },
      ]).status,
    ).toBe('close');
    expect(
      computeReadiness([
        { id: 'm1', completedAt: 100, estimatedScore: 135, totalCorrect: 20, totalQuestions: 23, durationSec: 1800, sections: [] },
        { id: 'm2', completedAt: 200, estimatedScore: 138, totalCorrect: 21, totalQuestions: 23, durationSec: 1800, sections: [] },
      ]).status,
    ).toBe('ready');
  });

  it('builds a 3-step personalized daily schedule', () => {
    const plan = buildDailySchedule({
      dueCards: 12,
      dailyReviewsDone: 5,
      dailyGoal: 15,
      skillStats: {
        SC: { correct: 8, total: 10, pct: 80 },
        RS: { correct: 2, total: 6, pct: 33 },
        RC: { correct: 4, total: 5, pct: 80 },
      },
      mocks: [],
    });
    expect(plan).toHaveLength(3);
    expect(plan[1].titleEn).toContain('Restatements');
    expect(plan[2].id).toBe('mock');
  });
});
