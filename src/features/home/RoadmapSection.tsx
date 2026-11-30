import { useMemo, useState } from 'react';
import { BookOpen, Check, ChevronDown, ChevronUp, ListChecks, Sparkles } from 'lucide-react';
import {
  buildRoadmap,
  findActiveMilestoneId,
  getMilestoneProgress,
  type Milestone,
  type RoadmapUnit,
} from '../../engines/roadmap';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';

interface RoadmapSectionProps {
  onLaunchMilestone: (milestone: Milestone, kind: 'flashcards' | 'quiz') => void;
}

export function RoadmapSection({ onLaunchMilestone }: RoadmapSectionProps) {
  const { profile, cards, allWords } = useAppStore();
  const lang = profile.lang;

  const units = useMemo(() => buildRoadmap(allWords), [allWords]);
  const activeMilestoneId = useMemo(() => findActiveMilestoneId(units, cards), [units, cards]);
  const activeUnitId = useMemo(
    () => units.find((u) => u.milestones.some((m) => m.id === activeMilestoneId))?.id ?? units[0]?.id,
    [units, activeMilestoneId],
  );

  const [expandedUnits, setExpandedUnits] = useState<Record<string, boolean>>(() =>
    activeUnitId ? { [activeUnitId]: true } : {},
  );
  const [selectedMilestone, setSelectedMilestone] = useState<Milestone | null>(null);

  const toggleUnit = (id: string) => {
    setExpandedUnits((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getUnitStats = (unit: RoadmapUnit) => {
    let seen = 0;
    let total = 0;
    for (const m of unit.milestones) {
      const p = getMilestoneProgress(m, cards);
      seen += p.seen;
      total += p.total;
    }
    return { seen, total, pct: total > 0 ? Math.round((seen / total) * 100) : 0 };
  };

  return (
    <section className="roadmap-section" aria-label={t(lang, 'roadmapTitle')}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700 }}>{t(lang, 'roadmapTitle')}</h2>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {units.map((unit) => {
          const stats = getUnitStats(unit);
          const isOpen = expandedUnits[unit.id] ?? unit.id === activeUnitId;

          return (
            <div key={unit.id} className={`unit-card unit-accent-${unit.accent}`}>
              <button
                type="button"
                className="unit-header"
                onClick={() => toggleUnit(unit.id)}
                aria-expanded={isOpen}
              >
                <div style={{ textAlign: 'start', flex: 1, minWidth: 0 }}>
                  <div className="unit-title">{lang === 'he' ? unit.titleHe : unit.titleEn}</div>
                  <div className="unit-subtitle">{lang === 'he' ? unit.subtitleHe : unit.subtitleEn}</div>
                  <div className="unit-progress-row">
                    <div className="unit-progress-track">
                      <div className="unit-progress-fill" style={{ width: `${stats.pct}%` }} />
                    </div>
                    <span className="en-text unit-progress-text">
                      {stats.seen}/{stats.total}
                    </span>
                  </div>
                </div>
                <span className="unit-chevron">
                  {isOpen ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                </span>
              </button>

              {isOpen && (
                <div className="milestone-path">
                  {unit.milestones.map((m, idx) => {
                    const prog = getMilestoneProgress(m, cards);
                    const isCurrent = m.id === activeMilestoneId;
                    const offsetClass =
                      idx % 4 === 1 ? 'offset-start' : idx % 4 === 3 ? 'offset-end' : 'offset-center';

                    return (
                      <div key={m.id} className={`milestone-row ${offsetClass}`}>
                        <button
                          type="button"
                          className={`milestone-node ${prog.completed ? 'completed' : isCurrent ? 'current' : ''}`}
                          onClick={() => setSelectedMilestone(m)}
                        >
                          <div className="milestone-circle">
                            {prog.completed ? (
                              <Check size={22} strokeWidth={2.8} />
                            ) : isCurrent ? (
                              <Sparkles size={20} />
                            ) : (
                              <span className="en-text" style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                                {m.index}
                              </span>
                            )}
                          </div>
                          <div className="milestone-label">
                            <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                              {lang === 'he' ? m.titleHe : m.titleEn}
                            </div>
                            <div className="muted" style={{ fontSize: '0.75rem' }}>
                              <span className="en-text">
                                {prog.seen}/{prog.total}
                              </span>
                              {isCurrent && (
                                <span className="next-up-tag"> · {t(lang, 'nextUp')}</span>
                              )}
                              {prog.completed && (
                                <span style={{ color: 'var(--green)', fontWeight: 700 }}>
                                  {' '}
                                  · {t(lang, 'completedBadge')}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {selectedMilestone && (
        <div className="modal-backdrop" onClick={() => setSelectedMilestone(null)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>
              {lang === 'he' ? selectedMilestone.titleHe : selectedMilestone.titleEn}
            </h3>
            <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
              <span className="en-text">
                {getMilestoneProgress(selectedMilestone, cards).seen}/{selectedMilestone.wordIds.length}
              </span>{' '}
              {t(lang, 'wordsMastered')}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 6 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', padding: '13px' }}
                onClick={() => {
                  const m = selectedMilestone;
                  setSelectedMilestone(null);
                  onLaunchMilestone(m, 'flashcards');
                }}
              >
                <BookOpen size={18} />
                {t(lang, 'studyFlashcards')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: '100%', padding: '13px' }}
                onClick={() => {
                  const m = selectedMilestone;
                  setSelectedMilestone(null);
                  onLaunchMilestone(m, 'quiz');
                }}
              >
                <ListChecks size={18} />
                {t(lang, 'studyQuiz')}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
