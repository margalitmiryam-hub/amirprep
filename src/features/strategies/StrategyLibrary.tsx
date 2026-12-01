import { useEffect, useState } from 'react';
import { CheckCircle2, Lightbulb } from 'lucide-react';
import { STRATEGY_LESSONS } from '../../data/strategyBank';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';
import type { StrategyCategory, StrategyLesson } from '../../types';
import { StrategyLessonSession } from './StrategyLessonSession';

interface StrategyLibraryProps {
  onExit: () => void;
}

export function StrategyLibrary({ onExit }: StrategyLibraryProps) {
  const { profile } = useAppStore();
  const lang = profile.lang;
  const completed = new Set(profile.completedStrategies ?? []);

  const [filter, setFilter] = useState<'all' | StrategyCategory>('all');
  const [activeLesson, setActiveLesson] = useState<StrategyLesson | null>(null);

  const openLesson = (lesson: StrategyLesson) => {
    const prevState = (window.history.state && typeof window.history.state === 'object' ? window.history.state : {}) as Record<string, unknown>;
    window.history.pushState({ ...prevState, amirprepSub: 'strategy-lesson' }, '');
    setActiveLesson(lesson);
  };

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const sub = (e.state as { amirprepSub?: string } | null)?.amirprepSub;
      if (sub !== 'strategy-lesson') {
        setActiveLesson(null);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (activeLesson) {
    return (
      <StrategyLessonSession
        key={activeLesson.id}
        lesson={activeLesson}
        onExit={() => {
          const sub = (window.history.state as { amirprepSub?: string } | null)?.amirprepSub;
          if (sub === 'strategy-lesson') {
            window.history.back();
          } else {
            setActiveLesson(null);
          }
        }}
      />
    );
  }

  const filtered =
    filter === 'all' ? STRATEGY_LESSONS : STRATEGY_LESSONS.filter((s) => s.category === filter);

  const cats: { id: 'all' | StrategyCategory; label: string }[] = [
    { id: 'all', label: t(lang, 'strategyCatAll') },
    { id: 'exam', label: t(lang, 'strategyCatExam') },
    { id: 'SC', label: t(lang, 'strategyCatSC') },
    { id: 'RS', label: t(lang, 'strategyCatRS') },
    { id: 'RC', label: t(lang, 'strategyCatRC') },
    { id: 'vocab', label: t(lang, 'strategyCatVocab') },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="hero-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div>
            <h1 className="hero-title">{t(lang, 'strategyGuideTitle')}</h1>
            <p className="muted" style={{ margin: '0 0 8px' }}>{t(lang, 'strategyGuideDesc')}</p>
            <span className="badge-level en-text">
              {completed.size} / {STRATEGY_LESSONS.length} ✓
            </span>
          </div>
          <button type="button" className="chip-btn" onClick={onExit}>
            {t(lang, 'backToHome')}
          </button>
        </div>
      </section>

      <div className="filter-row">
        {cats.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`filter-chip ${filter === c.id ? 'active' : ''}`}
            onClick={() => setFilter(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <section className="action-stack">
        {filtered.map((s) => {
          const isDone = completed.has(s.id);
          return (
            <button
              key={s.id}
              type="button"
              className="action-card"
              onClick={() => openLesson(s)}
            >
              <div className="action-left">
                <div
                  className="action-icon"
                  style={
                    isDone
                      ? { background: 'var(--green-soft)', color: 'var(--green)' }
                      : { background: 'var(--amber-soft)', color: 'var(--amber)' }
                  }
                >
                  {isDone ? <CheckCircle2 size={20} /> : <Lightbulb size={20} />}
                </div>
                <div>
                  <div className="action-title">{s.title[lang]}</div>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>{s.summary[lang]}</div>
                </div>
              </div>
              <span className="pill en-text">
                {s.readMinutes}m
              </span>
            </button>
          );
        })}
      </section>
    </div>
  );
}
