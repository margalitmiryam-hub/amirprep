import { useMemo, useState } from 'react';
import { CheckCircle2, Flag, Star, Volume2 } from 'lucide-react';
import { createNewCard, previewIntervalLabel } from '../../engines/srs';
import { t, type TranslationKey } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { SrsGrade, Word } from '../../types';

export type FlashcardMode = 'review' | 'new' | 'myWords';

interface FlashcardSessionProps {
  mode: FlashcardMode;
  wordIds?: string[];
  sessionTitle?: string;
  onExit: () => void;
}

export function FlashcardSession({ mode, wordIds, sessionTitle, onExit }: FlashcardSessionProps) {
  const { profile, cards, allWords, recordReview, toggleMyWord, flagItem } = useAppStore();
  const lang = profile.lang;

  const initialQueue = useMemo<Word[]>(() => {
    if (wordIds && wordIds.length > 0) {
      const byId = new Map(allWords.map((w) => [w.id, w]));
      return wordIds.map((id) => byId.get(id)).filter((w): w is Word => Boolean(w));
    }
    const now = Date.now();
    if (mode === 'review') {
      const due = allWords.filter((w) => {
        const c = cards[w.id];
        return c && c.reps > 0 && c.due <= now;
      });
      due.sort((a, b) => (cards[a.id]?.due ?? 0) - (cards[b.id]?.due ?? 0));
      return due.slice(0, profile.dailyReviewGoal);
    }
    if (mode === 'myWords') {
      return allWords.filter((w) => cards[w.id]?.inMyWords).slice(0, 30);
    }
    // 'new': connectors first, then level 1 -> 2 -> 3
    const unseen = allWords.filter((w) => !cards[w.id] || (cards[w.id].reps === 0 && !cards[w.id].known));
    unseen.sort((a, b) => {
      const aConn = a.tags.includes('connector') ? 0 : 1;
      const bConn = b.tags.includes('connector') ? 0 : 1;
      if (aConn !== bConn) return aConn - bConn;
      return a.level - b.level;
    });
    return unseen.slice(0, Math.max(5, profile.dailyNewGoal));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, wordIds]);

  const [queue, setQueue] = useState<Word[]>(initialQueue);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [xpTotal, setXpTotal] = useState(0);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagNote, setFlagNote] = useState('');
  const [flagToast, setFlagToast] = useState(false);

  const current = queue[index];

  if (queue.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '32px 20px' }}>
        <CheckCircle2 size={44} color="var(--green)" style={{ marginBottom: 10 }} />
        <h2 style={{ margin: '0 0 8px' }}>
          {mode === 'review' ? t(lang, 'allCaughtUp') : t(lang, 'noCardsAvailable')}
        </h2>
        <p className="muted" style={{ margin: '0 0 18px' }}>
          {mode === 'myWords' ? t(lang, 'emptyMyWords') : t(lang, 'learnNewDesc')}
        </p>
        <button type="button" className="btn btn-primary" onClick={onExit}>
          {t(lang, 'backToHome')}
        </button>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '32px 20px' }}>
        <CheckCircle2 size={48} color="var(--green)" style={{ marginBottom: 12 }} />
        <h2 style={{ margin: '0 0 8px' }}>{t(lang, 'sessionComplete')}</h2>
        <p className="muted" style={{ margin: '0 0 20px' }}>
          {t(lang, 'sessionSummary', { count: doneCount, xp: xpTotal })}
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={onExit}>
            {t(lang, 'backToHome')}
          </button>
        </div>
      </div>
    );
  }

  const cardState = cards[current.id] ?? createNewCard(current.id);
  const posKey = `pos_${current.pos}` as TranslationKey;

  const handleGrade = async (grade: SrsGrade) => {
    const { xpEarned } = await recordReview(current.id, grade);
    setXpTotal((x) => x + xpEarned);
    setDoneCount((d) => d + 1);
    setFlipped(false);

    if (grade === 0) {
      // Re-queue "Again" card a few slots later so the learner sees it again in this session
      setQueue((prev) => {
        const next = [...prev];
        const insertAt = Math.min(next.length, index + 4);
        next.splice(insertAt, 0, current);
        return next;
      });
    }
    setIndex((i) => i + 1);
  };

  const handleSubmitFlag = async () => {
    await flagItem(current.id, flagNote);
    setFlagNote('');
    setFlagOpen(false);
    setFlagToast(true);
    setTimeout(() => setFlagToast(false), 2200);
  };

  const pct = Math.min(100, Math.round((index / queue.length) * 100));

  return (
    <div className="flashcard-wrap">
      {sessionTitle && (
        <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--primary)' }}>{sessionTitle}</div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.84rem' }}>
        <span className="muted">
          {index + 1} {t(lang, 'ofTotal')} {queue.length}
        </span>
        <span className="muted">+{xpTotal} {t(lang, 'xp')}</span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div
        id="active-flashcard"
        className="flashcard"
        role="button"
        tabIndex={0}
        onClick={() => setFlipped((f) => !f)}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            setFlipped((f) => !f);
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
              className={`icon-btn ${cardState.inMyWords ? 'starred' : ''}`}
              aria-label={t(lang, 'myWords')}
              onClick={(e) => {
                e.stopPropagation();
                void toggleMyWord(current.id);
              }}
            >
              <Star size={18} fill={cardState.inMyWords ? 'currentColor' : 'none'} />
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

          {!flipped ? (
            <p className="muted" style={{ marginTop: 18 }}>
              {t(lang, 'tapToFlip')}
            </p>
          ) : (
            <>
              <div className="word-he">{current.he}</div>

              <div className="example-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <span className="example-en">{current.example}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 30, height: 30, flexShrink: 0 }}
                    aria-label={t(lang, 'listen')}
                    onClick={(e) => {
                      e.stopPropagation();
                      speakEnglish(current.example, profile.ttsRate);
                    }}
                  >
                    <Volume2 size={14} />
                  </button>
                </div>
                {current.exampleHe && <span className="example-he">{current.exampleHe}</span>}
              </div>

              {current.note && (
                <div
                  className="example-box"
                  style={{ background: 'var(--amber-soft)', border: '1px solid color-mix(in srgb, var(--amber) 30%, transparent)' }}
                >
                  <span style={{ fontSize: '0.84rem' }}>💡 {current.note}</span>
                </div>
              )}

              <div className="meta-chips">
                {current.root && (
                  <span className="meta-chip">
                    {t(lang, 'rootLabel')}: <span className="en-text">{current.root}</span>
                  </span>
                )}
                {current.synonyms && current.synonyms.length > 0 && (
                  <span className="meta-chip">
                    {t(lang, 'synonymsLabel')}: <span className="en-text">{current.synonyms.join(', ')}</span>
                  </span>
                )}
                {current.antonyms && current.antonyms.length > 0 && (
                  <span className="meta-chip">
                    {t(lang, 'antonymsLabel')}: <span className="en-text">{current.antonyms.join(', ')}</span>
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        <div style={{ textAlign: 'center', minHeight: 20 }}>
          {flagToast && <span style={{ fontSize: '0.8rem', color: 'var(--green)', fontWeight: 600 }}>{t(lang, 'flagSubmitted')}</span>}
        </div>
      </div>

      <div className="flashcard-actions-dock">
        <div className="flashcard-actions-inner">
          {flipped ? (
            <>
              <div className="grade-prompt">{t(lang, 'rateToContinue')}</div>
              <div className="grade-bar">
                {([0, 1, 2, 3] as SrsGrade[]).map((g) => {
                  const labelKeys: TranslationKey[] = ['gradeAgain', 'gradeHard', 'gradeGood', 'gradeEasy'];
                  return (
                    <button
                      key={g}
                      id={`grade-btn-${g}`}
                      type="button"
                      className={`grade-btn grade-${g}`}
                      onClick={() => void handleGrade(g)}
                    >
                      <span>{t(lang, labelKeys[g])}</span>
                      <small>{previewIntervalLabel(cardState, g, lang)}</small>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <button
              id="btn-reveal-card"
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', padding: '14px' }}
              onClick={() => setFlipped(true)}
            >
              {t(lang, 'showAnswer')}
            </button>
          )}
        </div>
      </div>

      {flagOpen && (
        <div className="modal-backdrop" onClick={() => setFlagOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>{t(lang, 'flagTitle')}</h3>
            <div className="muted en-text">
              {current.en} — {current.he}
            </div>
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
              <button type="button" className="btn btn-primary" onClick={() => void handleSubmitFlag()}>
                {t(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
