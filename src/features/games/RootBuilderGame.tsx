import { useMemo, useState } from 'react';
import { CheckCircle2, Crown, Dna } from 'lucide-react';
import { db, queueSync, todayKey } from '../../db/schema';
import { computeStreak } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';
import type { Word } from '../../types';

interface RootItem {
  word: Word;
  options: string[];
  correctIndex: number;
}

interface RootBuilderGameProps {
  onComplete?: (scorePct: number) => void;
  onExit: () => void;
}

export function RootBuilderGame({ onComplete, onExit }: RootBuilderGameProps) {
  const { profile, allWords, refreshFromDb } = useAppStore();
  const lang = profile.lang;

  const items = useMemo<RootItem[]>(() => {
    const withRoots = allWords.filter((w) => w.root && w.root.length >= 4 && !w.isCustom);
    const shuffled = [...withRoots];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const chosen = shuffled.slice(0, 10);
    return chosen.map((word, idx) => {
      const distractors: string[] = [];
      let cursor = (idx * 17 + 9) % withRoots.length;
      let guard = 0;
      while (distractors.length < 3 && guard < withRoots.length) {
        const cand = withRoots[cursor];
        if (cand && cand.id !== word.id && !distractors.includes(cand.en)) {
          distractors.push(cand.en);
        }
        cursor = (cursor + 13) % withRoots.length;
        guard++;
      }
      const opts = [...distractors, word.en];
      const shift = (idx * 3 + word.en.length) % opts.length;
      const ordered = opts.map((_, i) => opts[(i + shift) % opts.length]);
      return { word, options: ordered, correctIndex: ordered.indexOf(word.en) };
    });
  }, [allWords]);

  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  const [finished, setFinished] = useState(false);
  const [xpEarned, setXpEarned] = useState(0);

  const current = items[idx];

  const handleChoose = async (optIdx: number) => {
    if (!current || picked !== null) return;
    setPicked(optIdx);
    const ok = optIdx === current.correctIndex;
    const nextCorrect = ok ? correct + 1 : correct;
    setCorrect(nextCorrect);

    setTimeout(async () => {
      if (idx + 1 >= items.length) {
        const pct = Math.round((nextCorrect / items.length) * 100);
        const earned = Math.max(12, nextCorrect * 7);
        setXpEarned(earned);
        const now = Date.now();
        const today = todayKey();
        await db.transaction('rw', [db.dailyLogs, db.profile, db.pendingSync], async () => {
          const prevLog = (await db.dailyLogs.get(today)) ?? { date: today, reviews: 0, newLearned: 0, xp: 0, updatedAt: now };
          await db.dailyLogs.put({ ...prevLog, reviews: prevLog.reviews + items.length, xp: prevLog.xp + earned, updatedAt: now });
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
      } else {
        setPicked(null);
        setIdx((i) => i + 1);
      }
    }, 650);
  };

  if (finished || !current) {
    const pct = items.length > 0 ? Math.round((correct / items.length) * 100) : 0;
    return (
      <div className="card" style={{ textAlign: 'center', padding: '28px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {pct === 100 ? (
          <Crown size={50} color="var(--amber)" style={{ margin: '0 auto' }} />
        ) : (
          <CheckCircle2 size={48} color="var(--green)" style={{ margin: '0 auto' }} />
        )}
        <h2 style={{ margin: 0 }}>{t(lang, 'gameRootTitle')}</h2>
        <div className="en-text" style={{ fontSize: '1.9rem', fontWeight: 700, color: 'var(--primary)' }}>
          {correct} / {items.length} ({pct}%)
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
          <Dna size={17} /> {t(lang, 'gameRootTitle')}
        </span>
        <span className="muted en-text" style={{ fontSize: '0.84rem' }}>
          {idx + 1}/{items.length}
        </span>
      </div>

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${Math.round(((idx + 1) / items.length) * 100)}%` }} />
      </div>

      <div className="card" style={{ textAlign: 'center', padding: '22px 16px' }}>
        <div className="muted" style={{ fontSize: '0.82rem', marginBottom: 8 }}>{t(lang, 'gameRootPrompt')}</div>
        <div className="en-text" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--primary)' }}>
          {current.word.root}
        </div>
        <div style={{ marginTop: 8, fontSize: '1.05rem', fontWeight: 600 }}>{current.word.he}</div>
      </div>

      <div className="quiz-options">
        {current.options.map((opt, i) => {
          let cls = 'quiz-option en-text';
          if (picked !== null) {
            if (i === current.correctIndex) cls += ' correct';
            else if (i === picked) cls += ' wrong';
          }
          return (
            <button key={i} type="button" className={cls} onClick={() => void handleChoose(i)}>
              {opt}
            </button>
          );
        })}
      </div>
    </div>
  );
}
