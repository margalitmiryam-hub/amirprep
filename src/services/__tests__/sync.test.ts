import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../../db/schema';
import { createNewCard } from '../../engines/srs';
import { mergeByUpdatedAt, mergeProfile } from '../sync';

describe('Cloud sync merge helpers', () => {
  it('merges cards with last-write-wins by updatedAt', () => {
    const local = [
      { ...createNewCard('w_1', 100), reps: 1, updatedAt: 100 },
      { ...createNewCard('w_2', 300), reps: 2, updatedAt: 300 },
    ];
    const remote = [
      { ...createNewCard('w_1', 200), reps: 4, updatedAt: 200 },
      { ...createNewCard('w_3', 150), reps: 1, updatedAt: 150 },
    ];

    const merged = mergeByUpdatedAt(local, remote, (c) => c.wordId);
    const byId = Object.fromEntries(merged.map((c) => [c.wordId, c]));

    expect(merged).toHaveLength(3);
    expect(byId.w_1.reps).toBe(4); // remote newer
    expect(byId.w_2.reps).toBe(2); // local only
    expect(byId.w_3.reps).toBe(1); // remote only
  });

  it('merges profiles keeping max XP, streak, and placementDone', () => {
    const local = { ...DEFAULT_PROFILE, xp: 120, streak: 3, placementDone: true, updatedAt: 100 };
    const remote = { ...DEFAULT_PROFILE, xp: 90, streak: 5, placementDone: false, lang: 'en' as const, updatedAt: 200 };

    const merged = mergeProfile(local, remote)!;
    expect(merged.lang).toBe('en'); // remote newer
    expect(merged.xp).toBe(120);
    expect(merged.streak).toBe(5);
    expect(merged.placementDone).toBe(true);
  });
});
