import { useEffect, useState } from 'react';
import { CalendarCheck2, CheckCircle2, Circle, TrendingUp } from 'lucide-react';
import { db } from '../../db/schema';
import {
  buildDailySchedule,
  computeReadiness,
  computeSkillStats,
  getAmirnetBand,
  type SkillStats,
} from '../../engines/mockExam';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';

export function ProgressDashboard() {
  const { profile, cards, todayLog } = useAppStore();
  const lang = profile.lang;
  const mocks = profile.mockExams ?? [];

  const [skillStats, setSkillStats] = useState<SkillStats>({
    SC: { correct: 0, total: 0, pct: null },
    RS: { correct: 0, total: 0, pct: null },
    RC: { correct: 0, total: 0, pct: null },
  });

  useEffect(() => {
    void db.attempts.toArray().then((atts) => setSkillStats(computeSkillStats(atts)));
  }, [mocks.length, todayLog.reviews]);

  const readiness = computeReadiness(mocks);
  const now = Date.now();
  const dueCards = Object.values(cards).filter((c) => c.reps > 0 && c.due <= now).length;
  const dailyPlan = buildDailySchedule({
    dueCards,
    dailyReviewsDone: todayLog.reviews,
    dailyGoal: profile.dailyNewGoal,
    skillStats,
    mocks,
  });

  const readinessColor =
    readiness.status === 'ready'
      ? 'var(--green)'
      : readiness.status === 'close'
        ? 'var(--amber)'
        : 'var(--blue)';

  const readinessBg =
    readiness.status === 'ready'
      ? 'var(--green-soft)'
      : readiness.status === 'close'
        ? 'var(--amber-soft)'
        : 'var(--blue-soft)';

  const recentMocks = [...mocks].sort((a, b) => a.completedAt - b.completedAt).slice(-8);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Ready to Book? Card */}
      <section
        className="card"
        style={{ background: readinessBg, borderColor: readinessColor, display: 'flex', flexDirection: 'column', gap: 6 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: readinessColor }}>
            {t(lang, 'readinessTitle')}
          </span>
          {readiness.latestScore !== null && (
            <span className="en-text" style={{ fontWeight: 800, fontSize: '1.1rem', color: readinessColor }}>
              {readiness.latestScore} / 150
            </span>
          )}
        </div>
        <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>
          {readiness.status === 'ready'
            ? t(lang, 'readinessReady')
            : readiness.status === 'close'
              ? t(lang, 'readinessClose')
              : t(lang, 'readinessBuilding')}
        </div>
        <div className="muted" style={{ fontSize: '0.84rem' }}>
          {readiness.status === 'ready'
            ? t(lang, 'readinessReadyDesc')
            : readiness.status === 'close'
              ? t(lang, 'readinessCloseDesc', { gap: readiness.gapTo134 ?? 0 })
              : t(lang, 'readinessBuildingDesc')}
        </div>
      </section>

      {/* Score Trend Mini Chart */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <TrendingUp size={17} color="var(--primary)" />
          <h2 style={{ margin: 0, fontSize: '0.96rem' }}>{t(lang, 'scoreTrendTitle')}</h2>
        </div>

        {recentMocks.length === 0 ? (
          <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>{t(lang, 'noMocksYet')}</p>
        ) : (
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 110, paddingTop: 12, position: 'relative' }}>
            {/* Dashed 134 Exemption Target Line */}
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: `${((134 - 50) / 100) * 84 + 18}px`,
                borderTop: '1.5px dashed var(--green)',
                pointerEvents: 'none',
              }}
            >
              <span
                className="en-text"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: -15,
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--green)',
                }}
              >
                134+
              </span>
            </div>
            {recentMocks.map((m, idx) => {
              const heightPx = Math.max(14, Math.round(((m.estimatedScore - 50) / 100) * 84));
              const band = getAmirnetBand(m.estimatedScore);
              return (
                <div
                  key={m.id}
                  style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}
                >
                  <span className="en-text" style={{ fontSize: '0.72rem', fontWeight: 700, color: band.color }}>
                    {m.estimatedScore}
                  </span>
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 30,
                      height: heightPx,
                      borderRadius: '6px 6px 2px 2px',
                      background: band.color,
                      opacity: 0.85,
                    }}
                  />
                  <span className="en-text muted" style={{ fontSize: '0.68rem' }}>#{idx + 1}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Accuracy by Skill */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: '0.96rem' }}>{t(lang, 'accuracyBySkill')}</h2>
        {(
          [
            { key: 'SC', label: t(lang, 'scLabel') },
            { key: 'RS', label: t(lang, 'rsLabel') },
            { key: 'RC', label: t(lang, 'rcLabel') },
          ] as const
        ).map(({ key, label }) => {
          const st = skillStats[key];
          const pct = st.pct ?? 0;
          return (
            <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem' }}>
                <span>{label}</span>
                <span className="en-text muted">
                  {st.pct !== null ? `${st.pct}% (${st.correct}/${st.total})` : '—'}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${pct}%`,
                    background: pct >= 80 ? 'var(--green)' : pct >= 60 ? 'var(--amber)' : 'var(--primary)',
                  }}
                />
              </div>
            </div>
          );
        })}
      </section>

      {/* Personalized Daily Study Plan */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <CalendarCheck2 size={17} color="var(--primary)" />
          <h2 style={{ margin: 0, fontSize: '0.96rem' }}>{t(lang, 'dailyPlanTitle')}</h2>
        </div>
        {dailyPlan.map((item) => (
          <div
            key={item.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'var(--bg-soft)',
              fontSize: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {item.done ? (
                <CheckCircle2 size={16} color="var(--green)" style={{ flexShrink: 0 }} />
              ) : (
                <Circle size={16} color="var(--muted)" style={{ flexShrink: 0 }} />
              )}
              <span style={item.done ? { textDecoration: 'line-through', opacity: 0.7 } : undefined}>
                {lang === 'he' ? item.titleHe : item.titleEn}
              </span>
            </div>
            <span className="pill en-text">~{item.minutes}m</span>
          </div>
        ))}
      </section>
    </div>
  );
}
