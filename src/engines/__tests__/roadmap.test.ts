import { describe, expect, it } from 'vitest';
import { BUILTIN_WORDS } from '../../data/wordBank';
import { createMasteredCard, createNewCard, reviewCard } from '../srs';
import { buildRoadmap, findActiveMilestoneId, getMilestoneProgress } from '../roadmap';

describe('Learning Roadmap engine', () => {
  it('organizes all built-in words into 4 ordered units with non-empty milestones', () => {
    const units = buildRoadmap(BUILTIN_WORDS);
    expect(units).toHaveLength(4);
    const totalWords = units.reduce(
      (sum, u) => sum + u.milestones.reduce((s, m) => s + m.wordIds.length, 0),
      0,
    );
    expect(totalWords).toBe(BUILTIN_WORDS.length);
    expect(units[0].id).toBe('unit_1_connectors');
    expect(units[3].id).toBe('unit_4_level3');
  });

  it('tracks milestone completion and advances the active milestone', () => {
    const units = buildRoadmap(BUILTIN_WORDS);
    const first = units[0].milestones[0];
    const second = units[0].milestones[1];

    expect(findActiveMilestoneId(units, {})).toBe(first.id);

    const cards = Object.fromEntries(
      first.wordIds.map((id) => [id, reviewCard(createNewCard(id, 0), 2, 0)]),
    );
    const prog = getMilestoneProgress(first, cards);
    expect(prog.completed).toBe(true);
    expect(prog.pct).toBe(100);
    expect(findActiveMilestoneId(units, cards)).toBe(second.id);
  });

  it('counts placement-mastered words toward milestone progress', () => {
    const units = buildRoadmap(BUILTIN_WORDS);
    const first = units[0].milestones[0];
    const cards = { [first.wordIds[0]]: createMasteredCard(first.wordIds[0], 0) };
    const prog = getMilestoneProgress(first, cards);
    expect(prog.seen).toBe(1);
    expect(prog.mastered).toBe(1);
  });
});
