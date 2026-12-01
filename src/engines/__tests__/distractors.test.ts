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

describe('buildWordOptions (smart distractors)', () => {
  const pool: Word[] = [
    mk('c1', 'on condition that', 'בתנאי ש-', 'conn', 2, ['connector', 'condition']),
    mk('c2', 'unless', 'אלא אם כן', 'conn', 1, ['connector', 'condition']),
    mk('c3', 'meanwhile', 'בינתיים', 'conn', 1, ['connector', 'time']),
    mk('c4', 'although', 'למרות ש-', 'conn', 1, ['connector', 'contrast']),
    mk('c5', 'provided that', 'ובלבד ש-', 'conn', 2, ['connector', 'condition'], ['on condition that']),
    mk('v1', 'fabricate', 'לבדות / לזייף', 'v', 2, ['academic']),
    mk('a1', 'ardent', 'נלהב / יוקד', 'adj', 2, ['academic']),
    mk('v2', 'expend', 'להוציא / להשקיע', 'v', 2, ['academic']),
  ];

  it('picks same-POS connectors instead of unrelated verbs/adjectives', () => {
    const target = pool[0]; // 'on condition that'
    const { options, correctIndex } = buildWordOptions(target, pool, 1);

    expect(options).toHaveLength(4);
    expect(options[correctIndex]).toBe('בתנאי ש-');
    // None of the verb/adj distractors should appear when enough connectors exist
    expect(options).not.toContain('לבדות / לזייף');
    expect(options).not.toContain('נלהב / יוקד');
    expect(options).not.toContain('להוציא / להשקיע');
  });

  it('avoids placing true synonyms of the target as wrong distractors', () => {
    const target = pool[0]; // synonym of c5 ('provided that')
    const { options } = buildWordOptions(target, pool, 1);
    expect(options).not.toContain('ובלבד ש-');
  });
});
