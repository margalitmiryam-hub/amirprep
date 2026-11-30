import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Crown, Flag, Sparkles, Star, Volume2 } from 'lucide-react';
import { cardStatus } from '../../engines/srs';
import { t, type TranslationKey } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { Word } from '../../types';

interface BlendedStep {
  phase: 'card' | 'quiz';
  word: Word;
  options?: string[];
  correctIndex?: number;
  round: number;
  totalRounds: number;
}

function buildOptions(word: Word, pool: Word[], seed: number): { options: string[]; correctIndex: number } {
  const sameLevel = pool.filter((w) => w.id !== word.id && w.level === word.level);
  const src = sameLevel.length >= 6 ? sameLevel : pool;
  const distractors: string[] = [];
  let cursor = (seed * 17 + word.en.length * 3) % src.length;
  let guard = 0;
  while (distractors.length < 3 && guard < src.length * 2) {
    const cand = src[cursor];
    if (cand && cand.id !== word.id && cand.he !== word.he && !distractors.includes(cand.he)) {
      distractors.push(cand.he);
    }
    cursor = (cursor + 11) % src.length;
    guard++;
  }
  const opts = [...distractors, word.he];
  const shift = (seed * 5 + word.en.length) % opts.length;
  const shuffled = opts.map((_, i) => opts[(i + shift) % opts.length]);
  return { options: shuffled, correctIndex: shuffled.indexOf(word.he) };
}

function buildBlendedSteps(words: Word[], pool: Word[]): BlendedStep[] {
  const BATCH_SIZE = 4;
  const totalRounds = Math.max(1, Math.ceil(words.length / BATCH_SIZE));
  const steps: BlendedStep[] = [];

  for (let r = 0; r < totalRounds; r++) {
    const batch = words.slice(r * BATCH_SIZE, (r + 1) * BATCH_SIZE);
    for (const w of batch) {
      steps.push({ phase: 'card', word: w, round: r + 1, totalRounds });
    }
    batch.forEach((w, idx) => {
      const { options, correctIndex } = buildOptions(w, pool, r * 10 + idx + 1);
      steps.push({
        phase: 'quiz',
        word: w,
        options,
        correctIndex,
        round: r + 1,
        totalRounds,
      });
    });
  }
  return steps;
}

interface BlendedLessonSessionProps {
  milestoneId?: string;
  wordIds: string[];
  sessionTitle: string;
  onExit: () => void;
}

