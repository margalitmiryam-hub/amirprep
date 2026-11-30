import { useMemo, useState } from 'react';
import { Award, CheckCircle2, Crown, TrendingUp, Volume2 } from 'lucide-react';
import { UNLOCK_PASS_THRESHOLD } from '../../engines/roadmap';
import { t } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { Word } from '../../types';

export type UnitTestKind = 'pretest' | 'midtest' | 'unlock_exam' | 'test_out';

interface UnitTestSessionProps {
  unitId: string;
  milestoneId?: string;
  nextUnitId?: string;
  kind: UnitTestKind;
  title: string;
  wordIds: string[];
  onExit: () => void;
}

interface TestQuestion {
  word: Word;
  options: string[];
  correctIndex: number;
}

function buildQuestions(words: Word[], pool: Word[]): TestQuestion[] {
  return words.map((word, idx) => {
    const sameLevel = pool.filter((w) => w.id !== word.id && w.level === word.level);
    const src = sameLevel.length >= 6 ? sameLevel : pool;
    const distractors: string[] = [];
    let cursor = (idx * 23 + word.en.length * 5) % src.length;
    let guard = 0;
    while (distractors.length < 3 && guard < src.length * 2) {
      const cand = src[cursor];
      if (cand && cand.id !== word.id && cand.he !== word.he && !distractors.includes(cand.he)) {
        distractors.push(cand.he);
      }
      cursor = (cursor + 13) % src.length;
      guard++;
    }
    const opts = [...distractors, word.he];
    const shift = (idx * 7 + word.en.length) % opts.length;
    const shuffled = opts.map((_, i) => opts[(i + shift) % opts.length]);
    return { word, options: shuffled, correctIndex: shuffled.indexOf(word.he) };
  });
}

export function UnitTestSession({
  unitId,
  milestoneId,
  nextUnitId,
  kind,
  title,
  wordIds,
  onExit,
}: UnitTestSessionProps) {
  const { profile, allWords, recordReview, recordUnitTestResult } = useAppStore();
  const lang = profile.lang;
  const prevPreScore = profile.unitProgress?.[unitId]?.preTestScore ?? null;

  const questions = useMemo(() => {
    const byId = new Map(allWords.map((w) => [w.id, w]));
    const resolved = wordIds.map((id) => byId.get(id)).filter((w): w is Word => Boolean(w));
    return buildQuestions(resolved, allWords);
  }, [wordIds, allWords]);

  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctIds, setCorrectIds] = useState<string[]>([]);
  const [missedWords, setMissedWords] = useState<Word[]>([]);
  const [finished, setFinished] = useState(false);

  const current = questions[index];

  const finishTest = async (finalCorrectIds: string[]) => {
    const scorePct = questions.length > 0 ? Math.round((finalCorrectIds.length / questions.length) * 100) : 0;
    await recordUnitTestResult({
      unitId,
      milestoneId,
      nextUnitId,
      kind,
      scorePct,
      knownWordIds: kind === 'pretest' || kind === 'test_out' ? finalCorrectIds : [],
    });
    setFinished(true);
  };

  const advance = async (isRight: boolean, word: Word) => {
    const nextCorrect = isRight ? [...correctIds, word.id] : correctIds;
    setCorrectIds(nextCorrect);
    if (!isRight) {
      setMissedWords((m) => [...m, word]);
      await recordReview(word.id, 0);
    } else if (kind !== 'pretest') {
      await recordReview(word.id, 2);
    }

    if (index + 1 >= questions.length) {
      await finishTest(nextCorrect);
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
      void advance(isRight, current.word);
    }, 520);
  };

  if (finished) {
    const scorePct = questions.length > 0 ? Math.round((correctIds.length / questions.length) * 100) : 0;
    const passed = scorePct >= UNLOCK_PASS_THRESHOLD;
    const isPerfect = scorePct === 100;
    const delta = kind === 'midtest' && prevPreScore !== null ? scorePct - prevPreScore : null;

    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '26px 18px', textAlign: 'center' }}>
        {isPerfect ? (
          <Crown size={50} color="var(--amber)" style={{ margin: '0 auto' }} />
        ) : passed ? (
          <Award size={48} color="var(--green)" style={{ margin: '0 auto' }} />
        ) : (
          <CheckCircle2 size={46} color="var(--primary)" style={{ margin: '0 auto' }} />
        )}

        <h2 style={{ margin: 0 }}>{title}</h2>
        <div className="en-text" style={{ fontSize: '2rem', fontWeight: 700, color: passed ? 'var(--green)' : 'var(--primary)' }}>
          {scorePct}%
        </div>
        <p className="muted" style={{ margin: 0 }}>
          {correctIds.length} / {questions.length}
        </p>

        {delta !== null && (
          <div className="badge-level" style={{ margin: '0 auto', background: 'var(--green-soft)', color: 'var(--green)' }}>
            <TrendingUp size={14} style={{ verticalAlign: 'middle' }} />{' '}
            {t(lang, 'midTestCompare', { before: prevPreScore ?? 0, after: scorePct, delta: delta >= 0 ? `+${delta}` : delta })}
          </div>
        )}

        {kind === 'pretest' && (
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            {passed ? t(lang, 'preTestAutoUnlocked') : t(lang, 'preTestSummary', { known: correctIds.length })}
          </p>
        )}

        {(kind === 'unlock_exam' || kind === 'test_out') && (
          <p style={{ margin: 0, fontWeight: 600, color: passed ? 'var(--green)' : 'var(--amber)' }}>
            {isPerfect
              ? t(lang, 'goldCrownEarned')
              : passed
                ? t(lang, 'unitUnlockedMsg')
                : t(lang, 'unlockNeedScore', { pct: UNLOCK_PASS_THRESHOLD })}
          </p>
        )}

        {missedWords.length > 0 && (
          <div style={{ textAlign: 'start', display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong style={{ fontSize: '0.88rem' }}>
              {t(lang, 'missedWordsTitle')} ({missedWords.length})
            </strong>
            {missedWords.slice(0, 6).map((w) => (
              <div key={w.id} className="word-item" style={{ padding: '8px 12px' }}>
                <strong className="en-text">{w.en}</strong>
                <span className="muted" style={{ fontSize: '0.85rem' }}>{w.he}</span>
              </div>
            ))}
          </div>
        )}

        <button type="button" className="btn btn-primary" onClick={onExit}>
          {t(lang, 'backToHome')}
        </button>
      </div>
    );
  }

  if (!current) return null;
  const pct = Math.round((index / questions.length) * 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--primary)' }}>{title}</span>
        <span className="muted" style={{ fontSize: '0.82rem' }}>
          {index + 1} {t(lang, 'ofTotal')} {questions.length}
        </span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="card" style={{ textAlign: 'center', padding: '22px 16px' }}>
        <div className="muted" style={{ fontSize: '0.82rem', marginBottom: 6 }}>{t(lang, 'placementQuestion')}</div>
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
            <button key={idx} type="button" className={cls} onClick={() => handleChoose(idx)}>
              {opt}
            </button>
          );
        })}
        {kind === 'pretest' && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              if (picked === null) void advance(false, current.word);
            }}
          >
            {t(lang, 'placementIDontKnow')}
          </button>
        )}
      </div>
    </div>
  );
}
