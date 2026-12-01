import { useEffect, useRef, useState } from 'react';
import { Award, BookOpen, CheckCircle2, ChevronDown, ChevronUp, Timer, Volume2, XCircle } from 'lucide-react';
import { getPassageQuestions, RC_PASSAGES, RS_QUESTIONS, SC_QUESTIONS } from '../../data/questionBank';
import { db, queueSync, todayKey } from '../../db/schema';
import {
  estimateAmirnetScore,
  FULL_MOCK_SECTIONS,
  getAmirnetBand,
  MINI_MOCK_SECTIONS,
  nextAdaptiveDifficulty,
  pickAdaptivePassage,
  pickAdaptiveQuestions,
  type AnsweredItem,
  type MockSectionSpec,
} from '../../engines/mockExam';
import { computeStreak } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { MockExamResult, MockExamSectionSummary, Question, ReadingPassage } from '../../types';

interface MockExamSessionProps {
  variant: 'full' | 'mini';
  onExit: () => void;
}

interface CompletedSectionData {
  spec: MockSectionSpec;
  questions: Question[];
  passage?: ReadingPassage;
  answers: (number | null)[];
  timeSpentSec: number;
}

export function MockExamSession({ variant, onExit }: MockExamSessionProps) {
  const { profile, refreshFromDb } = useAppStore();
  const lang = profile.lang;
  const specs = variant === 'full' ? FULL_MOCK_SECTIONS : MINI_MOCK_SECTIONS;

  const [phase, setPhase] = useState<'intro' | 'running' | 'report'>('intro');
  const [sectionIdx, setSectionIdx] = useState(0);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [passage, setPassage] = useState<ReadingPassage | undefined>(undefined);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [qIdx, setQIdx] = useState(0);
  const [showPassage, setShowPassage] = useState(true);
  const [secondsLeft, setSecondsLeft] = useState(specs[0].timeLimitSec);
  const [completedSections, setCompletedSections] = useState<CompletedSectionData[]>([]);
  const [finalResult, setFinalResult] = useState<MockExamResult | null>(null);

  const usedQIds = useRef<Set<string>>(new Set());
  const usedPassageIds = useRef<Set<string>>(new Set());
  const answeredHistory = useRef<AnsweredItem[]>([]);
  const examStartAt = useRef<number>(Date.now());
  const sectionStartAt = useRef<number>(Date.now());

  const loadSection = (idx: number) => {
    const spec = specs[idx];
    const targetDiff = nextAdaptiveDifficulty(answeredHistory.current);

    let secQs: Question[] = [];
    let secPassage: ReadingPassage | undefined;

    if (spec.type === 'SC') {
      secQs = pickAdaptiveQuestions(SC_QUESTIONS, spec.count, targetDiff, usedQIds.current);
    } else if (spec.type === 'RS') {
      secQs = pickAdaptiveQuestions(RS_QUESTIONS, spec.count, targetDiff, usedQIds.current);
    } else {
      secPassage = pickAdaptivePassage(RC_PASSAGES, targetDiff, usedPassageIds.current);
      secQs = secPassage ? getPassageQuestions(secPassage.id).slice(0, spec.count) : [];
      secQs.forEach((q) => usedQIds.current.add(q.id));
    }

    setSectionIdx(idx);
    setQuestions(secQs);
    setPassage(secPassage);
    setAnswers(new Array(secQs.length).fill(null));
    setQIdx(0);
    setShowPassage(true);
    setSecondsLeft(spec.timeLimitSec);
    sectionStartAt.current = Date.now();
  };

  const startExam = () => {
    usedQIds.current.clear();
    usedPassageIds.current.clear();
    answeredHistory.current = [];
    setCompletedSections([]);
    examStartAt.current = Date.now();
    loadSection(0);
    setPhase('running');
  };

  const finalizeExam = async (allSections: CompletedSectionData[]) => {
    const now = Date.now();
    const today = todayKey();
    const allItems: AnsweredItem[] = [];
    const sectionSummaries: MockExamSectionSummary[] = [];

    let totalCorrect = 0;
    let totalQuestions = 0;

    for (const sec of allSections) {
      let secCorrect = 0;
      let diffSum = 0;
      sec.questions.forEach((q, i) => {
        const isCorrect = sec.answers[i] === q.answer;
        if (isCorrect) secCorrect++;
        diffSum += q.difficulty;
        allItems.push({ difficulty: q.difficulty, correct: isCorrect });
      });
      totalCorrect += secCorrect;
      totalQuestions += sec.questions.length;
      sectionSummaries.push({
        sectionIndex: sec.spec.index,
        type: sec.spec.type,
        correct: secCorrect,
        total: sec.questions.length,
        avgDifficulty: sec.questions.length ? Number((diffSum / sec.questions.length).toFixed(2)) : 2,
        timeSpentSec: sec.timeSpentSec,
      });
    }

    const estimatedScore = estimateAmirnetScore(allItems);
    const result: MockExamResult = {
      id: `mock_${now}`,
      completedAt: now,
      estimatedScore,
      totalCorrect,
      totalQuestions,
      durationSec: Math.max(1, Math.round((now - examStartAt.current) / 1000)),
      sections: sectionSummaries,
    };

    const xpEarned = variant === 'full' ? 60 : 30;
    const existingLog = await db.dailyLogs.get(today);
    const nextLog = {
      date: today,
      reviews: (existingLog?.reviews ?? 0) + totalQuestions,
      newLearned: existingLog?.newLearned ?? 0,
      xp: (existingLog?.xp ?? 0) + xpEarned,
      updatedAt: now,
    };
    const nextStreak = computeStreak(profile.lastStudyDate, profile.streak, today);
    const nextMocks = [...(profile.mockExams ?? []), result].slice(-20);
    const nextProfile = {
      ...profile,
      xp: profile.xp + xpEarned,
      streak: nextStreak,
      lastStudyDate: today,
      mockExams: nextMocks,
      updatedAt: now,
    };

    await db.transaction('rw', [db.attempts, db.mistakes, db.dailyLogs, db.profile, db.pendingSync], async () => {
      for (const sec of allSections) {
        for (let i = 0; i < sec.questions.length; i++) {
          const q = sec.questions[i];
          const isCorrect = sec.answers[i] === q.answer;
          await db.attempts.put({
            id: `att_${now}_${sec.spec.index}_${i}`,
            qid: q.id,
            type: q.type,
            correct: isCorrect,
            ms: Math.round((sec.timeSpentSec * 1000) / Math.max(1, sec.questions.length)),
            at: now,
            mode: 'timed',
          });
          if (!isCorrect) {
            const prev = await db.mistakes.get(q.id);
            await db.mistakes.put({
              qid: q.id,
              type: q.type,
              wrongCount: (prev?.wrongCount ?? 0) + 1,
              lastWrongAt: now,
            });
          } else {
            await db.mistakes.delete(q.id);
          }
        }
      }
      await db.dailyLogs.put(nextLog);
      await db.profile.put(nextProfile);
      await queueSync('dailyLogs', today, now);
      await queueSync('profile', 'default', now);
    });

    await refreshFromDb();
    setFinalResult(result);
    setPhase('report');
  };

  const finishCurrentSection = () => {
    const spec = specs[sectionIdx];
    const timeSpentSec = Math.max(1, Math.round((Date.now() - sectionStartAt.current) / 1000));
    questions.forEach((q, i) => {
      answeredHistory.current.push({
        difficulty: q.difficulty,
        correct: answers[i] === q.answer,
      });
    });

    const secData: CompletedSectionData = {
      spec,
      questions,
      passage,
      answers,
      timeSpentSec,
    };
    const nextAll = [...completedSections, secData];
    setCompletedSections(nextAll);

    if (sectionIdx + 1 >= specs.length) {
      void finalizeExam(nextAll);
    } else {
      loadSection(sectionIdx + 1);
    }
  };

  // Countdown timer per section
  useEffect(() => {
    if (phase !== 'running') return;
    if (secondsLeft <= 0) {
      finishCurrentSection();
      return;
    }
    const id = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, secondsLeft, sectionIdx]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  if (phase === 'intro') {
    const totalMin = Math.round(specs.reduce((s, sp) => s + sp.timeLimitSec, 0) / 60);
    const totalQ = specs.reduce((s, sp) => s + sp.count, 0);
    return (
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="action-icon" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
            <Award size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.15rem' }}>
              {variant === 'full' ? t(lang, 'mockExamTitle') : t(lang, 'miniMockTitle')}
            </h1>
            <div className="muted en-text" style={{ fontSize: '0.84rem' }}>
              {specs.length} sections · {totalQ} Q · {totalMin} min
            </div>
          </div>
        </div>

        <ul style={{ margin: 0, paddingInlineStart: 20, display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.9rem' }}>
          <li>{t(lang, 'mockIntroRule1')}</li>
          <li>{t(lang, 'mockIntroRule2')}</li>
          <li>{t(lang, 'mockIntroRule3')}</li>
        </ul>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {specs.map((sp) => (
            <div
              key={sp.index}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderRadius: 10,
                background: 'var(--bg-soft)',
                fontSize: '0.85rem',
              }}
            >
              <span>{lang === 'he' ? sp.labelHe : sp.labelEn}</span>
              <span className="en-text muted">
                {sp.count} Q · {Math.round(sp.timeLimitSec / 60)}:00
              </span>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button id="btn-start-mock" type="button" className="btn-primary" style={{ flex: 1 }} onClick={startExam}>
            {t(lang, 'mockStartBtn')}
          </button>
          <button type="button" className="chip-btn" onClick={onExit}>
            {t(lang, 'backToHome')}
          </button>
        </div>
      </section>
    );
  }

  if (phase === 'report' && finalResult) {
    const band = getAmirnetBand(finalResult.estimatedScore);
    const missed: { q: Question; picked: number | null }[] = [];
    for (const sec of completedSections) {
      sec.questions.forEach((q, i) => {
        if (sec.answers[i] !== q.answer) missed.push({ q, picked: sec.answers[i] });
      });
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <section className="card" style={{ textAlign: 'center', padding: '24px 18px' }}>
          <div className="muted" style={{ fontSize: '0.85rem', marginBottom: 4 }}>{t(lang, 'mockScoreLabel')}</div>
          <div className="en-text" style={{ fontSize: '3rem', fontWeight: 900, color: band.color, lineHeight: 1.05 }}>
            {finalResult.estimatedScore}
          </div>
          <div style={{ fontWeight: 700, color: band.color, marginTop: 4 }}>
            {lang === 'he' ? band.labelHe : band.labelEn}
          </div>
          <div className="muted en-text" style={{ fontSize: '0.86rem', marginTop: 8 }}>
            {finalResult.totalCorrect}/{finalResult.totalQuestions} correct · {Math.round(finalResult.durationSec / 60)}m · +{variant === 'full' ? 60 : 30} XP
          </div>
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: '0.98rem' }}>{t(lang, 'mockSectionBreakdown')}</h2>
          {finalResult.sections.map((s) => {
            const pct = s.total ? Math.round((s.correct / s.total) * 100) : 0;
            return (
              <div
                key={s.sectionIndex}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'var(--bg-soft)',
                  fontSize: '0.86rem',
                }}
              >
                <span className="en-text">
                  #{s.sectionIndex + 1} · {s.type}
                </span>
                <span className="en-text" style={{ fontWeight: 700, color: pct >= 75 ? 'var(--green)' : 'var(--amber)' }}>
                  {s.correct}/{s.total} ({pct}%)
                </span>
              </div>
            );
          })}
        </section>

        {missed.length > 0 && (
          <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: '0.98rem' }}>
              {t(lang, 'reviewAnswersTitle')} ({missed.length})
            </h2>
            {missed.map(({ q, picked }) => (
              <div
                key={q.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-soft)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: '0.86rem',
                }}
              >
                <div className="en-text" dir="ltr" style={{ fontWeight: 600 }}>{q.stem}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--red)' }} dir="ltr">
                  <XCircle size={14} />
                  <span className="en-text">{picked !== null ? q.options[picked] : '—'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--green)', fontWeight: 600 }} dir="ltr">
                  <CheckCircle2 size={14} />
                  <span className="en-text">{q.options[q.answer]}</span>
                </div>
                <div className="muted" style={{ fontSize: '0.82rem', lineHeight: 1.45 }}>{q.explanation[lang]}</div>
              </div>
            ))}
          </section>
        )}

        <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={onExit}>
          {t(lang, 'backToHome')}
        </button>
      </div>
    );
  }

  // Running exam UI
  const spec = specs[sectionIdx];
  const currentQ = questions[qIdx];
  if (!currentQ) return null;

  const isLastSection = sectionIdx + 1 >= specs.length;
  const lowTime = secondsLeft <= 30;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span className="badge-level" style={{ fontSize: '0.78rem' }}>
          {lang === 'he' ? spec.labelHe : spec.labelEn}
        </span>
        <span
          className="pill en-text"
          style={lowTime ? { background: 'var(--red-soft)', color: 'var(--red)', fontWeight: 800 } : { fontWeight: 700 }}
        >
          <Timer size={13} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
          {formatTimer(secondsLeft)}
        </span>
      </div>

      {/* Question selector strip */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {questions.map((q, i) => {
          const answered = answers[i] !== null;
          const active = i === qIdx;
          return (
            <button
              key={q.id}
              type="button"
              className="en-text"
              onClick={() => setQIdx(i)}
              style={{
                width: 34,
                height: 30,
                borderRadius: 8,
                border: active ? '2px solid var(--primary)' : '1px solid var(--border)',
                background: answered ? 'var(--primary-soft)' : 'var(--card)',
                color: answered ? 'var(--primary)' : 'var(--text)',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>

      {passage && (
        <section className="card" style={{ padding: '10px 12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="chip-btn"
              onClick={() => setShowPassage((s) => !s)}
            >
              <BookOpen size={14} />
              <span>{showPassage ? t(lang, 'hidePassage') : t(lang, 'showPassage')}</span>
              {showPassage ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => speakEnglish(passage.paragraphs.join(' '), profile.ttsRate)}
            >
              <Volume2 size={14} />
              <span>{t(lang, 'listenPassage')}</span>
            </button>
          </div>
          {showPassage && (
            <div dir="ltr" className="en-text" style={{ marginTop: 10, maxHeight: 240, overflowY: 'auto', fontSize: '0.88rem', lineHeight: 1.6 }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>{passage.title}</div>
              {passage.paragraphs.map((p, idx) => (
                <p key={idx} style={{ margin: '0 0 8px' }}>
                  <strong>[{idx + 1}]</strong> {p}
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {spec.type === 'RS' && (
          <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'rsInstruction')}</div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }} dir="ltr">
          <div className="en-text" style={{ fontSize: '0.98rem', fontWeight: 600, lineHeight: 1.5 }}>
            {currentQ.stem}
          </div>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 32, height: 32, flexShrink: 0 }}
            aria-label="Listen"
            onClick={() => speakEnglish(currentQ.stem, profile.ttsRate)}
          >
            <Volume2 size={15} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {currentQ.options.map((opt, idx) => {
            const isPicked = answers[qIdx] === idx;
            return (
              <button
                key={idx}
                type="button"
                className="en-text"
                onClick={() => {
                  const next = [...answers];
                  next[qIdx] = idx;
                  setAnswers(next);
                }}
                style={{
                  textAlign: 'left',
                  direction: 'ltr',
                  padding: '11px 13px',
                  borderRadius: 11,
                  border: isPicked ? '2px solid var(--primary)' : '1.5px solid var(--border)',
                  background: isPicked ? 'var(--primary-soft)' : 'var(--bg-soft)',
                  color: 'var(--text)',
                  fontWeight: isPicked ? 700 : 500,
                  cursor: 'pointer',
                }}
              >
                {String.fromCharCode(65 + idx)}. {opt}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          {qIdx + 1 < questions.length ? (
            <button type="button" className="btn-primary" style={{ flex: 1 }} onClick={() => setQIdx((i) => i + 1)}>
              {lang === 'he' ? 'לשאלה הבאה' : 'Next Question'}
            </button>
          ) : (
            <button type="button" className="btn-primary" style={{ flex: 1 }} onClick={finishCurrentSection}>
              {isLastSection ? t(lang, 'mockFinishExam') : t(lang, 'mockNextSection')}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
