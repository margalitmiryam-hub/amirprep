import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Compass,
  Crown,
  Lock,
  Repeat2,
  Sparkles,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  buildRoadmap,
  findActiveMilestoneId,
  getMilestoneProgress,
  isMilestoneUnlocked,
  isUnitUnlocked,
  type Milestone,
  type RoadmapUnit,
} from '../../engines/roadmap';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';

interface RoadmapSectionProps {
  onLaunchMilestone: (milestone: Milestone, nextUnitId?: string) => void;
  onTestOutUnit: (unit: RoadmapUnit) => void;
}

export function RoadmapSection({ onLaunchMilestone, onTestOutUnit }: RoadmapSectionProps) {
  const { profile, cards, allWords, resetUnitProgress } = useAppStore();
  const lang = profile.lang;
  const unitProgress = profile.unitProgress ?? {};
  const lessonProgress = profile.lessonProgress ?? {};

  const units = useMemo(() => buildRoadmap(allWords), [allWords]);
  const activeMilestoneId = useMemo(
    () => findActiveMilestoneId(units, cards, unitProgress, lessonProgress),
    [units, cards, unitProgress, lessonProgress],
  );
  const activeUnitId = useMemo(
    () => units.find((u) => u.milestones.some((m) => m.id === activeMilestoneId))?.id ?? units[0]?.id,
    [units, activeMilestoneId],
  );

  const [expandedUnits, setExpandedUnits] = useState<Record<string, boolean>>(() =>
    activeUnitId ? { [activeUnitId]: true } : {},
  );

  const toggleUnit = (id: string) => {
    setExpandedUnits((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getUnitStats = (unit: RoadmapUnit) => {
    let seen = 0;
    const total = unit.allWordIds.length;
    for (const id of unit.allWordIds) {
      const c = cards[id];
      if (c && (c.reps > 0 || c.known)) seen++;
    }
    return { seen, total, pct: total > 0 ? Math.round((seen / total) * 100) : 0 };
  };

  const renderNodeIcon = (m: Milestone, completed: boolean, isCurrent: boolean, goldCrown?: boolean) => {
    if (goldCrown) return <Crown size={22} />;
    if (completed) return <Check size={22} strokeWidth={2.8} />;
    if (m.kind === 'pretest') return <Compass size={20} />;
    if (m.kind === 'midtest') return <TrendingUp size={20} />;
    if (m.kind === 'sc_practice') return <ClipboardCheck size={20} />;
    if (m.kind === 'rs_practice') return <Repeat2 size={20} />;
    if (m.kind === 'rc_practice') return <BookOpen size={20} />;
    if (m.kind === 'unlock_exam') return <Trophy size={20} />;
    if (isCurrent) return <Sparkles size={20} />;
    return (
      <span className="en-text" style={{ fontWeight: 700, fontSize: '0.95rem' }}>
        {m.index}
      </span>
    );
  };

  return (
    <section className="roadmap-section" aria-label={t(lang, 'roadmapTitle')}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 700 }}>{t(lang, 'roadmapTitle')}</h2>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {units.map((unit, uIdx) => {
          const stats = getUnitStats(unit);
          const unlocked = isUnitUnlocked(unit, units, unitProgress, cards);
          const isOpen = unlocked && (expandedUnits[unit.id] ?? unit.id === activeUnitId);
          const nextUnitId = units[uIdx + 1]?.id;
          const up = unitProgress[unit.id];

          return (
            <div
              key={unit.id}
              className={`unit-card unit-accent-${unit.accent}`}
              style={!unlocked ? { opacity: 0.78 } : undefined}
            >
              <button
                type="button"
                className="unit-header"
                onClick={() => unlocked && toggleUnit(unit.id)}
                aria-expanded={isOpen}
              >
                <div style={{ textAlign: 'start', flex: 1, minWidth: 0 }}>
                  <div className="unit-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {!unlocked && <Lock size={15} />}
                    {up?.goldCrown && <Crown size={16} color="var(--amber)" />}
                    <span>{lang === 'he' ? unit.titleHe : unit.titleEn}</span>
                  </div>
                  <div className="unit-subtitle">
                    {unlocked
                      ? lang === 'he'
                        ? unit.subtitleHe
                        : unit.subtitleEn
                      : t(lang, 'unitLockedLabel')}
                  </div>
                  <div className="unit-progress-row">
                    <div className="unit-progress-track">
                      <div className="unit-progress-fill" style={{ width: `${stats.pct}%` }} />
                    </div>
                    <span className="en-text unit-progress-text">
                      {stats.seen}/{stats.total}
                    </span>
                  </div>
                </div>
                {unlocked && (
                  <span className="unit-chevron">
                    {isOpen ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                  </span>
                )}
              </button>

              {!unlocked && (
                <div style={{ padding: '10px 16px 14px', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.84rem', padding: '8px 14px' }}
                    onClick={() => onTestOutUnit(unit)}
                  >
                    <Compass size={15} />
                    {t(lang, 'proveKnowledgeBtn')}
                  </button>
                </div>
              )}

              {isOpen && (
                <div className="milestone-path">
                  {unit.milestones.map((m, idx) => {
                    const prog = getMilestoneProgress(
                      m,
                      cards,
                      unitProgress,
                      profile.crownedMilestones ?? [],
                      lessonProgress,
                    );
                    const nodeUnlocked = isMilestoneUnlocked(unit, idx, cards, unitProgress, lessonProgress);
                    const isCurrent = nodeUnlocked && m.id === activeMilestoneId;
                    const offsetClass =
                      idx % 4 === 1 ? 'offset-start' : idx % 4 === 3 ? 'offset-end' : 'offset-center';

                    return (
                      <div key={m.id} className={`milestone-row ${offsetClass}`}>
                        <button
                          type="button"
                          disabled={!nodeUnlocked}
                          className={`milestone-node ${prog.completed ? 'completed' : isCurrent ? 'current' : ''}`}
                          style={!nodeUnlocked ? { opacity: 0.55 } : undefined}
                          onClick={() => nodeUnlocked && onLaunchMilestone(m, nextUnitId)}
                        >
                          <div
                            className="milestone-circle"
                            style={
                              prog.goldCrown
                                ? { background: 'var(--amber)', borderColor: 'var(--amber)', color: '#fff' }
                                : undefined
                            }
                          >
                            {!nodeUnlocked ? (
                              <Lock size={18} />
                            ) : (
                              renderNodeIcon(m, prog.completed, isCurrent, prog.goldCrown)
                            )}
                          </div>
                          <div className="milestone-label">
                            <div style={{ fontWeight: 700, fontSize: '0.86rem' }}>
                              {lang === 'he' ? m.titleHe : m.titleEn}
                            </div>
                            <div className="muted" style={{ fontSize: '0.75rem' }}>
                              {m.kind === 'lesson' ? (
                                <span className="en-text">
                                  {prog.seen}/{prog.total}
                                  {prog.score !== null && prog.score !== undefined ? ` (${prog.score}%)` : ''}
                                </span>
                              ) : prog.score !== null && prog.score !== undefined ? (
                                <span className="en-text" style={{ fontWeight: 700 }}>
                                  {prog.score}%
                                </span>
                              ) : (
                                <span className="en-text">{prog.total} Q</span>
                              )}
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

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                    <button
                      type="button"
                      className="chip-btn"
                      style={{ fontSize: '0.75rem', opacity: 0.8 }}
                      onClick={() => {
                        if (window.confirm(t(lang, 'resetUnitConfirm'))) {
                          void resetUnitProgress(unit.id, unit.milestones.map((m) => m.id));
                        }
                      }}
                    >
                      {t(lang, 'resetUnitBtn')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
