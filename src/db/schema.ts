import Dexie, { type EntityTable } from 'dexie';
import type { DailyLog, FlaggedItem, PracticeMistake, QuestionAttempt, SrsCard, UserProfile, Word } from '../types';

export interface PendingSyncItem {
  key: string; // e.g. "card:w_0001" | "profile:default" | "log:2026-11-29" | "custom:c_123" | "flag:f_123"
  collection: 'cards' | 'profile' | 'dailyLogs' | 'customWords' | 'flags';
  docId: string;
  updatedAt: number;
}

class AmirPrepDB extends Dexie {
  cards!: EntityTable<SrsCard, 'wordId'>;
  customWords!: EntityTable<Word, 'id'>;
  dailyLogs!: EntityTable<DailyLog, 'date'>;
  flags!: EntityTable<FlaggedItem, 'id'>;
  profile!: EntityTable<UserProfile, 'id'>;
  pendingSync!: EntityTable<PendingSyncItem, 'key'>;
  attempts!: EntityTable<QuestionAttempt, 'id'>;
  mistakes!: EntityTable<PracticeMistake, 'qid'>;

  constructor() {
    super('amirprep_db');
    this.version(1).stores({
      cards: 'wordId, due, inMyWords, updatedAt',
      customWords: 'id, en, level',
      dailyLogs: 'date, updatedAt',
      flags: 'id, itemId, createdAt',
      profile: 'id',
      pendingSync: 'key, collection, updatedAt',
    });
    this.version(2).stores({
      cards: 'wordId, due, inMyWords, updatedAt',
      customWords: 'id, en, level',
      dailyLogs: 'date, updatedAt',
      flags: 'id, itemId, createdAt',
      profile: 'id',
      pendingSync: 'key, collection, updatedAt',
      attempts: 'id, qid, type, at',
      mistakes: 'qid, type, lastWrongAt',
    });
  }
}

export const db = new AmirPrepDB();

export const DEFAULT_PROFILE: UserProfile = {
  id: 'default',
  lang: 'he',
  theme: 'light',
  dailyNewGoal: 15,
  dailyReviewGoal: 30,
  ttsRate: 0.95,
  xp: 0,
  streak: 0,
  lastStudyDate: null,
  placementDone: false,
  placementLevel: null,
  updatedAt: Date.now(),
};

export function todayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function queueSync(
  collection: PendingSyncItem['collection'],
  docId: string,
  updatedAt = Date.now(),
): Promise<void> {
  await db.pendingSync.put({
    key: `${collection}:${docId}`,
    collection,
    docId,
    updatedAt,
  });
}
