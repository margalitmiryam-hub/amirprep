import { useMemo, useState } from 'react';
import { CheckCircle2, Crown, GitBranch, Volume2 } from 'lucide-react';
import { db, queueSync, todayKey } from '../../db/schema';
import { computeStreak } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { Word } from '../../types';

type LogicCat = 'contrast' | 'cause' | 'addition' | 'condition';

function classifyConnector(w: Word): LogicCat | null {
  if (w.tags.includes('contrast') || w.tags.includes('concession')) return 'contrast';
  if (w.tags.includes('cause') || w.tags.includes('effect')) return 'cause';
  if (w.tags.includes('addition') || w.tags.includes('emphasis') || w.tags.includes('example')) return 'addition';
  if (w.tags.includes('condition') || w.tags.includes('time') || w.tags.includes('sequence')) return 'condition';
  return null;
}

interface ConnectorLogicGameProps {
  onComplete?: (scorePct: number) => void;
  onExit: () => void;
}

export function ConnectorLogicGame({ onComplete, onExit }: ConnectorLogicGameProps) {
  const { profile, allWords, refreshFromDb } = useAppStore();
  const lang = profile.lang;

  const items = useMemo(() => {
    const list: { word: Word; cat: LogicCat }[] = [];
    for (const w of allWords) {
      if (!w.tags.includes('connector')) continue;
      const cat = classifyConnector(w);
      if (cat) list.push({ word: w, cat });
    }
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list.slice(0, 12);
  }, [allWords]);

  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<LogicCat | null>(null);
  const [correct, setCorrect] = useState(0);
  const [finished, setFinished] = useState(false);
  const [xpEarned, setXpEarned] = useState(0);

  const current = items[idx];

  const categories: { id: LogicCat; label: string }[] = [
    { id: 'contrast', label: t(lang, 'catContrast') },
    { id: 'cause', label: t(lang, 'catCause') },
    { id: 'addition', label: t(lang, 'catAddition') },
    { id: 'condition', label: t(lang, 'catCondition') },
  ];

  const handlePick = async (cat: LogicCat) => {
    if (!current || picked) return;
    setPicked(cat);
    const ok = cat === current.cat;
    const nextCorrect = ok ? correct + 1 : correct;
    setCorrect(nextCorrect);

    setTimeout(async () => {
      if (idx + 1 >= items.length) {
        const pct = Math.round((nextCorrect / items.length) * 100);
        const earned = Math.max(12, nextCorrect * 6);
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
        <h2 style={{ margin: 0 }}>{t(lang, 'gameConnectorTitle')}</h2>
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
          <GitBranch size={17} /> {t(lang, 'gameConnectorTitle')}
        </span>
        <span className="muted en-text" style={{ fontSize: '0.84rem' }}>
          {idx + 1}/{items.length}
        </span>
      </div>

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${Math.round(((idx + 1) / items.length) * 100)}%` }} />
      </div>

      <div className="card" style={{ textAlign: 'center', padding: '22px 16px' }}>
        <div className="muted" style={{ fontSize: '0.82rem', marginBottom: 6 }}>{t(lang, 'gameConnectorPrompt')}</div>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10 }}>
          <h2 className="word-en" style={{ fontSize: '1.85rem' }}>{current.word.en}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={t(lang, 'listen')}
            onClick={() => speakEnglish(current.word.en, profile.ttsRate)}
          >
            <Volume2 size={18} />
          </button>
        </div>
        {picked && (
          <div className="example-box" style={{ marginTop: 10 }}>
            <strong>{current.word.he}</strong>
            <span className="example-en">{current.word.example}</span>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {categories.map((c) => {
          let cls = 'quiz-option';
          if (picked) {
            if (c.id === current.cat) cls += ' correct';
            else if (c.id === picked) cls += ' wrong';
          }
          return (
            <button
              key={c.id}
              type="button"
              className={cls}
              style={{ textAlign: 'center', padding: '16px 10px' }}
              onClick={() => void handlePick(c.id)}
            >
              {c.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
