import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Crown, FastForward, Flag, RotateCcw, Sparkles, Star, Volume2 } from 'lucide-react';
import { batchSizeForWords, UNLOCK_PASS_THRESHOLD } from '../../engines/roadmap';
import { cardStatus } from '../../engines/srs';
import { t, type TranslationKey } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { Word } from '../../types';

type LessonPhase =
  | 'intro'
  | 'learn'
  | 'practice'
  | 'final_quiz'
  | 'refresh_missed'
  | 'done';

interface SavedLessonState {
  roundIdx: number;
  cardIdx: number;
  carryMissedIds: string[];
  hadAnyMistake: boolean;
  savedAt: number;
}

const RESUME_KEY_PREFIX = 'amirprep_lesson_resume_v1:';

function loadSavedLesson(id?: string): SavedLessonState | null {
  if (!id) return null;
  try {
    const raw = localStorage.getItem(RESUME_KEY_PREFIX + id);
    return raw ? (JSON.parse(raw) as SavedLessonState) : null;
  } catch {
    return null;
  }
}

function saveLessonState(id: string | undefined, state: SavedLessonState | null): void {
  if (!id) return;
  try {
    if (!state) localStorage.removeItem(RESUME_KEY_PREFIX + id);
    else localStorage.setItem(RESUME_KEY_PREFIX + id, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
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

interface BlendedLessonSessionProps {
  milestoneId?: string;
  wordIds: string[];
  sessionTitle: string;
  onExit: () => void;
}

export function BlendedLessonSession({ milestoneId, wordIds, sessionTitle, onExit }: BlendedLessonSessionProps) {
  const { profile, cards, allWords, recordReview, toggleMyWord, flagItem, recordLessonCompletion } = useAppStore();
  const lang = profile.lang;

  const { lessonWords, skippedCount, batches, firstUnseenRoundIdx } = useMemo(() => {
    const byId = new Map(allWords.map((w) => [w.id, w]));
    const resolved = wordIds.map((id) => byId.get(id)).filter((w): w is Word => Boolean(w));
    const unmastered = resolved.filter((w) => cardStatus(cards[w.id]) !== 'mastered');
    const active = unmastered.length > 0 ? unmastered : resolved;
    const size = batchSizeForWords(active);
    const chunks: Word[][] = [];
    for (let i = 0; i < active.length; i += size) {
      chunks.push(active.slice(i, i + size));
    }
    const finalBatches = chunks.length > 0 ? chunks : [active];
    // Find first round containing a word not yet reviewed (for smart resume even without localStorage)
    const unseenIdx = finalBatches.findIndex((b) =>
      b.some((w) => {
        const c = cards[w.id];
        return !c || (c.reps === 0 && !c.known);
      }),
    );
    return {
      lessonWords: active,
      skippedCount: unmastered.length > 0 ? resolved.length - unmastered.length : 0,
      batches: finalBatches,
      firstUnseenRoundIdx: unseenIdx > 0 ? unseenIdx : 0,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordIds]);

  const savedInitial = useMemo(() => loadSavedLesson(milestoneId), [milestoneId]);
  const hasResumePoint = Boolean(savedInitial) || firstUnseenRoundIdx > 0;

  const [phase, setPhase] = useState<LessonPhase>('intro');
  const [roundIdx, setRoundIdx] = useState(0);
  const [learnBatch, setLearnBatch] = useState<Word[]>(() => batches[0] ?? []);
  const [cardIdx, setCardIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const [quizWords, setQuizWords] = useState<Word[]>([]);
  const [quizIdx, setQuizIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [carryMissedIds, setCarryMissedIds] = useState<string[]>([]);
  const [currentQuizMissed, setCurrentQuizMissed] = useState<Word[]>([]);
  const [currentQuizCorrect, setCurrentQuizCorrect] = useState(0);

  const [returnToFinalAfterLearn, setReturnToFinalAfterLearn] = useState(false);
  const [hadAnyMistake, setHadAnyMistake] = useState(false);
  const [finalScorePct, setFinalScorePct] = useState(100);
  const [xpTotal, setXpTotal] = useState(0);
  const [bannerNote, setBannerNote] = useState<string | null>(null);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagNote, setFlagNote] = useState('');

  const alreadyCompleted = useMemo(() => {
    if (!milestoneId) return false;
    if (profile.lessonProgress?.[milestoneId]?.completed) return true;
    if ((profile.crownedMilestones ?? []).includes(milestoneId)) return true;
    return wordIds.length > 0 && wordIds.every((id) => {
      const c = cards[id];
      return Boolean(c && (c.reps > 0 || c.known));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [milestoneId]);

  useEffect(() => {
    if (alreadyCompleted && milestoneId && !profile.lessonProgress?.[milestoneId]?.completed) {
      const wasCrowned = (profile.crownedMilestones ?? []).includes(milestoneId);
      void recordLessonCompletion(milestoneId, wasCrowned ? 100 : 95, wasCrowned);
    }
  }, [alreadyCompleted, milestoneId, profile.lessonProgress, profile.crownedMilestones, recordLessonCompletion]);

  // Persist exact lesson spot during Learn/Practice (never during Final Quiz)
  useEffect(() => {
    if (phase === 'learn' || phase === 'practice') {
      saveLessonState(milestoneId, {
        roundIdx,
        cardIdx: phase === 'learn' ? cardIdx : 0,
        carryMissedIds,
        hadAnyMistake,
        savedAt: Date.now(),
      });
    } else if (phase === 'done') {
      saveLessonState(milestoneId, null);
    }
  }, [phase, roundIdx, cardIdx, carryMissedIds, hadAnyMistake, milestoneId]);

  const startLearnRound = (rIdx: number, customWords?: Word[], goFinalAfter = false, startCardIdx = 0) => {
    const batch = customWords ?? batches[rIdx] ?? [];
    setRoundIdx(rIdx);
    setLearnBatch(batch);
    setCardIdx(Math.min(startCardIdx, Math.max(0, batch.length - 1)));
    setRevealed(false);
    setReturnToFinalAfterLearn(goFinalAfter);
    setPhase('learn');
  };

  const startPracticeQuiz = (words: Word[], quizPhase: 'practice' | 'final_quiz' | 'refresh_missed') => {
    setQuizWords(words);
    setQuizIdx(0);
    setPicked(null);
    setCurrentQuizMissed([]);
    setCurrentQuizCorrect(0);
    setPhase(quizPhase);
  };

  const startFinalQuiz = () => {
    setBannerNote(null);
    saveLessonState(milestoneId, null);
    startPracticeQuiz(lessonWords, 'final_quiz');
  };

  const completeLessonNow = async (scorePct: number, perfectNoReturns: boolean) => {
    setFinalScorePct(scorePct);
    if (milestoneId) {
      await recordLessonCompletion(milestoneId, scorePct, perfectNoReturns);
    }
    setPhase('done');
  };

  // --- Intro Screen (includes Continue from last point when mid-lesson progress exists) ---
  if (phase === 'intro') {
    const batchSize = batchSizeForWords(lessonWords);
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '24px 18px' }}>
        {alreadyCompleted && (
          <div className="badge-level" style={{ alignSelf: 'flex-start', background: 'var(--green-soft)', color: 'var(--green)' }}>
            {t(lang, 'replayBadge')}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="action-icon">
            <BookOpen size={22} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{sessionTitle}</h2>
            <div className="muted" style={{ fontSize: '0.84rem' }}>
              {t(lang, 'lessonIntroMeta', { words: lessonWords.length, batch: batchSize })}
            </div>
          </div>
        </div>

        <div className="example-box" style={{ marginTop: 0 }}>
          <span style={{ fontSize: '0.88rem' }}>{t(lang, 'lessonIntroBody')}</span>
        </div>

        {skippedCount > 0 && (
          <div className="badge-level" style={{ alignSelf: 'flex-start', background: 'var(--green-soft)', color: 'var(--green)' }}>
            <Sparkles size={13} style={{ verticalAlign: 'middle' }} /> {t(lang, 'skippedKnownNotice', { count: skippedCount })}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          {hasResumePoint && (
            <button
              id="btn-resume-lesson"
              type="button"
              className="btn btn-primary"
              style={{ padding: '13px' }}
              onClick={() => {
                if (savedInitial) {
                  setCarryMissedIds(savedInitial.carryMissedIds);
                  setHadAnyMistake(savedInitial.hadAnyMistake);
                  startLearnRound(
                    Math.min(savedInitial.roundIdx, batches.length - 1),
                    undefined,
                    false,
                    savedInitial.cardIdx ?? 0,
                  );
                } else {
                  startLearnRound(firstUnseenRoundIdx);
                }
              }}
            >
              <RotateCcw size={16} />
              {t(lang, 'resumeContinue')}
            </button>
          )}
          <button
            type="button"
            className={`btn ${hasResumePoint ? 'btn-secondary' : 'btn-primary'}`}
            style={{ padding: '13px' }}
            onClick={() => {
              saveLessonState(milestoneId, null);
              setCarryMissedIds([]);
              setHadAnyMistake(false);
              startLearnRound(0);
            }}
          >
            {hasResumePoint ? t(lang, 'resumeRestart') : t(lang, 'startLessonBtn')}
          </button>
          <button
            id="btn-skip-step-test"
            type="button"
            className="btn btn-secondary"
            style={{ padding: '12px' }}
            onClick={startFinalQuiz}
          >
            <FastForward size={16} />
            {t(lang, 'skipToFinalQuizBtn')}
          </button>
        </div>
      </div>
    );
  }

  // --- Done Screen ---
  if (phase === 'done') {
    const earnedCrown = finalScorePct === 100 && !hadAnyMistake;
    return (
      <div className="card" style={{ textAlign: 'center', padding: '28px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {earnedCrown ? (
          <Crown size={52} color="var(--amber)" style={{ margin: '0 auto' }} />
        ) : (
          <CheckCircle2 size={48} color="var(--green)" style={{ margin: '0 auto' }} />
        )}
        <h2 style={{ margin: 0 }}>{t(lang, 'sessionComplete')}</h2>
        <div className="en-text" style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--primary)' }}>
          {finalScorePct}%
        </div>
        <p className="muted" style={{ margin: 0 }}>
          {earnedCrown ? t(lang, 'crownNoReturnsMsg') : `+${xpTotal} ${t(lang, 'xp')}`}
        </p>
        <button type="button" className="btn btn-primary" onClick={onExit}>
          {t(lang, 'backToHome')}
        </button>
      </div>
    );
  }

  // --- Learn Phase (Flashcards) ---
  if (phase === 'learn') {
    const current = learnBatch[cardIdx];
    if (!current) return null;
    const posKey = `pos_${current.pos}` as TranslationKey;
    const starred = Boolean(cards[current.id]?.inMyWords);
    const pct = Math.round(((cardIdx + 1) / learnBatch.length) * 100);

    const handleNextCard = () => {
      setRevealed(false);
      if (cardIdx + 1 < learnBatch.length) {
        setCardIdx((i) => i + 1);
      } else {
        // Combine this batch with any carried-over missed words from previous rounds
        const byId = new Map(allWords.map((w) => [w.id, w]));
        const carried = carryMissedIds
          .map((id) => byId.get(id))
          .filter((w): w is Word => w !== undefined && !learnBatch.some((b) => b.id === w.id));
        startPracticeQuiz([...learnBatch, ...carried], 'practice');
      }
    };

    return (
      <div className="flashcard-wrap">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--primary)' }}>{sessionTitle}</span>
          <span className="badge-level">
            {t(lang, 'blendedPhaseLearn')} · <span className="en-text">{roundIdx + 1}/{batches.length}</span>
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span className="muted" style={{ fontSize: '0.8rem' }}>
            {cardIdx + 1} {t(lang, 'ofTotal')} {learnBatch.length}
          </span>
          <button
            type="button"
            className="chip-btn"
            style={{ fontSize: '0.76rem', color: 'var(--primary)', borderColor: 'var(--primary)' }}
            onClick={startFinalQuiz}
          >
            <FastForward size={13} />
            {t(lang, 'skipToFinalQuizBtn')}
          </button>
        </div>

        {bannerNote && (
          <div className="example-box" style={{ background: 'var(--amber-soft)', marginTop: 0 }}>
            <span style={{ fontSize: '0.84rem' }}>{bannerNote}</span>
          </div>
        )}

        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>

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
              L{current.level} · {t(lang, posKey)}
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="icon-btn"
                aria-label={t(lang, 'listen')}
                onClick={(e) => {
                  e.stopPropagation();
                  speakEnglish(current.en, profile.ttsRate);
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
                  void toggleMyWord(current.id);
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
            <h2 className="word-en">{current.en}</h2>
            {!revealed ? (
              <p className="muted" style={{ marginTop: 14 }}>{t(lang, 'tapToFlip')}</p>
            ) : (
              <>
                <div className="word-he">{current.he}</div>
                <div className="example-box">
                  <span className="example-en">{current.example}</span>
                  {current.exampleHe && <span className="example-he">{current.exampleHe}</span>}
                </div>
                {current.note && (
                  <div className="example-box" style={{ background: 'var(--amber-soft)' }}>
                    <span style={{ fontSize: '0.84rem' }}>💡 {current.note}</span>
                  </div>
                )}
                {current.root && (
                  <span className="meta-chip">
                    {t(lang, 'rootLabel')}: <span className="en-text">{current.root}</span>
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
              <button type="button" className="btn btn-primary" style={{ width: '100%', padding: '14px' }} onClick={handleNextCard}>
                {t(lang, 'gotItNext')}
              </button>
            )}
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

  // --- Quiz Phases: 'practice' | 'final_quiz' | 'refresh_missed' ---
  const currentWord = quizWords[quizIdx];
  if (!currentWord) return null;
  const { options, correctIndex } = buildOptions(currentWord, allWords, quizIdx * 13 + roundIdx * 7 + phase.length);
  const posKey = `pos_${currentWord.pos}` as TranslationKey;
  const pct = Math.round(((quizIdx + 1) / quizWords.length) * 100);

  const handleChoose = async (optIdx: number) => {
    if (picked !== null) return;
    setPicked(optIdx);
    const isRight = optIdx === correctIndex;
    const { xpEarned } = await recordReview(currentWord.id, isRight ? (phase === 'final_quiz' ? 3 : 2) : 0);
    setXpTotal((x) => x + xpEarned);
    if (isRight) {
      setCurrentQuizCorrect((c) => c + 1);
    } else {
      setHadAnyMistake(true);
      setCurrentQuizMissed((m) => (m.some((w) => w.id === currentWord.id) ? m : [...m, currentWord]));
    }
  };

  const handleQuizAdvance = async () => {
    if (quizIdx + 1 < quizWords.length) {
      setPicked(null);
      setQuizIdx((i) => i + 1);
      return;
    }

    // End of current quiz block
    const missed = currentQuizMissed;
    const scorePct = quizWords.length > 0 ? Math.round((currentQuizCorrect / quizWords.length) * 100) : 100;

    if (phase === 'practice') {
      setCarryMissedIds(missed.map((w) => w.id));
      if (returnToFinalAfterLearn) {
        setBannerNote(null);
        startFinalQuiz();
      } else if (roundIdx + 1 < batches.length) {
        setBannerNote(missed.length > 0 ? t(lang, 'missedCarriedForward', { count: missed.length }) : null);
        startLearnRound(roundIdx + 1);
      } else {
        setBannerNote(t(lang, 'enteringFinalQuiz'));
        startFinalQuiz();
      }
      return;
    }

    if (phase === 'final_quiz') {
      if (scorePct === 100) {
        await completeLessonNow(100, !hadAnyMistake);
      } else if (scorePct >= UNLOCK_PASS_THRESHOLD) {
        // 90-99%: require quick refresh & retake of the missed words, then unlock!
        setFinalScorePct(scorePct);
        setBannerNote(t(lang, 'refreshMissedPrompt', { score: scorePct, count: missed.length }));
        startPracticeQuiz(missed, 'refresh_missed');
      } else {
        // <90%: send missed words back to Learn (Flashcards) + Practice, then retake Final Quiz
        setBannerNote(t(lang, 'finalBelowPassReturn', { score: scorePct, count: missed.length }));
        startLearnRound(roundIdx, missed, true);
      }
      return;
    }

    if (phase === 'refresh_missed') {
      if (missed.length > 0) {
        // Keep refreshing missed words until all are answered right
        startPracticeQuiz(missed, 'refresh_missed');
      } else {
        await completeLessonNow(finalScorePct, false);
      }
    }
  };

  const phaseLabel =
    phase === 'final_quiz'
      ? t(lang, 'finalQuizBadge')
      : phase === 'refresh_missed'
        ? t(lang, 'refreshMissedBadge')
        : t(lang, 'blendedPhaseCheck');

  return (
    <div className="flashcard-wrap">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--primary)' }}>{sessionTitle}</span>
        <span
          className="badge-level"
          style={phase === 'final_quiz' ? { background: 'var(--amber-soft)', color: 'var(--amber)' } : undefined}
        >
          {phaseLabel} · <span className="en-text">{quizIdx + 1}/{quizWords.length}</span>
        </span>
      </div>

      {bannerNote && (
        <div className="example-box" style={{ background: 'var(--amber-soft)', marginTop: 0 }}>
          <span style={{ fontSize: '0.84rem' }}>{bannerNote}</span>
        </div>
      )}

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="card" style={{ textAlign: 'center', padding: '18px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span className="badge-level">
            L{currentWord.level} · {t(lang, posKey)}
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label={t(lang, 'listen')}
            onClick={() => speakEnglish(currentWord.en, profile.ttsRate)}
          >
            <Volume2 size={18} />
          </button>
        </div>
        <h2 className="word-en" style={{ fontSize: '1.85rem' }}>{currentWord.en}</h2>

        {picked !== null && (
          <div
            className="example-box"
            style={{
              marginTop: 10,
              background: picked === correctIndex ? 'var(--green-soft)' : 'var(--amber-soft)',
            }}
          >
            <strong style={{ fontSize: '0.86rem' }}>
              {picked === correctIndex ? t(lang, 'correctExcl') : `${t(lang, 'correctAnswerIs')}: ${currentWord.he}`}
            </strong>
            <span className="example-en">{currentWord.example}</span>
            {currentWord.exampleHe && <span className="example-he">{currentWord.exampleHe}</span>}
            {currentWord.note && <span style={{ fontSize: '0.82rem' }}>💡 {currentWord.note}</span>}
          </div>
        )}
      </div>

      <div className="quiz-options">
        {options.map((opt, idx) => {
          let cls = 'quiz-option';
          if (picked !== null) {
            if (idx === correctIndex) cls += ' correct';
            else if (idx === picked) cls += ' wrong';
          }
          return (
            <button key={idx} type="button" className={cls} onClick={() => void handleChoose(idx)}>
              {opt}
            </button>
          );
        })}
      </div>

      {picked !== null && (
        <div className="flashcard-actions-dock">
          <div className="flashcard-actions-inner">
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '14px' }}
              onClick={() => void handleQuizAdvance()}
            >
              {t(lang, 'continue')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