export function BlendedLessonSession({ milestoneId, wordIds, sessionTitle, onExit }: BlendedLessonSessionProps) {
  const { profile, cards, allWords, recordReview, toggleMyWord, flagItem, awardMilestoneCrown } = useAppStore();
  const lang = profile.lang;

  const { lessonWords, skippedCount } = useMemo(() => {
    const byId = new Map(allWords.map((w) => [w.id, w]));
    const resolved = wordIds.map((id) => byId.get(id)).filter((w): w is Word => Boolean(w));
    const unmastered = resolved.filter((w) => cardStatus(cards[w.id]) !== 'mastered');
    if (unmastered.length > 0) {
      return { lessonWords: unmastered, skippedCount: resolved.length - unmastered.length };
    }
    return { lessonWords: resolved, skippedCount: 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordIds]);

  const initialSteps = useMemo(() => buildBlendedSteps(lessonWords, allWords), [lessonWords, allWords]);
  const [steps, setSteps] = useState<BlendedStep[]>(initialSteps);
  const [stepIdx, setStepIdx] = useState(0);
  const [testOutActive, setTestOutActive] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [quizCorrect, setQuizCorrect] = useState(0);
  const [quizTotal, setQuizTotal] = useState(0);
  const [xpTotal, setXpTotal] = useState(0);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagNote, setFlagNote] = useState('');

  const startStepTestOut = () => {
    const quizOnly: BlendedStep[] = lessonWords.map((w, idx) => {
      const { options, correctIndex } = buildOptions(w, allWords, idx + 7);
      return {
        phase: 'quiz',
        word: w,
        options,
        correctIndex,
        round: 1,
        totalRounds: 1,
      };
    });
    setTestOutActive(true);
    setSteps(quizOnly);
    setStepIdx(0);
    setRevealed(false);
    setPicked(null);
    setQuizCorrect(0);
    setQuizTotal(0);
  };

  const current = steps[stepIdx];
  const isFinished = !current;
  const finalPct = quizTotal > 0 ? Math.round((quizCorrect / quizTotal) * 100) : 100;

  useEffect(() => {
    if (isFinished && milestoneId && finalPct === 100) {
      void awardMilestoneCrown(milestoneId);
    }
  }, [isFinished, milestoneId, finalPct, awardMilestoneCrown]);

  if (!current) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '28px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {finalPct === 100 ? (
          <Crown size={50} color="var(--amber)" style={{ margin: '0 auto' }} />
        ) : (
          <CheckCircle2 size={48} color="var(--green)" style={{ margin: '0 auto' }} />
        )}
        <h2 style={{ margin: 0 }}>{t(lang, 'sessionComplete')}</h2>
        <p className="muted" style={{ margin: 0 }}>
          {t(lang, 'quizCompleteBody', {
            correct: quizCorrect,
            total: quizTotal,
            pct: finalPct,
            xp: xpTotal,
          })}
        </p>
        {skippedCount > 0 && (
          <div className="badge-level" style={{ margin: '0 auto', background: 'var(--green-soft)', color: 'var(--green)' }}>
            {t(lang, 'skippedKnownNotice', { count: skippedCount })}
          </div>
        )}
        <button type="button" className="btn btn-primary" onClick={onExit}>
          {t(lang, 'backToHome')}
        </button>
      </div>
    );
  }

  const posKey = `pos_${current.word.pos}` as TranslationKey;
  const pct = Math.round((stepIdx / steps.length) * 100);
  const starred = Boolean(cards[current.word.id]?.inMyWords);

  const handleCardNext = async () => {
    setRevealed(false);
    setStepIdx((i) => i + 1);
  };

  const handleQuizChoose = async (optIdx: number) => {
    if (picked !== null) return;
    setPicked(optIdx);
    const isRight = optIdx === current.correctIndex;
    const { xpEarned } = await recordReview(current.word.id, isRight ? (testOutActive ? 3 : 2) : 0);
    setXpTotal((x) => x + xpEarned);
    setQuizTotal((n) => n + 1);
    if (isRight) {
      setQuizCorrect((c) => c + 1);
    } else if (!testOutActive) {
      // Re-queue missed word for a quick retry at the end of regular lessons
      const retryOpts = buildOptions(current.word, allWords, stepIdx + 33);
      setSteps((prev) => [
        ...prev,
        {
          phase: 'quiz',
          word: current.word,
          options: retryOpts.options,
          correctIndex: retryOpts.correctIndex,
          round: current.totalRounds,
          totalRounds: current.totalRounds,
        },
      ]);
    }
  };

  const handleQuizNext = () => {
    setPicked(null);
    setStepIdx((i) => i + 1);
  };

  return (
    <div className="flashcard-wrap">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--primary)' }}>{sessionTitle}</span>
        <span className="badge-level">
          {current.phase === 'card' ? t(lang, 'blendedPhaseLearn') : t(lang, 'blendedPhaseCheck')} ·{' '}
          <span className="en-text">
            {current.round}/{current.totalRounds}
          </span>
        </span>
      </div>

      {!testOutActive && stepIdx === 0 && lessonWords.length > 0 && (
        <button
          id="btn-skip-step-test"
          type="button"
          className="chip-btn"
          style={{ alignSelf: 'flex-start', color: 'var(--primary)', borderColor: 'var(--primary)' }}
          onClick={startStepTestOut}
        >
          <Sparkles size={14} />
          {t(lang, 'skipStepTestBtn')}
        </button>
      )}

      {skippedCount > 0 && stepIdx === 0 && (
        <div style={{ fontSize: '0.78rem', color: 'var(--green)', fontWeight: 600 }}>
          <Sparkles size={13} style={{ verticalAlign: 'middle' }} /> {t(lang, 'skippedKnownNotice', { count: skippedCount })}
        </div>
      )}

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      {current.phase === 'card' ? (
        <>
          <div
            className="flashcard"
            role="button"
            tabIndex={0}
            onClick={() => setRevealed(true)}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                setRevealed(true);
              }
            }}
          >
            <div className="flashcard-header">
              <span className="badge-level">
                L{current.word.level} · {t(lang, posKey)}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t(lang, 'listen')}
                  onClick={(e) => {
                    e.stopPropagation();
                    speakEnglish(current.word.en, profile.ttsRate);
                  }}
                >
                  <Volume2 size={18} />
                </button>
                <button
                  type="button"
                  className={`icon-btn ${starred ? 'starred' : ''}`}
                  aria-label={t(lang, 'myWords')}
                  onClick={(e) => {
                    e.stopPropagation();
                    void toggleMyWord(current.word.id);
                  }}
                >
                  <Star size={18} fill={starred ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t(lang, 'flagTitle')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setFlagOpen(true);
                  }}
                >
                  <Flag size={16} />
                </button>
              </div>
            </div>

            <div className="flashcard-body">
              <h2 className="word-en">{current.word.en}</h2>
              {!revealed ? (
                <p className="muted" style={{ marginTop: 14 }}>{t(lang, 'tapToFlip')}</p>
              ) : (
                <>
                  <div className="word-he">{current.word.he}</div>
                  <div className="example-box">
                    <span className="example-en">{current.word.example}</span>
                    {current.word.exampleHe && <span className="example-he">{current.word.exampleHe}</span>}
                  </div>
                  {current.word.note && (
                    <div className="example-box" style={{ background: 'var(--amber-soft)' }}>
                      <span style={{ fontSize: '0.84rem' }}>💡 {current.word.note}</span>
                    </div>
                  )}
                  {current.word.root && (
                    <span className="meta-chip">
                      {t(lang, 'rootLabel')}: <span className="en-text">{current.word.root}</span>
                    </span>
                  )}
                </>
              )}
            </div>
            <div style={{ height: 4 }} />
          </div>

          <div className="flashcard-actions-dock">
            <div className="flashcard-actions-inner">
              {!revealed ? (
                <button type="button" className="btn btn-primary" style={{ width: '100%', padding: '14px' }} onClick={() => setRevealed(true)}>
                  {t(lang, 'showAnswer')}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" style={{ width: '100%', padding: '14px' }} onClick={() => void handleCardNext()}>
                  {t(lang, 'gotItNext')}
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="card" style={{ textAlign: 'center', padding: '18px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span className="badge-level">
                L{current.word.level} · {t(lang, posKey)}
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label={t(lang, 'listen')}
                onClick={() => speakEnglish(current.word.en, profile.ttsRate)}
              >
                <Volume2 size={18} />
              </button>
            </div>
            <h2 className="word-en" style={{ fontSize: '1.85rem' }}>{current.word.en}</h2>
            {picked !== null && (
              <div className="example-box" style={{ marginTop: 10 }}>
                <span className="example-en">{current.word.example}</span>
                {current.word.exampleHe && <span className="example-he">{current.word.exampleHe}</span>}
              </div>
            )}
          </div>

          <div className="quiz-options">
            {(current.options ?? []).map((opt, idx) => {
              let cls = 'quiz-option';
              if (picked !== null) {
                if (idx === current.correctIndex) cls += ' correct';
                else if (idx === picked) cls += ' wrong';
              }
              return (
                <button key={idx} type="button" className={cls} onClick={() => void handleQuizChoose(idx)}>
                  {opt}
                </button>
              );
            })}
          </div>

          {picked !== null && (
            <div className="flashcard-actions-dock">
              <div className="flashcard-actions-inner">
                <button type="button" className="btn btn-primary" style={{ width: '100%', padding: '14px' }} onClick={handleQuizNext}>
                  {t(lang, 'continue')}
                </button>
              </div>
            </div>
          )}
        </>
      )}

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
                  await flagItem(current.word.id, flagNote);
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
