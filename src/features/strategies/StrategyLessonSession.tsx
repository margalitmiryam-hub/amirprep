import { useState } from 'react';
import { CheckCircle2, Crown, Lightbulb, Sparkles, Volume2 } from 'lucide-react';
import { db, queueSync, todayKey } from '../../db/schema';
import { computeStreak } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { StrategyLesson } from '../../types';

interface StrategyLessonSessionProps {
  lesson: StrategyLesson;
  onComplete?: (scorePct: number) => void;
  onExit: () => void;
}

type Stage = 'read' | 'check' | 'done';

export function StrategyLessonSession({ lesson, onComplete, onExit }: StrategyLessonSessionProps) {
  const { profile, markStrategyCompleted, refreshFromDb } = useAppStore();
  const lang = profile.lang;

  const [stage, setStage] = useState<Stage>('read');
  const [checkIdx, setCheckIdx] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);

  const finishLesson = async (finalCorrect: number) => {
    const scorePct = Math.round((finalCorrect / lesson.checks.length) * 100);
    const now = Date.now();
    const today = todayKey();
    const xpEarned = 15 + finalCorrect * 5;

    const existingLog = await db.dailyLogs.get(today);
    const nextLog = {
      date: today,
      reviews: (existingLog?.reviews ?? 0) + lesson.checks.length,
      newLearned: existingLog?.newLearned ?? 0,
      xp: (existingLog?.xp ?? 0) + xpEarned,
      updatedAt: now,
    };
    const nextStreak = computeStreak(profile.lastStudyDate, profile.streak, today);
    const completedSet = new Set(profile.completedStrategies ?? []);
    completedSet.add(lesson.id);

    const nextProfile = {
      ...profile,
      xp: profile.xp + xpEarned,
      streak: nextStreak,
      lastStudyDate: today,
      completedStrategies: Array.from(completedSet),
      updatedAt: now,
    };

    await db.transaction('rw', [db.dailyLogs, db.profile, db.pendingSync], async () => {
      await db.dailyLogs.put(nextLog);
      await db.profile.put(nextProfile);
      await queueSync('dailyLogs', today, now);
      await queueSync('profile', 'default', now);
    });
    await refreshFromDb();
    await markStrategyCompleted(lesson.id);
    onComplete?.(scorePct);
    setStage('done');
  };

  const handleChoose = (optIdx: number) => {
    if (selected !== null) return;
    setSelected(optIdx);
    const current = lesson.checks[checkIdx];
    if (current && optIdx === current.answer) {
      setCorrectCount((c) => c + 1);
    }
  };

  const handleNextCheck = () => {
    const current = lesson.checks[checkIdx];
    const isRight = selected === current?.answer;
    const totalCorrect = correctCount;
    if (checkIdx + 1 >= lesson.checks.length) {
      // correctCount already incremented in handleChoose
      void finishLesson(totalCorrect + (isRight ? 0 : 0));
    } else {
      setCheckIdx((i) => i + 1);
      setSelected(null);
    }
  };

  if (stage === 'done') {
    const scorePct = Math.round((correctCount / lesson.checks.length) * 100);
    return (
      <section className="card" style={{ textAlign: 'center', padding: '26px 20px' }}>
        {scorePct === 100 ? (
          <Crown size={46} color="var(--amber)" style={{ marginBottom: 8 }} />
        ) : (
          <CheckCircle2 size={46} color="var(--green)" style={{ marginBottom: 8 }} />
        )}
        <h2 style={{ margin: '0 0 6px' }}>{t(lang, 'strategyCompleteTitle')}</h2>
        <div className="en-text" style={{ fontSize: '1.9rem', fontWeight: 800, color: 'var(--primary)', marginBottom: 6 }}>
          {scorePct}%
        </div>
        <p className="muted" style={{ margin: '0 0 16px' }}>
          {correctCount}/{lesson.checks.length} · +{15 + correctCount * 5} XP
        </p>
        <div
          style={{
            background: 'var(--amber-soft)',
            borderRadius: 12,
            padding: '10px 12px',
            marginBottom: 18,
            textAlign: 'start',
            fontSize: '0.88rem',
          }}
        >
          <strong>💡 {t(lang, 'strategyKeyTakeaway')}: </strong>
          {lesson.keyTakeaway[lang]}
        </div>
        <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={onExit}>
          {t(lang, 'backToHome')}
        </button>
      </section>
    );
  }

  if (stage === 'check') {
    const q = lesson.checks[checkIdx];
    const pct = Math.round(((checkIdx + (selected !== null ? 1 : 0)) / lesson.checks.length) * 100);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="badge-level">
            <Sparkles size={13} /> {t(lang, 'strategyCheckHeader')}
          </span>
          <span className="en-text muted" style={{ fontSize: '0.84rem', fontWeight: 700 }}>
            {checkIdx + 1} / {lesson.checks.length}
          </span>
        </div>

        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="en-text" dir="ltr" style={{ fontSize: '1rem', fontWeight: 600, lineHeight: 1.5 }}>
            {q.stem}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {q.options.map((opt, idx) => {
              let style: React.CSSProperties = {
                textAlign: 'left',
                direction: 'ltr',
                padding: '12px 14px',
                borderRadius: 12,
                border: '1.5px solid var(--border)',
                background: 'var(--bg-soft)',
                color: 'var(--text)',
                fontWeight: 500,
                cursor: selected === null ? 'pointer' : 'default',
              };
              if (selected !== null) {
                if (idx === q.answer) {
                  style = { ...style, background: 'var(--green-soft)', borderColor: 'var(--green)', color: 'var(--green)', fontWeight: 700 };
                } else if (idx === selected) {
                  style = { ...style, background: 'var(--red-soft)', borderColor: 'var(--red)', color: 'var(--red)' };
                }
              }
              return (
                <button key={idx} type="button" className="en-text" style={style} onClick={() => handleChoose(idx)}>
                  {String.fromCharCode(65 + idx)}. {opt}
                </button>
              );
            })}
          </div>

          {selected !== null && (
            <>
              <div
                style={{
                  background: selected === q.answer ? 'var(--green-soft)' : 'var(--amber-soft)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  fontSize: '0.88rem',
                  lineHeight: 1.45,
                }}
              >
                <strong>{selected === q.answer ? t(lang, 'correctExcl') : `${t(lang, 'explanationLabel')}:`} </strong>
                {q.explanation[lang]}
              </div>
              <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={handleNextCheck}>
                {checkIdx + 1 >= lesson.checks.length ? t(lang, 'finishSection') : lang === 'he' ? 'לשאלה הבאה' : 'Next Question'}
              </button>
            </>
          )}
        </section>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <section className="hero-card" style={{ gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="badge-level">
            <Lightbulb size={13} /> {t(lang, 'strategyBadge')}
          </span>
          <span className="pill en-text">
            {lesson.readMinutes} {t(lang, 'strategyReadMin')}
          </span>
        </div>
        <h1 className="hero-title" style={{ margin: '2px 0' }}>{lesson.title[lang]}</h1>
        <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>{lesson.summary[lang]}</p>
      </section>

      <section
        className="card"
        style={{
          background: 'var(--amber-soft)',
          borderColor: 'var(--amber)',
          padding: '12px 14px',
        }}
      >
        <div style={{ fontWeight: 700, fontSize: '0.84rem', color: 'var(--amber)', marginBottom: 4 }}>
          💡 {t(lang, 'strategyKeyTakeaway')}
        </div>
        <div style={{ fontSize: '0.93rem', fontWeight: 600, lineHeight: 1.5 }}>{lesson.keyTakeaway[lang]}</div>
      </section>

      {lesson.steps.map((step, i) => (
        <section key={i} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className="en-text"
              style={{
                width: 24,
                height: 24,
                borderRadius: '50%',
                background: 'var(--primary-soft)',
                color: 'var(--primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: '0.8rem',
                flexShrink: 0,
              }}
            >
              {i + 1}
            </span>
            <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700 }}>{step.heading[lang]}</h2>
          </div>
          <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.55 }}>{step.body[lang]}</p>

          {step.example && (
            <div
              style={{
                background: 'var(--bg-soft)',
                borderRadius: 10,
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }} dir="ltr">
                <span className="en-text" style={{ fontSize: '0.88rem', fontWeight: 600, lineHeight: 1.45 }}>
                  “{step.example.en}”
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 30, height: 30, flexShrink: 0 }}
                  aria-label="Listen"
                  onClick={() => speakEnglish(step.example!.en, profile.ttsRate)}
                >
                  <Volume2 size={15} />
                </button>
              </div>
              <div className="muted" style={{ fontSize: '0.82rem', lineHeight: 1.45 }}>{step.example.he}</div>
            </div>
          )}
        </section>
      ))}

      <button
        id="btn-start-strategy-checks"
        type="button"
        className="btn-primary"
        style={{ width: '100%' }}
        onClick={() => setStage('check')}
      >
        {t(lang, 'strategyStartChecks')}
      </button>
    </div>
  );
}
