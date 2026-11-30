import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, ChevronDown, ChevronUp, Clock, Flag, RotateCcw, Volume2, XCircle } from 'lucide-react';
import { getPassageById } from '../../data/questionBank';
import { db, queueSync, todayKey } from '../../db/schema';
import { computeStreak } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { Question, ReadingPassage } from '../../types';

export type PracticeRunMode = 'learn' | 'timed' | 'roadmap';

interface PracticeSessionProps {
  questions: Question[];
  passage?: ReadingPassage;
  mode: PracticeRunMode;
  title: string;
  timeLimitSec?: number; // e.g. 240 for Amirnet SC (4 min), 360 RS (6 min), 900 RC (15 min)
  onComplete?: (scorePct: number) => void;
  onExit: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function PracticeSession({
  questions,
  passage,
  mode,
  title,
  timeLimitSec,
  onComplete,
  onExit,
}: PracticeSessionProps) {
  const { profile, flagItem, refreshFromDb } = useAppStore();
  const lang = profile.lang;

  const isTimed = mode === 'timed' && Boolean(timeLimitSec);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [secondsLeft, setSecondsLeft] = useState<number>(timeLimitSec ?? 0);
  const [finished, setFinished] = useState(false);
  const [xpEarned, setXpEarned] = useState(0);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagNote, setFlagNote] = useState('');
  const [passageOpen, setPassageOpen] = useState(true);
  const questionStartRef = useRef<number>(Date.now());
  const finishedRef = useRef(false);

  const current = questions[index];

  const finalizeSession = async (finalAnswers: Record<string, number>) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const now = Date.now();
    const today = todayKey();
    let correctCount = 0;

    await db.transaction('rw', [db.attempts, db.mistakes, db.dailyLogs, db.profile, db.pendingSync], async () => {
      for (const q of questions) {
        const chosen = finalAnswers[q.id];
        const isCorrect = chosen === q.answer;
        if (isCorrect) correctCount++;

        await db.attempts.put({
          id: `att_${now}_${q.id}`,
          qid: q.id,
          type: q.type,
          correct: isCorrect,
          ms: Math.max(500, now - questionStartRef.current),
          at: now,
          mode,
        });

        if (isCorrect) {
          await db.mistakes.delete(q.id);
        } else {
          const prevM = await db.mistakes.get(q.id);
          await db.mistakes.put({
            qid: q.id,
            type: q.type,
            wrongCount: (prevM?.wrongCount ?? 0) + 1,
            lastWrongAt: now,
          });
        }
      }

      const earned = correctCount * 12 + (questions.length - correctCount) * 3;
      setXpEarned(earned);

      const prevLog = (await db.dailyLogs.get(today)) ?? {
        date: today,
        reviews: 0,
        newLearned: 0,
        xp: 0,
        updatedAt: now,
      };
      await db.dailyLogs.put({
        ...prevLog,
        reviews: prevLog.reviews + questions.length,
        xp: prevLog.xp + earned,
        updatedAt: now,
      });

      const prof = await db.profile.get('default');
      if (prof) {
        const nextStreak = computeStreak(prof.lastStudyDate, prof.streak, today);
        await db.profile.put({
          ...prof,
          xp: prof.xp + earned,
          streak: nextStreak,
          lastStudyDate: today,
          updatedAt: now,
        });
        await queueSync('profile', 'default', now);
        await queueSync('dailyLogs', today, now);
      }
    });

