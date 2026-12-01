import { useEffect, useState } from 'react';
import { Award, BookOpen, FileText, Headphones, Lightbulb, PenLine, Puzzle, RefreshCw, Repeat2, Sparkles, Timer } from 'lucide-react';
import {
  ALL_QUESTIONS,
  getPassageQuestions,
  GRAMMAR_QUESTIONS,
  LISTEN_QUESTIONS,
  RC_PASSAGES,
  RS_QUESTIONS,
  SC_QUESTIONS,
  WORDFORM_QUESTIONS,
  WRITING_PROMPTS,
} from '../../data/questionBank';
import { STRATEGY_LESSONS } from '../../data/strategyBank';
import { db } from '../../db/schema';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';
import type { Question, ReadingPassage } from '../../types';
import { StrategyLibrary } from '../strategies/StrategyLibrary';
import { ListeningSession } from './ListeningSession';
import { MockExamSession } from './MockExamSession';
import { PracticeSession, type PracticeRunMode } from './PracticeSession';
import { WritingPracticeSession } from './WritingPracticeSession';

interface ActiveDrill {
  questions: Question[];
  passage?: ReadingPassage;
  mode: PracticeRunMode;
  title: string;
  timeLimitSec?: number;
}

function sampleRandom<T>(pool: T[], count: number): T[] {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function pickFreshQuestions(pool: Question[], count: number, seenIds: Set<string>): Question[] {
  const unseen = sampleRandom(
    pool.filter((q) => !seenIds.has(q.id)),
    count,
  );
  if (unseen.length >= count) return unseen;
  const seenFill = sampleRandom(
    pool.filter((q) => seenIds.has(q.id)),
    count - unseen.length,
  );
  return [...unseen, ...seenFill];
}

export function PracticeHub() {
  const profile = useAppStore((s) => s.profile);
  const lang = profile.lang;
  const [activeDrill, setActiveDrill] = useState<ActiveDrill | null>(null);
  const [showStrategies, setShowStrategies] = useState(false);
  const [activeMock, setActiveMock] = useState<'full' | 'mini' | null>(null);
  const [activePilot, setActivePilot] = useState<'listening' | 'writing' | null>(null);
  const [mistakeIds, setMistakeIds] = useState<string[]>([]);
  const [seenQIds, setSeenQIds] = useState<Set<string>>(new Set());
  const [solvedCount, setSolvedCount] = useState(0);

  const pushSubState = (sub: string) => {
    const prevState = (window.history.state && typeof window.history.state === 'object' ? window.history.state : {}) as Record<string, unknown>;
    window.history.pushState({ ...prevState, amirprepSub: sub }, '');
  };

  const startDrill = (drill: ActiveDrill) => {
    pushSubState('practice-drill');
    setActiveDrill(drill);
  };

  const openStrategies = () => {
    pushSubState('strategy-guide');
    setShowStrategies(true);
  };

  const startMock = (variant: 'full' | 'mini') => {
    pushSubState(`mock-${variant}`);
    setActiveMock(variant);
  };

  const openPilot = (kind: 'listening' | 'writing') => {
    pushSubState(`pilot-${kind}`);
    setActivePilot(kind);
  };

  const exitSubView = (fallback: () => void) => {
    const sub = (window.history.state as { amirprepSub?: string } | null)?.amirprepSub;
    if (sub) {
      window.history.back();
    } else {
      fallback();
    }
  };

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const sub = (e.state as { amirprepSub?: string } | null)?.amirprepSub;
      if (sub === 'strategy-guide' || sub === 'strategy-lesson') {
        setShowStrategies(true);
        setActiveDrill(null);
        setActiveMock(null);
        setActivePilot(null);
        return;
      }
      if (sub === 'practice-drill') {
        setShowStrategies(false);
        setActiveMock(null);
        setActivePilot(null);
        return;
      }
      if (sub === 'mock-full' || sub === 'mock-mini') {
        setShowStrategies(false);
        setActiveDrill(null);
        setActivePilot(null);
        return;
      }
      if (sub === 'pilot-listening' || sub === 'pilot-writing') {
        setShowStrategies(false);
        setActiveDrill(null);
        setActiveMock(null);
        return;
      }
      // Back to main Practice tab
      setActiveMock(null);
      setActiveDrill(null);
      setShowStrategies(false);
      setActivePilot(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const loadStats = async () => {
    const [mistakes, attempts] = await Promise.all([db.mistakes.toArray(), db.attempts.toArray()]);
    setMistakeIds(mistakes.map((m) => m.qid));
    setSeenQIds(new Set(attempts.map((a) => a.qid)));
    setSolvedCount(attempts.length);
  };

  useEffect(() => {
    void loadStats();
  }, [activeDrill, activeMock, activePilot]);

  if (activePilot === 'listening') {
    return <ListeningSession onExit={() => exitSubView(() => setActivePilot(null))} />;
  }

  if (activePilot === 'writing') {
    return <WritingPracticeSession onExit={() => exitSubView(() => setActivePilot(null))} />;
  }

  if (activeMock) {
    return <MockExamSession variant={activeMock} onExit={() => exitSubView(() => setActiveMock(null))} />;
  }

  if (showStrategies) {
    return <StrategyLibrary onExit={() => exitSubView(() => setShowStrategies(false))} />;
  }

  if (activeDrill) {
    return (
      <PracticeSession
        questions={activeDrill.questions}
        passage={activeDrill.passage}
        mode={activeDrill.mode}
        title={activeDrill.title}
        timeLimitSec={activeDrill.timeLimitSec}
        onExit={() => exitSubView(() => setActiveDrill(null))}
      />
    );
  }

  const mistakeQuestions = ALL_QUESTIONS.filter((q) => mistakeIds.includes(q.id));

  const startRandomRc = (mode: 'timed' | 'learn') => {
    const unseenPassages = RC_PASSAGES.filter((p) =>
      getPassageQuestions(p.id).some((q) => !seenQIds.has(q.id)),
    );
    const pool = unseenPassages.length > 0 ? unseenPassages : RC_PASSAGES;
    const pickedPassage = sampleRandom(pool, 1)[0];
    if (!pickedPassage) return;
    startDrill({
      passage: pickedPassage,
      questions: getPassageQuestions(pickedPassage.id),
      mode,
      title: mode === 'timed' ? t(lang, 'rcTimedTitle') : t(lang, 'rcLearnTitle'),
      timeLimitSec: mode === 'timed' ? 900 : undefined,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="hero-card">
        <div>
          <h1 className="hero-title">{t(lang, 'practiceHubTitle')}</h1>
          <p className="muted" style={{ margin: '0 0 8px' }}>{t(lang, 'practiceHubSubtitle')}</p>
          <span className="badge-level">
            {ALL_QUESTIONS.length} {t(lang, 'questionsAvailable')} · {solvedCount} {t(lang, 'attemptsDone')}
          </span>
        </div>
      </section>

      <section className="action-stack">
        <button
          id="btn-full-mock"
          type="button"
          className="action-card primary-action"
          onClick={() => startMock('full')}
        >
          <div className="action-left">
            <div className="action-icon">
              <Award size={22} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'mockExamTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'mockExamDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">39m</span>
        </button>

        <button
          id="btn-mini-mock"
          type="button"
          className="action-card"
          style={{ borderColor: 'var(--primary)' }}
          onClick={() => startMock('mini')}
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
              <Timer size={21} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'miniMockTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'miniMockDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">3 sec</span>
        </button>

        <button
          id="btn-strategy-guide"
          type="button"
          className="action-card"
          style={{ borderColor: 'var(--amber)' }}
          onClick={openStrategies}
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
              <Lightbulb size={21} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'strategyGuideTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'strategyGuideDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">
            {(profile.completedStrategies ?? []).length}/{STRATEGY_LESSONS.length}
          </span>
        </button>

        <button
          id="btn-sc-timed"
          type="button"
          className="action-card primary-action"
          onClick={() =>
            startDrill({
              questions: pickFreshQuestions(SC_QUESTIONS, 4, seenQIds),
              mode: 'timed',
              title: t(lang, 'scTimedTitle'),
              timeLimitSec: 240,
            })
          }
        >
          <div className="action-left">
            <div className="action-icon">
              <Timer size={22} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'scTimedTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'scTimedDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">4 Q · 4:00</span>
        </button>

        <button
          id="btn-sc-learn"
          type="button"
          className="action-card"
          onClick={() =>
            startDrill({
              questions: pickFreshQuestions(SC_QUESTIONS, 10, seenQIds),
              mode: 'learn',
              title: t(lang, 'scLearnTitle'),
            })
          }
        >
          <div className="action-left">
            <div className="action-icon">
              <Sparkles size={21} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'scLearnTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'scLearnDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">10 Q</span>
        </button>

        <button
          id="btn-rs-timed"
          type="button"
          className="action-card"
          onClick={() =>
            startDrill({
              questions: pickFreshQuestions(RS_QUESTIONS, 3, seenQIds),
              mode: 'timed',
              title: t(lang, 'rsTimedTitle'),
              timeLimitSec: 360,
            })
          }
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}>
              <Repeat2 size={21} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'rsTimedTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'rsTimedDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">3 Q · 6:00</span>
        </button>

        <button
          id="btn-rs-learn"
          type="button"
          className="action-card"
          onClick={() =>
            startDrill({
              questions: pickFreshQuestions(RS_QUESTIONS, 6, seenQIds),
              mode: 'learn',
              title: t(lang, 'rsLearnTitle'),
            })
          }
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}>
              <Sparkles size={21} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'rsLearnTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'rsLearnDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">6 Q</span>
        </button>

        <button
          id="btn-rc-timed"
          type="button"
          className="action-card"
          onClick={() => startRandomRc('timed')}
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
              <BookOpen size={21} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'rcTimedTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'rcTimedDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">5 Q · 15:00</span>
        </button>

        <button
          id="btn-rc-learn"
          type="button"
          className="action-card"
          onClick={() => startRandomRc('learn')}
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
              <Sparkles size={21} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'rcLearnTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'rcLearnDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">5 Q</span>
        </button>

        {mistakeQuestions.length > 0 && (
          <button
            id="btn-mistakes-deck"
            type="button"
            className="action-card"
            onClick={() =>
              startDrill({
                questions: mistakeQuestions.slice(0, 10),
                mode: 'learn',
                title: t(lang, 'mistakesDeckTitle'),
              })
            }
          >
            <div className="action-left">
              <div className="action-icon" style={{ background: 'var(--red-soft)', color: 'var(--red)' }}>
                <RefreshCw size={20} />
              </div>
              <div>
                <div className="action-title">{t(lang, 'mistakesDeckTitle')}</div>
                <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'mistakesDeckDesc')}</div>
              </div>
            </div>
            <span className="pill">{mistakeQuestions.length}</span>
          </button>
        )}
      </section>

      <h2 style={{ margin: '4px 0 0', fontSize: '0.98rem', fontWeight: 700 }}>
        {t(lang, 'pilotSectionHeader')}
      </h2>

      <section className="action-stack">
        <button
          id="btn-pilot-listening"
          type="button"
          className="action-card"
          onClick={() => openPilot('listening')}
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}>
              <Headphones size={20} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'pilotListeningTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'pilotListeningDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">{LISTEN_QUESTIONS.length} Q</span>
        </button>

        <button
          id="btn-pilot-grammar"
          type="button"
          className="action-card"
          onClick={() =>
            startDrill({
              questions: pickFreshQuestions(GRAMMAR_QUESTIONS, 8, seenQIds),
              mode: 'learn',
              title: t(lang, 'pilotGrammarTitle'),
            })
          }
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>
              <FileText size={20} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'pilotGrammarTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'pilotGrammarDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">{GRAMMAR_QUESTIONS.length} Q</span>
        </button>

        <button
          id="btn-pilot-wordform"
          type="button"
          className="action-card"
          onClick={() =>
            startDrill({
              questions: pickFreshQuestions(WORDFORM_QUESTIONS, 8, seenQIds),
              mode: 'learn',
              title: t(lang, 'pilotWordFormTitle'),
            })
          }
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>
              <Puzzle size={20} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'pilotWordFormTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'pilotWordFormDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">{WORDFORM_QUESTIONS.length} Q</span>
        </button>

        <button
          id="btn-pilot-writing"
          type="button"
          className="action-card"
          onClick={() => openPilot('writing')}
        >
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
              <PenLine size={20} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'pilotWritingTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'pilotWritingDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">{WRITING_PROMPTS.length}</span>
        </button>
      </section>
    </div>
  );
}
