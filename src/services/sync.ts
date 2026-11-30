import { collection, doc, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '../db/schema';
import { getFirebaseDb } from './firebase';
import type { BackupPayload, DailyLog, FlaggedItem, SrsCard, UserProfile, Word } from '../types';

/**
 * Pure merge helpers (last-write-wins by updatedAt) for unit testing and sync.
 */
export function mergeByUpdatedAt<T extends { updatedAt: number }>(
  local: T[],
  remote: T[],
  getKey: (item: T) => string,
): T[] {
  const map = new Map<string, T>();
  for (const item of local) {
    map.set(getKey(item), item);
  }
  for (const item of remote) {
    const k = getKey(item);
    const existing = map.get(k);
    if (!existing || item.updatedAt > existing.updatedAt) {
      map.set(k, item);
    }
  }
  return Array.from(map.values());
}

export function mergeProfile(local: UserProfile | null, remote: UserProfile | null): UserProfile | null {
  if (!local) return remote;
  if (!remote) return local;
  const winner = remote.updatedAt > local.updatedAt ? remote : local;
  return {
    ...winner,
    xp: Math.max(local.xp, remote.xp),
    streak: Math.max(local.streak, remote.streak),
    placementDone: local.placementDone || remote.placementDone,
  };
}

let syncTimer: number | null = null;

export function scheduleBackgroundSync(uid: string | null, onStatus?: (status: 'syncing' | 'synced' | 'error') => void): void {
  if (!uid || !navigator.onLine) return;
  if (syncTimer) window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => {
    void pushPendingChanges(uid, onStatus);
  }, 5000);
}

export async function pushPendingChanges(
  uid: string,
  onStatus?: (status: 'syncing' | 'synced' | 'error') => void,
): Promise<void> {
  const fdb = getFirebaseDb();
  if (!fdb || !navigator.onLine) return;

  const pending = await db.pendingSync.toArray();
  if (pending.length === 0) return;

  onStatus?.('syncing');
  try {
    // Firestore batch limit is 500 writes
    const chunks: typeof pending[] = [];
    for (let i = 0; i < pending.length; i += 400) {
      chunks.push(pending.slice(i, i + 400));
    }

    for (const chunk of chunks) {
      const batch = writeBatch(fdb);
      for (const item of chunk) {
        let data: unknown = null;
        if (item.collection === 'cards') data = await db.cards.get(item.docId);
        else if (item.collection === 'profile') data = await db.profile.get('default');
        else if (item.collection === 'dailyLogs') data = await db.dailyLogs.get(item.docId);
        else if (item.collection === 'customWords') data = await db.customWords.get(item.docId);
        else if (item.collection === 'flags') data = await db.flags.get(item.docId);

        const ref = doc(fdb, 'users', uid, item.collection, item.docId);
        if (data) {
          batch.set(ref, data, { merge: true });
        } else {
          batch.delete(ref);
        }
      }
      await batch.commit();
      await db.pendingSync.bulkDelete(chunk.map((c) => c.key));
    }
    onStatus?.('synced');
  } catch {
    onStatus?.('error');
  }
}

