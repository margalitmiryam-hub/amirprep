import { describe, expect, it } from 'vitest';
import { BUILTIN_WORDS } from '../../data/wordBank';
import { createMasteredCard, createNewCard, reviewCard } from '../srs';
import {
  batchSizeForWords,
  buildRoadmap,
  findActiveMilestoneId,
  getMilestoneProgress,
  isMilestoneUnlocked,
  isUnitUnlocked,
  UNLOCK_PASS_THRESHOLD,
} from '../roadmap';

describe('Unified Learning Roadmap engine', () => {
  it('picks dynamic batch sizes based on word difficulty level (L1=5, L2=4, L3=3)', () => {
    const l1 = BUILTIN_WORDS.filter((w) => w.level === 1).slice(0, 10);
    const l2 = BUILTIN_WORDS.filter((w) => w.level === 2).slice(0, 10);
    const l3 = BUILTIN_WORDS.filter((w) => w.level === 3).slice(0, 10);
    expect(batchSizeForWords(l1)).toBe(5);
    expect(batchSizeForWords(l2)).toBe(4);
    expect(batchSizeForWords(l3)).toBe(3);
    expect(UNLOCK_PASS_THRESHOLD).toBe(90);
  });
  it('organizes all built-in words into 4 units each with Pre-Test, Lessons, Mid-Test, and Unlock Exam', () => {
    const units = buildRoadmap(BUILTIN_WORDS);
    expect(units).toHaveLength(4);
    const totalWords = units.reduce((sum, u) => sum + u.allWordIds.length, 0);
    expect(totalWords).toBe(BUILTIN_WORDS.length);

    for (const u of units) {
      expect(u.milestones[0].kind).toBe('pretest');
      expect(u.milestones.some((m) => m.kind === 'midtest')).toBe(true);
      expect(u.milestones[u.milestones.length - 1].kind).toBe('unlock_exam');
    }
  });

  it('starts with only Unit 1 unlocked and unlocks Unit 2 when Unit 1 Unlock Exam >= 85%', () => {
    const units = buildRoadmap(BUILTIN_WORDS);
    expect(isUnitUnlocked(units[0], units, {}, {})).toBe(true);
    expect(isUnitUnlocked(units[1], units, {}, {})).toBe(false);

    const progress = {
      [units[0].id]: {
        unitId: units[0].id,
        preTestScore: 40,
        midTestScore: 70,
        unlockExamScore: UNLOCK_PASS_THRESHOLD,
        unlocked: true,
        goldCrown: false,
        updatedAt: 1,
      },
    };
    expect(isUnitUnlocked(units[1], units, progress, {})).toBe(true);
    expect(isUnitUnlocked(units[2], units, progress, {})).toBe(false);
  });

  it('smart-unlocks the next unit if Pre-Test >= 85% or >= 85% of words are mastered', () => {
    const units = buildRoadmap(BUILTIN_WORDS);
    const cards = Object.fromEntries(
      units[0].allWordIds.map((id) => [id, createMasteredCard(id, 0)]),
    );
    expect(isUnitUnlocked(units[1], units, {}, cards)).toBe(true);
  });

  it('advances active milestone from Pre-Test to Lesson 1 after Pre-Test completes', () => {
    const units = buildRoadmap(BUILTIN_WORDS);
    expect(findActiveMilestoneId(units, {}, {})).toBe(units[0].milestones[0].id);

    const progress = {
      [units[0].id]: {
        unitId: units[0].id,
        preTestScore: 50,
        midTestScore: null,
        unlockExamScore: null,
        unlocked: true,
        goldCrown: false,
        updatedAt: 1,
      },
    };
    expect(findActiveMilestoneId(units, {}, progress)).toBe(units[0].milestones[1].id);

    const lesson1 = units[0].milestones[1];
    expect(isMilestoneUnlocked(units[0], 1, {}, progress)).toBe(true);
    expect(isMilestoneUnlocked(units[0], 2, {}, progress)).toBe(false);

    const cards = Object.fromEntries(
      lesson1.wordIds.map((id) => [id, reviewCard(createNewCard(id, 0), 2, 0)]),
    );
    expect(getMilestoneProgress(lesson1, cards, progress).completed).toBe(true);
    expect(isMilestoneUnlocked(units[0], 2, cards, progress)).toBe(true);
  });
});
