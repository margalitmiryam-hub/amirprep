import { create } from 'zustand';
import type { User } from 'firebase/auth';
import { db, DEFAULT_PROFILE, queueSync, todayKey } from '../db/schema';
import { BUILTIN_WORDS } from '../data/wordBank';
import {
  computeStreak,
  createMasteredCard,
  createNewCard,
  reviewCard,
  xpForGrade,
} from '../engines/srs';
import {
  isFirebaseConfigured,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
} from '../services/firebase';
import {
  createBackupPayload,
  fullCloudSync,
  restoreBackupPayload,
  scheduleBackgroundSync,
} from '../services/sync';
import type {
  BackupPayload,
  DailyLog,
  FlaggedItem,
  SrsCard,
  SrsGrade,
  UserProfile,
  Word,
} from '../types';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

interface AppState {
  ready: boolean;
  profile: UserProfile;
  cards: Record<string, SrsCard>;
  customWords: Word[];
  allWords: Word[];
  todayLog: DailyLog;
  flags: FlaggedItem[];
  user: User | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  firebaseReady: boolean;

  init: () => Promise<void>;
  refreshFromDb: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  recordReview: (wordId: string, grade: SrsGrade) => Promise<{ xpEarned: number; updated: SrsCard }>;
  toggleMyWord: (wordId: string) => Promise<void>;
  addCustomWord: (en: string, he: string, example?: string) => Promise<Word>;
  flagItem: (itemId: string, note: string) => Promise<void>;
  completePlacement: (knownWordIds: string[], estimatedLevel: number) => Promise<void>;
  recordUnitTestResult: (params: {
    unitId: string;
    milestoneId?: string;
    nextUnitId?: string;
    kind: 'pretest' | 'midtest' | 'game' | 'sc_practice' | 'rs_practice' | 'rc_practice' | 'unlock_exam' | 'test_out';
    scorePct: number;
    knownWordIds?: string[];
  }) => Promise<void>;
  awardMilestoneCrown: (milestoneId: string) => Promise<void>;
  recordLessonCompletion: (milestoneId: string, scorePct: number, perfectNoReturns: boolean) => Promise<void>;
  markStrategyCompleted: (strategyId: string) => Promise<void>;
  resetUnitProgress: (unitId: string, milestoneIds: string[]) => Promise<void>;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  triggerSync: () => Promise<void>;
  exportBackup: () => Promise<BackupPayload>;
  importBackup: (payload: BackupPayload) => Promise<void>;
  resetAll: () => Promise<void>;
}

const emptyLog = (): DailyLog => ({
  date: todayKey(),
  reviews: 0,
  newLearned: 0,
  xp: 0,
  updatedAt: Date.now(),
});

