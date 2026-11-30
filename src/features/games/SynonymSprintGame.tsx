import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Crown, Flame, Timer } from 'lucide-react';
import { db, queueSync, todayKey } from '../../db/schema';
import { computeStreak } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';

interface PairItem {
  wordA: string;
  wordB: string;
  heA: string;
  isSame: boolean;
}

interface SynonymSprintGameProps {
  onComplete?: (scorePct: number) => void;
  onExit: () => void;
}

export function SynonymSprintGame({ onComplete, onExit }: SynonymSprintGameProps) {
  const { profile, allWords, refreshFromDb } = useAppStore();
  const lang = profile.lang;

  const pairs = useMemo<PairItem[]>(() => {
    const out: PairItem[] = [];
    for (const w of allWords) {
      if (w.synonyms && w.synonyms.length > 0) {
        out.push({ wordA: w.en, wordB: w.synonyms[0], heA: w.he, isSame: true });
      }
      if (w.antonyms && w.antonyms.length > 0) {
        out.push({ wordA: w.en, wordB: w.antonyms[0], heA: w.he, isSame: false });
      }
    }
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out.slice(0, 20);
  }, [allWords]);

  const [idx, setIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [correct, setCorrect] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [combo, setCombo] = useState(0);
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null);
  const [finished, setFinished] = useState(false);
  const [xpEarned, setXpEarned] = useState(0);
  const finishedRef = useRef(false);

  const finalize = async (c: number, total: number) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const pct = total > 0 ? Math.round((c / total) * 100) : 0;
    const earned = Math.max(10, c * 5);
    setXpEarned(earned);

    const now = Date.now();
    const today = todayKey();
    await db.transaction('rw', [db.dailyLogs, db.profile, db.pendingSync], async () => {
      const prevLog = (await db.dailyLogs.get(today)) ?? { date: today, reviews: 0, newLearned: 0, xp: 0, updatedAt: now };
      await db.dailyLogs.put({ ...prevLog, reviews: prevLog.reviews + total, xp: prevLog.xp + earned, updatedAt: now });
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

  useEffect(() => {
    if (finished) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(id);
          void finalize(correct, answered);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished, correct, answered]);

  const current = pairs[idx];

  const handleAnswer = (pickSame: boolean) => {
    if (!current || flash) return;
    const ok = pickSame === current.isSame;
    const nextCorrect = ok ? correct + 1 : correct;
    const nextAnswered = answered + 1;
    setCorrect(nextCorrect);
    setAnswered(nextAnswered);
    setCombo(ok ? combo + 1 : 0);
    setFlash(ok ? 'ok' : 'bad');

    setTimeout(() => {
      setFlash(null);
      if (idx + 1 >= pairs.length) {
        void finalize(nextCorrect, nextAnswered);
      } else {
        setIdx((i) => i + 1);
      }
    }, 340);
  };

  if (finished || !current) {
    const pct = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    return (
      <div className="card" style={{ textAlign: 'center', padding: '28px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {pct === 100 && answered >= 8 ? (
          <Crown size={50} color="var(--amber)" style={{ margin: '0 auto' }} />
        ) : (
          <CheckCircle2 size={48} color="var(--green)" style={{ margin: '0 auto' }} />
        )}
        <h2 style={{ margin: 0 }}>{t(lang, 'gameSynonymTitle')}</h2>
        <div className="en-text" style={{ fontSize: '1.9rem', fontWeight: 700, color: 'var(--primary)' }}>
          {correct} / {answered} ({pct}%)
        </div>
        <p className="muted" style={{ margin: 0 }}>+{xpEarned} {t(lang, 'xp')}</p>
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
          <Flame size={17} color="var(--amber)" /> {t(lang, 'gameSynonymTitle')}
        </span>
        <span
          className="badge-level en-text"
          style={secondsLeft <= 10 ? { background: 'var(--red-soft)', color: 'var(--red)' } : undefined}
        >
          <Timer size={13} style={{ verticalAlign: 'middle' }} /> {secondsLeft}s
          {combo >= 2 ? ` · x${combo}` : ''}
        </span>
      </div>

      <div
        className="card"
        style={{
          textAlign: 'center',
          padding: '28px 16px',
          borderColor: flash === 'ok' ? 'var(--green)' : flash === 'bad' ? 'var(--red)' : undefined,
          background: flash === 'ok' ? 'var(--green-soft)' : flash === 'bad' ? 'var(--red-soft)' : undefined,
        }}
      >
        <div className="muted" style={{ fontSize: '0.82rem', marginBottom: 10 }}>{t(lang, 'gameSynonymPrompt')}</div>
        <div className="en-text" style={{ fontSize: '1.75rem', fontWeight: 700 }}>{current.wordA}</div>
        <div className="muted" style={{ margin: '8px 0', fontSize: '1rem' }}>↕</div>
        <div className="en-text" style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--primary)' }}>{current.wordB}</div>
        <div className="muted" style={{ marginTop: 10, fontSize: '0.82rem' }}>({current.heA.split('·')[0].trim()})</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <button
          type="button"
          className="btn"
          style={{ padding: '16px', background: 'var(--green-soft)', color: 'var(--green)', fontSize: '1rem' }}
          onClick={() => handleAnswer(true)}
        >
          {t(lang, 'gameSameBtn')}
        </button>
        <button
          type="button"
          className="btn"
          style={{ padding: '16px', background: 'var(--red-soft)', color: 'var(--red)', fontSize: '1rem' }}
          onClick={() => handleAnswer(false)}
        >
          {t(lang, 'gameOppositeBtn')}
        </button>
      </div>
    </div>
  );
}
