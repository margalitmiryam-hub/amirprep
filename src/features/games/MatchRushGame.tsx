import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Crown, Timer, Zap } from 'lucide-react';
import { db, queueSync, todayKey } from '../../db/schema';
import { computeStreak } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';
import type { Word } from '../../types';

interface MatchRushGameProps {
  words?: Word[];
  onComplete?: (scorePct: number) => void;
  onExit: () => void;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function MatchRushGame({ words, onComplete, onExit }: MatchRushGameProps) {
  const { profile, cards, allWords, refreshFromDb } = useAppStore();
  const lang = profile.lang;

  const rounds = useMemo(() => {
    const learning = allWords.filter((w) => {
      const c = cards[w.id];
      return c && c.reps > 0 && !c.known;
    });
    const pool = words && words.length >= 10 ? words : learning.length >= 15 ? learning : allWords;
    const picked = shuffle(pool).slice(0, 15);
    return [picked.slice(0, 5), picked.slice(5, 10), picked.slice(10, 15)].filter((r) => r.length >= 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [roundIdx, setRoundIdx] = useState(0);
  const currentRound = rounds[roundIdx] ?? [];
  const [enList, setEnList] = useState<Word[]>(() => shuffle(currentRound));
  const [heList, setHeList] = useState<Word[]>(() => shuffle(currentRound));
  const [selectedEn, setSelectedEn] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [wrongPair, setWrongPair] = useState<{ en: string; he: string } | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [finished, setFinished] = useState(false);
  const [xpEarned, setXpEarned] = useState(0);

  useEffect(() => {
    if (finished) return;
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [finished]);

  const finishGame = async (finalMistakes: number) => {
    const totalPairs = rounds.reduce((s, r) => s + r.length, 0);
    const pct = Math.max(0, Math.round(((totalPairs - finalMistakes) / Math.max(1, totalPairs)) * 100));
    const earned = Math.max(15, totalPairs * 4 - finalMistakes * 2 + (elapsed < 60 ? 15 : 0));
    setXpEarned(earned);

    const now = Date.now();
    const today = todayKey();
    await db.transaction('rw', [db.dailyLogs, db.profile, db.pendingSync], async () => {
      const prevLog = (await db.dailyLogs.get(today)) ?? { date: today, reviews: 0, newLearned: 0, xp: 0, updatedAt: now };
      await db.dailyLogs.put({ ...prevLog, reviews: prevLog.reviews + totalPairs, xp: prevLog.xp + earned, updatedAt: now });
      const prof = await db.profile.get('default');
      if (prof) {
        await db.profile.put({
          ...prof,
          xp: prof.xp + earned,
          streak: computeStreak(prof.lastStudyDate, prof.streak, today),
          lastStudyDate: today,
          updatedAt: now,
        });
        await queueSync('profile', 'default', now);
        await queueSync('dailyLogs', today, now);
      }
    });
    await refreshFromDb();
    onComplete?.(pct);
    setFinished(true);
  };

  const handlePickHe = (wordId: string) => {
    if (!selectedEn || matchedIds.has(wordId)) return;
    if (selectedEn === wordId) {
      const nextMatched = new Set(matchedIds);
      nextMatched.add(wordId);
      setMatchedIds(nextMatched);
      setSelectedEn(null);
      if (nextMatched.size >= currentRound.length) {
        if (roundIdx + 1 < rounds.length) {
          const nextR = rounds[roundIdx + 1];
          setTimeout(() => {
            setRoundIdx(roundIdx + 1);
            setEnList(shuffle(nextR));
            setHeList(shuffle(nextR));
            setMatchedIds(new Set());
            setSelectedEn(null);
          }, 320);
        } else {
          void finishGame(mistakes);
        }
      }
    } else {
      const nextMistakes = mistakes + 1;
      setMistakes(nextMistakes);
      setWrongPair({ en: selectedEn, he: wordId });
      setTimeout(() => {
        setWrongPair(null);
        setSelectedEn(null);
      }, 420);
    }
  };

  if (finished) {
    const perfect = mistakes === 0;
    return (
      <div className="card" style={{ textAlign: 'center', padding: '28px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {perfect ? (
          <Crown size={50} color="var(--amber)" style={{ margin: '0 auto' }} />
        ) : (
          <CheckCircle2 size={48} color="var(--green)" style={{ margin: '0 auto' }} />
        )}
        <h2 style={{ margin: 0 }}>{t(lang, 'gameMatchTitle')}</h2>
        <p className="muted" style={{ margin: 0 }}>
          <span className="en-text">{elapsed}s</span> · {mistakes} {t(lang, 'gameMistakes')} · +{xpEarned} {t(lang, 'xp')}
        </p>
        <button type="button" className="btn btn-primary" onClick={onExit}>
          {t(lang, 'backToHome')}
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontWeight: 700, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Zap size={17} /> {t(lang, 'gameMatchTitle')}
        </span>
        <span className="badge-level en-text">
          <Timer size={13} style={{ verticalAlign: 'middle' }} /> {elapsed}s · {roundIdx + 1}/{rounds.length}
        </span>
      </div>

      <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>{t(lang, 'gameMatchHint')}</p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {enList.map((w) => {
            const matched = matchedIds.has(w.id);
            const selected = selectedEn === w.id;
            const wrong = wrongPair?.en === w.id;
            return (
              <button
                key={w.id}
                type="button"
                disabled={matched}
                className="quiz-option en-text"
                style={{
                  padding: '12px 10px',
                  fontSize: '0.92rem',
                  textAlign: 'center',
                  opacity: matched ? 0.35 : 1,
                  borderColor: wrong ? 'var(--red)' : selected ? 'var(--primary)' : undefined,
                  background: wrong ? 'var(--red-soft)' : selected ? 'var(--primary-soft)' : undefined,
                }}
                onClick={() => setSelectedEn(w.id)}
              >
                {w.en}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {heList.map((w) => {
            const matched = matchedIds.has(w.id);
            const wrong = wrongPair?.he === w.id;
            return (
              <button
                key={w.id}
                type="button"
                disabled={matched}
                className="quiz-option"
                style={{
                  padding: '12px 10px',
                  fontSize: '0.88rem',
                  textAlign: 'center',
                  opacity: matched ? 0.35 : 1,
                  borderColor: wrong ? 'var(--red)' : undefined,
                  background: wrong ? 'var(--red-soft)' : undefined,
                }}
                onClick={() => handlePickHe(w.id)}
              >
                {w.he.split('·')[0].split('/')[0].trim()}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
