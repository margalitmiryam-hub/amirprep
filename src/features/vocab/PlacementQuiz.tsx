import { useMemo, useState } from 'react';
import { CheckCircle2, Volume2 } from 'lucide-react';
import { t } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { Word } from '../../types';

interface QuizQuestion {
  word: Word;
  options: string[];
  correctIndex: number;
}

function buildPlacementQuestions(allWords: Word[]): QuizQuestion[] {
  const byLevel = (lvl: number) => allWords.filter((w) => w.level === lvl && !w.isCustom);
  const pick = (arr: Word[], count: number): Word[] => {
    const step = Math.max(1, Math.floor(arr.length / count));
    const chosen: Word[] = [];
    for (let i = 0; i < arr.length && chosen.length < count; i += step) {
      chosen.push(arr[i]);
    }
    return chosen;
  };

  const selected = [...pick(byLevel(1), 10), ...pick(byLevel(2), 10), ...pick(byLevel(3), 10)];

  return selected.map((word, idx) => {
    const distractors: string[] = [];
    let cursor = (idx * 17 + 5) % allWords.length;
    while (distractors.length < 3 && allWords.length > 4) {
      const candidate = allWords[cursor];
      if (candidate.id !== word.id && candidate.he !== word.he && !distractors.includes(candidate.he)) {
        distractors.push(candidate.he);
      }
      cursor = (cursor + 13) % allWords.length;
    }
    const options = [...distractors, word.he];
    // Deterministic shuffle per index so order varies cleanly
    const shift = (idx * 7 + 3) % options.length;
    const shuffled = options.map((_, i) => options[(i + shift) % options.length]);
    return {
      word,
      options: shuffled,
      correctIndex: shuffled.indexOf(word.he),
    };
  });
}

interface PlacementQuizProps {
  onDone: () => void;
}

export function PlacementQuiz({ onDone }: PlacementQuizProps) {
  const { profile, allWords, completePlacement } = useAppStore();
  const lang = profile.lang;

  const questions = useMemo(() => buildPlacementQuestions(allWords), [allWords]);
  const [index, setIndex] = useState(0);
  const [knownIds, setKnownIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);

  const current = questions[index];

  const advance = async (wasCorrect: boolean, wordId: string) => {
    const nextKnown = wasCorrect ? [...knownIds, wordId] : knownIds;
    setKnownIds(nextKnown);

    if (index + 1 >= questions.length) {
      const ratio = nextKnown.length / questions.length;
      const estLevel = ratio >= 0.75 ? 3 : ratio >= 0.45 ? 2 : 1;
      await completePlacement(nextKnown, estLevel);
      setFinished(true);
    } else {
      setIndex((i) => i + 1);
      setPicked(null);
    }
  };

  const handleChoose = (optIdx: number) => {
    if (picked !== null || !current) return;
    setPicked(optIdx);
    const isRight = optIdx === current.correctIndex;
    setTimeout(() => {
      void advance(isRight, current.word.id);
    }, 550);
  };

  if (finished) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '28px 18px' }}>
        <CheckCircle2 size={46} color="var(--green)" style={{ marginBottom: 10 }} />
        <h2 style={{ margin: '0 0 8px' }}>{t(lang, 'placementDoneTitle')}</h2>
        <p className="muted" style={{ margin: '0 0 20px' }}>
          {t(lang, 'placementDoneBody', {
            correct: knownIds.length,
            total: questions.length,
            mastered: knownIds.length,
          })}
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button type="button" className="btn btn-primary" onClick={onDone}>
            {t(lang, 'backToHome')}
          </button>
        </div>
      </div>
    );
  }

  if (!current) return null;

  const pct = Math.round((index / questions.length) * 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>{t(lang, 'placementIntro')}</p>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem' }}>
        <span className="muted">
          {index + 1} {t(lang, 'ofTotal')} {questions.length}
        </span>
        <span className="badge-level">L{current.word.level}</span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="card" style={{ textAlign: 'center', padding: '24px 16px' }}>
        <div className="muted" style={{ fontSize: '0.84rem', marginBottom: 6 }}>
          {t(lang, 'placementQuestion')}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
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
              onClick={() => handleChoose(idx)}
            >
              {opt}
            </button>
          );
        })}
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            if (picked === null) void advance(false, current.word.id);
          }}
        >
          {t(lang, 'placementIDontKnow')}
        </button>
      </div>
    </div>
  );
}