let authUnsub: (() => void) | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  profile: DEFAULT_PROFILE,
  cards: {},
  customWords: [],
  allWords: BUILTIN_WORDS,
  todayLog: emptyLog(),
  flags: [],
  user: null,
  syncStatus: 'local',
  lastSyncedAt: null,
  firebaseReady: false,

  init: async () => {
    await get().refreshFromDb();
    const fbReady = isFirebaseConfigured();
    set({ ready: true, firebaseReady: fbReady });

    if (authUnsub) authUnsub();
    authUnsub = subscribeAuth(async (user) => {
      set({ user, syncStatus: user ? 'syncing' : 'local' });
      if (user) {
        const ok = await fullCloudSync(user.uid, (st) => set({ syncStatus: st }));
        if (ok) {
          await get().refreshFromDb();
          set({ lastSyncedAt: Date.now(), syncStatus: 'synced' });
        }
      }
    });

    if (typeof window !== 'undefined') {
      const flushOnHide = () => {
        const u = get().user;
        if (u && document.visibilityState === 'hidden') {
          scheduleBackgroundSync(u.uid);
        }
      };
      document.addEventListener('visibilitychange', flushOnHide);
    }
  },

  refreshFromDb: async () => {
    const today = todayKey();
    const [storedProfile, cardArr, customWords, log, flags] = await Promise.all([
      db.profile.get('default'),
      db.cards.toArray(),
      db.customWords.toArray(),
      db.dailyLogs.get(today),
      db.flags.orderBy('createdAt').reverse().toArray(),
    ]);

    let profile = storedProfile;
    if (!profile) {
      profile = { ...DEFAULT_PROFILE, updatedAt: Date.now() };
      await db.profile.put(profile);
    }

    const cards: Record<string, SrsCard> = {};
    for (const c of cardArr) cards[c.wordId] = c;

    set({
      profile,
      cards,
      customWords,
      allWords: [...customWords, ...BUILTIN_WORDS],
      todayLog: log ?? emptyLog(),
      flags,
    });
  },

  updateProfile: async (patch) => {
    const now = Date.now();
    const next: UserProfile = { ...get().profile, ...patch, updatedAt: now };
    await db.profile.put(next);
    await queueSync('profile', 'default', now);
    set({ profile: next });
    scheduleBackgroundSync(get().user?.uid ?? null, (st) =>
      set({ syncStatus: st, ...(st === 'synced' ? { lastSyncedAt: Date.now() } : {}) }),
    );
  },

  recordReview: async (wordId, grade) => {
    const now = Date.now();
    const today = todayKey();
    const existing = get().cards[wordId];
    const isNew = !existing || existing.reps === 0;
    const base = existing ?? createNewCard(wordId, now);
    const updated = reviewCard(base, grade, now);
    const xpEarned = xpForGrade(grade, isNew);

    const prevLog = get().todayLog.date === today ? get().todayLog : emptyLog();
    const nextLog: DailyLog = {
      date: today,
      reviews: prevLog.reviews + 1,
      newLearned: prevLog.newLearned + (isNew && grade > 0 ? 1 : 0),
      xp: prevLog.xp + xpEarned,
      updatedAt: now,
    };

    const prevProfile = get().profile;
    const nextStreak = computeStreak(prevProfile.lastStudyDate, prevProfile.streak, today);
    const nextProfile: UserProfile = {
      ...prevProfile,
      xp: prevProfile.xp + xpEarned,
      streak: nextStreak,
      lastStudyDate: today,
      updatedAt: now,
    };

    await db.transaction('rw', [db.cards, db.dailyLogs, db.profile, db.pendingSync], async () => {
      await db.cards.put(updated);
      await db.dailyLogs.put(nextLog);
      await db.profile.put(nextProfile);
      await queueSync('cards', wordId, now);
      await queueSync('dailyLogs', today, now);
      await queueSync('profile', 'default', now);
    });

    set((state) => ({
      cards: { ...state.cards, [wordId]: updated },
      todayLog: nextLog,
      profile: nextProfile,
    }));

    scheduleBackgroundSync(get().user?.uid ?? null, (st) =>
      set({ syncStatus: st, ...(st === 'synced' ? { lastSyncedAt: Date.now() } : {}) }),
    );

    return { xpEarned, updated };
  },

  toggleMyWord: async (wordId) => {
    const now = Date.now();
    const existing = get().cards[wordId] ?? createNewCard(wordId, now);
    const updated: SrsCard = {
      ...existing,
      inMyWords: !existing.inMyWords,
      updatedAt: now,
    };
    await db.cards.put(updated);
    await queueSync('cards', wordId, now);
    set((state) => ({ cards: { ...state.cards, [wordId]: updated } }));
    scheduleBackgroundSync(get().user?.uid ?? null);
  },

  addCustomWord: async (en, he, example) => {
    const now = Date.now();
    const word: Word = {
      id: `cw_${now}`,
      en: en.trim(),
      he: he.trim(),
      pos: 'n',
      level: 1,
      example: example?.trim() || `I am learning the word "${en.trim()}".`,
      tags: ['custom'],
      isCustom: true,
    };
    const card: SrsCard = { ...createNewCard(word.id, now), inMyWords: true };
    await db.transaction('rw', [db.customWords, db.cards, db.pendingSync], async () => {
      await db.customWords.put(word);
      await db.cards.put(card);
      await queueSync('customWords', word.id, now);
      await queueSync('cards', word.id, now);
    });
    set((state) => ({
      customWords: [word, ...state.customWords],
      allWords: [word, ...state.allWords],
      cards: { ...state.cards, [word.id]: card },
    }));
    scheduleBackgroundSync(get().user?.uid ?? null);
    return word;
  },

  flagItem: async (itemId, note) => {
    const now = Date.now();
    const flag: FlaggedItem = {
      id: `flg_${now}`,
      itemId,
      itemType: 'word',
      note: note.trim(),
      createdAt: now,
    };
    await db.flags.put(flag);
    await queueSync('flags', flag.id, now);
    set((state) => ({ flags: [flag, ...state.flags] }));
    scheduleBackgroundSync(get().user?.uid ?? null);
  },

  completePlacement: async (knownWordIds, estimatedLevel) => {
    const now = Date.now();
    const newCards: SrsCard[] = knownWordIds.map((id) => createMasteredCard(id, now));
    const nextProfile: UserProfile = {
      ...get().profile,
      placementDone: true,
      placementLevel: estimatedLevel,
      updatedAt: now,
    };
    await db.transaction('rw', [db.cards, db.profile, db.pendingSync], async () => {
      if (newCards.length) await db.cards.bulkPut(newCards);
      await db.profile.put(nextProfile);
      for (const c of newCards) await queueSync('cards', c.wordId, now);
      await queueSync('profile', 'default', now);
    });
    const updatedMap = { ...get().cards };
    for (const c of newCards) updatedMap[c.wordId] = c;
    set({ cards: updatedMap, profile: nextProfile });
    scheduleBackgroundSync(get().user?.uid ?? null);
  },

  recordUnitTestResult: async ({ unitId, milestoneId, nextUnitId, kind, scorePct, knownWordIds = [] }) => {
    const now = Date.now();
    const prevProfile = get().profile;
    const prevMap = { ...(prevProfile.unitProgress ?? {}) };
    const existing = prevMap[unitId] ?? {
      unitId,
      preTestScore: null,
      midTestScore: null,
      unlockExamScore: null,
      unlocked: true,
      goldCrown: false,
      updatedAt: now,
    };

    const nextUnitProg = { ...existing, updatedAt: now };
    // Retaking a quiz resets its previous score and rescored with the new attempt
    if (kind === 'pretest') {
      nextUnitProg.preTestScore = scorePct;
    } else if (kind === 'midtest') {
      nextUnitProg.midTestScore = scorePct;
    } else if (kind === 'game') {
      nextUnitProg.gameScore = scorePct;
    } else if (kind === 'sc_practice') {
      nextUnitProg.scPracticeScore = scorePct;
    } else if (kind === 'rs_practice') {
      nextUnitProg.rsPracticeScore = scorePct;
    } else if (kind === 'rc_practice') {
      nextUnitProg.rcPracticeScore = scorePct;
    } else if (kind === 'unlock_exam') {
      nextUnitProg.unlockExamScore = scorePct;
      nextUnitProg.goldCrown = scorePct >= 100;
    } else if (kind === 'test_out' && scorePct >= 90) {
      nextUnitProg.unlocked = true;
      nextUnitProg.preTestScore = scorePct;
    }

    prevMap[unitId] = nextUnitProg;

    if (nextUnitId && scorePct >= 90 && (kind === 'unlock_exam' || kind === 'pretest')) {
      const nextExisting = prevMap[nextUnitId] ?? {
        unitId: nextUnitId,
        preTestScore: null,
        midTestScore: null,
        unlockExamScore: null,
        unlocked: true,
        goldCrown: false,
        updatedAt: now,
      };
      prevMap[nextUnitId] = { ...nextExisting, unlocked: true, updatedAt: now };
    }

    const crowned = new Set(prevProfile.crownedMilestones ?? []);
    if (milestoneId) {
      if (scorePct >= 100) crowned.add(milestoneId);
      else crowned.delete(milestoneId);
    }

    const masteredCards = knownWordIds.map((id) => createMasteredCard(id, now));
    const nextProfile: UserProfile = {
      ...prevProfile,
      unitProgress: prevMap,
      crownedMilestones: Array.from(crowned),
      updatedAt: now,
    };

    await db.transaction('rw', [db.cards, db.profile, db.pendingSync], async () => {
      if (masteredCards.length) await db.cards.bulkPut(masteredCards);
      await db.profile.put(nextProfile);
      for (const c of masteredCards) await queueSync('cards', c.wordId, now);
      await queueSync('profile', 'default', now);
    });

    const updatedCards = { ...get().cards };
    for (const c of masteredCards) updatedCards[c.wordId] = c;
    set({ cards: updatedCards, profile: nextProfile });
    scheduleBackgroundSync(get().user?.uid ?? null);
  },

  awardMilestoneCrown: async (milestoneId) => {
    const prev = get().profile;
    const existing = prev.crownedMilestones ?? [];
    if (existing.includes(milestoneId)) return;
    await get().updateProfile({ crownedMilestones: [...existing, milestoneId] });
  },

  recordLessonCompletion: async (milestoneId, scorePct, perfectNoReturns) => {
    const prev = get().profile;
    const lp = { ...(prev.lessonProgress ?? {}) };
    // Replaying an already completed lesson does NOT overwrite its score or crown
    if (lp[milestoneId]?.completed) return;

    const crowned = new Set(prev.crownedMilestones ?? []);
    if (perfectNoReturns) crowned.add(milestoneId);

    lp[milestoneId] = {
      completed: true,
      score: scorePct,
      crowned: perfectNoReturns,
      updatedAt: Date.now(),
    };
    await get().updateProfile({
      lessonProgress: lp,
      crownedMilestones: Array.from(crowned),
    });
  },

  markStrategyCompleted: async (strategyId) => {
    const prev = get().profile;
    const existing = prev.completedStrategies ?? [];
    if (existing.includes(strategyId)) return;
    await get().updateProfile({ completedStrategies: [...existing, strategyId] });
  },

  resetUnitProgress: async (unitId, milestoneIds) => {
    const prev = get().profile;
    const up = { ...(prev.unitProgress ?? {}) };
    delete up[unitId];
    const lp = { ...(prev.lessonProgress ?? {}) };
    for (const id of milestoneIds) delete lp[id];
    const crowned = (prev.crownedMilestones ?? []).filter((id) => !milestoneIds.includes(id));
    await get().updateProfile({
      unitProgress: up,
      lessonProgress: lp,
      crownedMilestones: crowned,
    });
  },

  signIn: async () => {
    await signInWithGoogle();
  },

  signOut: async () => {
    await signOutUser();
    set({ user: null, syncStatus: 'local' });
  },

  triggerSync: async () => {
    const u = get().user;
    if (!u) return;
    const ok = await fullCloudSync(u.uid, (st) => set({ syncStatus: st }));
    if (ok) {
      await get().refreshFromDb();
      set({ lastSyncedAt: Date.now(), syncStatus: 'synced' });
    }
  },

  exportBackup: async () => createBackupPayload(),

  importBackup: async (payload) => {
    await restoreBackupPayload(payload);
    await get().refreshFromDb();
  },

  resetAll: async () => {
    await db.transaction('rw', [db.cards, db.customWords, db.dailyLogs, db.flags, db.profile, db.pendingSync], async () => {
      await db.cards.clear();
      await db.customWords.clear();
      await db.dailyLogs.clear();
      await db.flags.clear();
      await db.pendingSync.clear();
      await db.profile.put({ ...DEFAULT_PROFILE, updatedAt: Date.now() });
    });
    await get().refreshFromDb();
  },
}));
