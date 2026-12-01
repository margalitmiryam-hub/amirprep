import { describe, expect, it } from 'vitest';
import type { Word } from '../../types';
import { buildWordOptions } from '../distractors';

const mk = (id: string, en: string, he: string, pos: Word['pos'], level: 1 | 2 | 3, tags: string[], synonyms?: string[]): Word => ({
  id,
  en,
  he,
  pos,
  level,
  example: `Example with ${en}`,
  tags,
  synonyms,
});

describe('buildWordOptions (Amirnet-balanced distractors)', () => {
  const pool: Word[] = [
    mk('c1', 'on condition that', 'בתנאי ש-', 'conn', 2, ['connector', 'condition']),
    mk('c2', 'unless', 'אלא אם כן', 'conn', 1, ['connector', 'condition']),
    mk('c3', 'meanwhile', 'בינתיים', 'conn', 1, ['connector', 'time']),
    mk('c4', 'although', 'למרות ש-', 'conn', 1, ['connector', 'contrast']),
    mk('c5', 'consequently', 'כתוצאה מכך', 'conn', 2, ['connector', 'effect']),
    mk('c6', 'provided that', 'ובלבד ש-', 'conn', 2, ['connector', 'condition'], ['on condition that']),
    mk('v1', 'fabricate', 'לבדות / לזייף', 'v', 2, ['academic']),
    mk('a1', 'ardent', 'נלהב / יוקד', 'adj', 2, ['academic']),
    mk('v2', 'expend', 'להוציא / להשקיע', 'v', 2, ['academic']),
  ];

  it('picks same-POS connectors across logical categories instead of unrelated verbs/adjectives', () => {
    const target = pool[0]; // 'on condition that' (condition)
    const { options, correctIndex } = buildWordOptions(target, pool, 1);

    expect(options).toHaveLength(4);
    expect(options[correctIndex]).toBe('בתנאי ש-');
    // No verb/adjective giveaways
    expect(options).not.toContain('לבדות / לזייף');
    expect(options).not.toContain('נלהב / יוקד');
    expect(options).not.toContain('להוציא / להשקיע');
    // Includes cross-category connectors (contrast/effect/time)
    const crossCatMatches = ['בינתיים', 'למרות ש-', 'כתוצאה מכך'].filter((h) => options.includes(h));
    expect(crossCatMatches.length).toBeGreaterThanOrEqual(2);
  });

  it('avoids placing true synonyms of the target as wrong distractors', () => {
    const target = pool[0]; // synonym of c6 ('provided that')
    const { options } = buildWordOptions(target, pool, 1);
    expect(options).not.toContain('ובלבד ש-');
  });

  it('prevents two options from sharing overlapping Hebrew glosses (e.g. בגלל / מחמת + בגלל / בשל)', () => {
    const causePool: Word[] = [
      mk('h1', 'hence', 'מכאן ש- / לפיכך', 'conn', 2, ['connector', 'effect']),
      mk('h2', 'owing to', 'בגלל / מחמת', 'conn', 2, ['connector', 'cause']),
      mk('h3', 'due to', 'בגלל / בשל', 'conn', 2, ['connector', 'cause']),
      mk('h4', 'although', 'למרות ש-', 'conn', 1, ['connector', 'contrast']),
      mk('h5', 'meanwhile', 'בינתיים', 'conn', 1, ['connector', 'time']),
    ];
    const { options } = buildWordOptions(causePool[0], causePool, 1);
    const hasBoth = options.includes('בגלל / מחמת') && options.includes('בגלל / בשל');
    expect(hasBoth).toBe(false);
  });
});
