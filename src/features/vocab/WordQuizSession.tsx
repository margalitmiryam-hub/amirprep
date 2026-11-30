import { useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, Trophy, Volume2 } from 'lucide-react';
import { t, type TranslationKey } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { Word } from '../../types';
import type { FlashcardMode } from './FlashcardSession';

interface QuizItem {
  word: Word;
  options: string[];
  correctIndex: number;
}

function makeQuizItems(words: Word[], pool: Word[]): QuizItem[] {
  return words.map((word, idx) => {
    const distractors: string[] = [];
    const sameLevel = pool.filter((w) => w.id !== word.id && w.level === word.level);
    const source = sameLevel.length >= 6 ? sameLevel : pool;
    let cursor = (idx * 19 + 7) % source.length;
    let guard = 0;
    while (distractors.length < 3 && guard < source.length * 2) {
      const cand = source[cursor];
      if (cand && cand.id !== word.id && cand.he !== word.he && !distractors.includes(cand.he)) {
        distractors.push(cand.he);
      }
      cursor = (cursor + 11) % source.length;
      guard++;
    }
    const opts = [...distractors, word.he];
    const shift = (idx * 5 + word.en.length) % opts.length;
    const shuffled = opts.map((_, i) => opts[(i + shift) % opts.length]);
    return {
      word,
      options: shuffled,
      correctIndex: shuffled.indexOf(word.he),
    };
  });
}

interface WordQuizSessionProps {
  mode: FlashcardMode;
  wordIds?: string[];
  sessionTitle?: string;
  onExit: () => void;
}

export function WordQuizSession({ mode, wordIds, sessionTitle, onExit }: WordQuizSessionProps) {
  const { profile, cards, allWords, recordReview } = useAppStore();
  const lang = profile.lang;

  const initialWords = useMemo<Word[]>(() => {
    if (wordIds && wordIds.length > 0) {
      const byId = new Map(allWords.map((w) => [w.id, w]));
      return wordIds.map((id) => byId.get(id)).filter((w): w is Word => Boolean(w));
    }
    const now = Date.now();
    if (mode === 'review') {
      return allWords
        .filter((w) => {
          const c = cards[w.id];
          return c && c.reps > 0 && c.due <= now;
        })
        .slice(0, 15);
    }
    if (mode === 'myWords') {
      return allWords.filter((w) => cards[w.id]?.inMyWords).slice(0, 20);
    }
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

  const [targetWords, setTargetWords] = useState<Word[]>(initialWords);
  const items = useMemo(() => makeQuizItems(targetWords, allWords), [targetWords, allWords]);

  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [xpTotal, setXpTotal] = useState(0);
  const [missed, setMissed] = useState<Word[]>([]);

  if (items.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '32px 20px' }}>
        <CheckCircle2 size={44} color="var(--green)" style={{ marginBottom: 10 }} />
        <h2 style={{ margin: '0 0 8px' }}>{t(lang, 'noCardsAvailable')}</h2>
        <button type="button" className="btn btn-primary" onClick={onExit}>
          {t(lang, 'backToHome')}
        </button>
      </div>
    );
  }

  const current = items[index];

  if (!current) {
    const pct = Math.round((correctCount / items.length) * 100);
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '24px 18px' }}>
        <div style={{ textAlign: 'center' }}>
          <Trophy size={46} color={pct >= 70 ? 'var(--amber)' : 'var(--primary)'} style={{ marginBottom: 8 }} />
          <h2 style={{ margin: '0 0 6px' }}>{t(lang, 'quizCompleteTitle')}</h2>
          <p className="muted" style={{ margin: 0 }}>
            {t(lang, 'quizCompleteBody', {
              correct: correctCount,
              total: items.length,
              pct,
              xp: xpTotal,
            })}
          </p>
        </div>

        {missed.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong style={{ fontSize: '0.9rem' }}>
              {t(lang, 'missedWordsTitle')} ({missed.length})
            </strong>
            {missed.map((w) => (
              <div key={w.id} className="word-item" style={{ padding: '9px 12px' }}>
                <strong className="en-text">{w.en}</strong>
                <span className="muted" style={{ fontSize: '0.86rem' }}>{w.he}</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          {missed.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setTargetWords(missed);
                setIndex(0);
                setPicked(null);
                setCorrectCount(0);
                setXpTotal(0);
                setMissed([]);
              }}
            >
              <RotateCcw size={16} />
              {t(lang, 'retryMissed')}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onExit}>
            {t(lang, 'backToHome')}
          </button>
        </div>
      </div>
    );
  }

  const posKey = `pos_${current.word.pos}` as TranslationKey;
  const pct = Math.round((index / items.length) * 100);

  const handleChoose = async (optIdx: number) => {
    if (picked !== null) return;
    setPicked(optIdx);
    const isRight = optIdx === current.correctIndex;
    const { xpEarned } = await recordReview(current.word.id, isRight ? 2 : 0);
    setXpTotal((x) => x + xpEarned);
    if (isRight) {
      setCorrectCount((c) => c + 1);
    } else {
      setMissed((m) => [...m, current.word]);
    }
  };

  const handleNext = () => {
    setPicked(null);
    setIndex((i) => i + 1);
  };

  return (
    <div className="flashcard-wrap">
      {sessionTitle && (
        <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--primary)' }}>{sessionTitle}</div>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
        <span className="muted">
          {index + 1} {t(lang, 'ofTotal')} {items.length}
        </span>
        <span className="muted">
          {t(lang, 'quizScore')}: <strong className="en-text">{correctCount}/{index + (picked !== null ? 1 : 0)}</strong>
        </span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="card" style={{ textAlign: 'center', padding: '20px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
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
        <h2 className="word-en" style={{ fontSize: '1.9rem' }}>{current.word.en}</h2>

        {picked !== null && (
          <div className="example-box" style={{ marginTop: 12 }}>
            <span className="example-en">{current.word.example}</span>
            {current.word.exampleHe && <span className="example-he">{current.word.exampleHe}</span>}
          </div>
        )}
      </div>

      <div className="quiz-options">
        {current.options.map((opt, idx) => {
          let cls = 'quiz-option';
          if (picked !== null) {
            if (idx === current.correctIndex) cls += ' correct';
            else if (idx === picked) cls += ' wrong';
          }
          return (
            <button
              key={idx}
              type="button"
              className={cls}
              onClick={() => void handleChoose(idx)}
            >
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
              onClick={handleNext}
            >
              {t(lang, 'continue')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