export async function fullCloudSync(
  uid: string,
  onStatus?: (status: 'syncing' | 'synced' | 'error') => void,
): Promise<boolean> {
  const fdb = getFirebaseDb();
  if (!fdb || !navigator.onLine) return false;

  onStatus?.('syncing');
  try {
    // 1. Push any local pending edits first
    await pushPendingChanges(uid);

    // 2. Pull remote collections
    const [rCardsSnap, rLogsSnap, rCustomSnap, rFlagsSnap, rProfSnap] = await Promise.all([
      getDocs(collection(fdb, 'users', uid, 'cards')),
      getDocs(collection(fdb, 'users', uid, 'dailyLogs')),
      getDocs(collection(fdb, 'users', uid, 'customWords')),
      getDocs(collection(fdb, 'users', uid, 'flags')),
      getDocs(collection(fdb, 'users', uid, 'profile')),
    ]);

    const remoteCards = rCardsSnap.docs.map((d) => d.data() as SrsCard);
    const remoteLogs = rLogsSnap.docs.map((d) => d.data() as DailyLog);
    const remoteCustom = rCustomSnap.docs.map((d) => d.data() as Word);
    const remoteFlags = rFlagsSnap.docs.map((d) => d.data() as FlaggedItem);
    const remoteProfile = (rProfSnap.docs[0]?.data() as UserProfile | undefined) ?? null;

    const [localCards, localLogs, localCustom, localFlags, localProfile] = await Promise.all([
      db.cards.toArray(),
      db.dailyLogs.toArray(),
      db.customWords.toArray(),
      db.flags.toArray(),
      db.profile.get('default'),
    ]);

    const mergedCards = mergeByUpdatedAt(localCards, remoteCards, (c) => c.wordId);
    const mergedLogs = mergeByUpdatedAt(localLogs, remoteLogs, (l) => l.date);
    const mergedProfile = mergeProfile(localProfile ?? null, remoteProfile);

    const customMap = new Map<string, Word>();
    for (const w of [...localCustom, ...remoteCustom]) customMap.set(w.id, w);
    const flagMap = new Map<string, FlaggedItem>();
    for (const f of [...localFlags, ...remoteFlags]) flagMap.set(f.id, f);

    await db.transaction('rw', [db.cards, db.dailyLogs, db.customWords, db.flags, db.profile], async () => {
      if (mergedCards.length) await db.cards.bulkPut(mergedCards);
      if (mergedLogs.length) await db.dailyLogs.bulkPut(mergedLogs);
      if (customMap.size) await db.customWords.bulkPut(Array.from(customMap.values()));
      if (flagMap.size) await db.flags.bulkPut(Array.from(flagMap.values()));
      if (mergedProfile) await db.profile.put(mergedProfile);
    });

    // 3. Push any local-only records that were not yet in Firestore
    const remoteCardIds = new Set(remoteCards.map((c) => c.wordId));
    const batch = writeBatch(fdb);
    let writes = 0;
    for (const c of mergedCards) {
      if (!remoteCardIds.has(c.wordId) && writes < 400) {
        batch.set(doc(fdb, 'users', uid, 'cards', c.wordId), c, { merge: true });
        writes++;
      }
    }
    if (mergedProfile && writes < 400) {
      batch.set(doc(fdb, 'users', uid, 'profile', 'default'), mergedProfile, { merge: true });
      writes++;
    }
    if (writes > 0) await batch.commit();

    onStatus?.('synced');
    return true;
  } catch {
    onStatus?.('error');
    return false;
  }
}

export async function createBackupPayload(): Promise<BackupPayload> {
  const [profile, cards, customWords, dailyLogs, flags] = await Promise.all([
    db.profile.get('default'),
    db.cards.toArray(),
    db.customWords.toArray(),
    db.dailyLogs.toArray(),
    db.flags.toArray(),
  ]);
  return {
    version: 1,
    exportedAt: Date.now(),
    profile: profile ?? null,
    cards,
    customWords,
    dailyLogs,
    flags,
  };
}

export async function restoreBackupPayload(payload: BackupPayload): Promise<void> {
  if (!payload || payload.version !== 1 || !Array.isArray(payload.cards)) {
    throw new Error('Invalid backup file format');
  }
  await db.transaction('rw', [db.cards, db.customWords, db.dailyLogs, db.flags, db.profile], async () => {
    if (payload.profile) await db.profile.put(payload.profile);
    if (payload.cards.length) await db.cards.bulkPut(payload.cards);
    if (payload.customWords?.length) await db.customWords.bulkPut(payload.customWords);
    if (payload.dailyLogs?.length) await db.dailyLogs.bulkPut(payload.dailyLogs);
    if (payload.flags?.length) await db.flags.bulkPut(payload.flags);
  });
}