    await refreshFromDb();
    const scorePct = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
    onComplete?.(scorePct);
    setFinished(true);
  };

  useEffect(() => {
    if (!isTimed || finished) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          void finalizeSession(answers);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTimed, finished]);

  const correctTotal = useMemo(
    () => questions.filter((q) => answers[q.id] === q.answer).length,
    [questions, answers],
  );

  if (questions.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '28px 18px' }}>
        <CheckCircle2 size={44} color="var(--green)" style={{ marginBottom: 10 }} />
        <p className="muted">{t(lang, 'noCardsAvailable')}</p>
        <button type="button" className="btn btn-primary" onClick={onExit}>
          {t(lang, 'backToHome')}
        </button>
      </div>
    );
  }

  if (finished) {
    const pct = Math.round((correctTotal / questions.length) * 100);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card" style={{ textAlign: 'center', padding: '24px 18px' }}>
          <CheckCircle2 size={46} color={pct >= 75 ? 'var(--green)' : 'var(--amber)'} style={{ marginBottom: 8 }} />
          <h2 style={{ margin: '0 0 4px' }}>{title}</h2>
          <div className="en-text" style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--primary)' }}>
            {pct}%
          </div>
          <p className="muted" style={{ margin: '4px 0 14px' }}>
            {t(lang, 'quizCompleteBody', {
              correct: correctTotal,
              total: questions.length,
              pct,
              xp: xpEarned,
            })}
          </p>
          <button type="button" className="btn btn-primary" onClick={onExit}>
            {t(lang, 'backToHome')}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong>{t(lang, 'reviewAnswersTitle')}</strong>
          {questions.map((q, i) => {
            const picked = answers[q.id];
            const ok = picked === q.answer;
            return (
              <div key={q.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="badge-level">#{i + 1}</span>
                  {ok ? <CheckCircle2 size={18} color="var(--green)" /> : <XCircle size={18} color="var(--red)" />}
                </div>
                <div className="en-text" style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                  {q.type === 'SC' ? q.stem.replace('____', `[ ${q.options[q.answer]} ]`) : q.stem}
                </div>
                {q.type === 'RS' && (
                  <div className="en-text" style={{ fontSize: '0.88rem', color: 'var(--green)', fontWeight: 600 }}>
                    ✓ {q.options[q.answer]}
                  </div>
                )}
                {!ok && picked !== undefined && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--red)' }}>
                    {t(lang, 'yourAnswer')}: <span className="en-text">{q.options[picked]}</span>
                  </div>
                )}
                <div className="example-box" style={{ marginTop: 0 }}>
                  <span style={{ fontSize: '0.86rem' }}>{q.explanation[lang]}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const picked = answers[current.id];
  const showInstantFeedback = !isTimed && picked !== undefined;
  const pct = Math.round(((index + 1) / questions.length) * 100);

  const handleSelect = (optIdx: number) => {
    if (!isTimed && picked !== undefined) return;
    setAnswers((prev) => ({ ...prev, [current.id]: optIdx }));
  };

  const handleNextOrFinish = () => {
    questionStartRef.current = Date.now();
    if (index + 1 >= questions.length) {
      void finalizeSession(answers);
    } else {
      setIndex((i) => i + 1);
    }
  };

  const activePassage = passage ?? getPassageById(current.passageId);

  return (
    <div className="flashcard-wrap">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--primary)' }}>{title}</span>
        {isTimed ? (
          <span
            className="badge-level en-text"
            style={
              secondsLeft <= 45
                ? { background: 'var(--red-soft)', color: 'var(--red)' }
                : undefined
            }
          >
            <Clock size={13} style={{ verticalAlign: 'middle' }} /> {formatClock(secondsLeft)}
          </span>
        ) : (
          <span className="muted" style={{ fontSize: '0.82rem' }}>
            {index + 1} {t(lang, 'ofTotal')} {questions.length}
          </span>
        )}
      </div>

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      {activePassage && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <button
              type="button"
              style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, textAlign: 'start', fontWeight: 700 }}
              onClick={() => setPassageOpen((o) => !o)}
            >
              <BookOpen size={17} color="var(--primary)" />
              <span className="en-text" style={{ fontSize: '0.95rem' }}>{activePassage.title}</span>
              {passageOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
            </button>
            <button
              type="button"
              className="chip-btn"
              style={{ fontSize: '0.76rem' }}
              onClick={() => speakEnglish(activePassage.paragraphs.join(' '), profile.ttsRate)}
            >
              <Volume2 size={14} />
              {t(lang, 'listenPassage')}
            </button>
          </div>
          {passageOpen && (
            <div
              className="en-text"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                maxHeight: 260,
                overflowY: 'auto',
                paddingInlineEnd: 4,
                fontSize: '0.92rem',
                lineHeight: 1.65,
              }}
            >
              {activePassage.paragraphs.map((para, pIdx) => (
                <p key={pIdx} style={{ margin: 0 }}>
                  <strong style={{ color: 'var(--primary)', marginRight: 6 }}>({pIdx + 1})</strong>
                  {para}
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '18px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="badge-level">
            {current.type === 'RS'
              ? t(lang, 'rsLabel')
              : current.type === 'RC'
                ? t(lang, 'rcLabel')
                : t(lang, 'scLabel')}
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 34, height: 34 }}
              aria-label={t(lang, 'listen')}
              onClick={() => speakEnglish(current.stem.replace('____', 'blank'), profile.ttsRate)}
            >
              <Volume2 size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 34, height: 34 }}
              aria-label={t(lang, 'flagTitle')}
              onClick={() => setFlagOpen(true)}
            >
              <Flag size={15} />
            </button>
          </div>
        </div>

        {current.type === 'RS' && (
          <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'rsInstruction')}</div>
        )}

        <p className="en-text" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, lineHeight: 1.6 }}>
          {current.stem}
        </p>

        {showInstantFeedback && (
          <div
            className="example-box"
            style={{
              background: picked === current.answer ? 'var(--green-soft)' : 'var(--amber-soft)',
            }}
          >
            <strong style={{ fontSize: '0.84rem' }}>
              {picked === current.answer ? t(lang, 'correctExcl') : t(lang, 'explanationLabel')}
            </strong>
            <span style={{ fontSize: '0.88rem' }}>{current.explanation[lang]}</span>
          </div>
        )}
      </div>

      <div className="quiz-options">
        {current.options.map((opt, idx) => {
          let cls = 'quiz-option en-text';
          if (showInstantFeedback) {
            if (idx === current.answer) cls += ' correct';
            else if (idx === picked) cls += ' wrong';
          } else if (isTimed && picked === idx) {
            cls += ' active-choice';
          }
          return (
            <button
              key={idx}
              type="button"
              className={cls}
              style={
                isTimed && picked === idx
                  ? { borderColor: 'var(--primary)', background: 'var(--primary-soft)' }
                  : undefined
              }
              onClick={() => handleSelect(idx)}
            >
              <span style={{ opacity: 0.65, marginInlineEnd: 8 }}>{idx + 1}.</span>
              {opt}
            </button>
          );
        })}
      </div>

      <div className="flashcard-actions-dock">
        <div className="flashcard-actions-inner">
          <div style={{ display: 'flex', gap: 8 }}>
            {isTimed && index > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                <RotateCcw size={15} />
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1, padding: '14px' }}
              disabled={!isTimed && picked === undefined}
              onClick={handleNextOrFinish}
            >
              {index + 1 >= questions.length ? t(lang, 'finishSection') : t(lang, 'continue')}
            </button>
          </div>
        </div>
      </div>

      {flagOpen && (
        <div className="modal-backdrop" onClick={() => setFlagOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>{t(lang, 'flagTitle')}</h3>
            <textarea
              className="field-input"
              rows={3}
              placeholder={t(lang, 'flagPlaceholder')}
              value={flagNote}
              onChange={(e) => setFlagNote(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setFlagOpen(false)}>
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  await flagItem(current.id, flagNote);
                  setFlagNote('');
                  setFlagOpen(false);
                }}
              >
                {t(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
