import { Clock, Compass, Download, Flame, RotateCcw, Sparkles, Star, Trophy } from 'lucide-react';
import { ProgressRing } from '../../components/ProgressRing';
import type { Milestone, RoadmapUnit } from '../../engines/roadmap';
import { cardStatus } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';
import { RoadmapSection } from './RoadmapSection';

export type StudyStartMode = 'review' | 'new' | 'myWords' | 'placement';

interface HomeViewProps {
  onStartStudy: (mode: StudyStartMode) => void;
  onLaunchMilestone: (milestone: Milestone, nextUnitId?: string) => void;
  onTestOutUnit: (unit: RoadmapUnit) => void;
  installPromptAvailable: boolean;
  onInstallApp: () => void;
  onDismissInstall: () => void;
}

export function HomeView({
  onStartStudy,
  onLaunchMilestone,
  onTestOutUnit,
  installPromptAvailable,
  onInstallApp,
  onDismissInstall,
}: HomeViewProps) {
  const { profile, cards, allWords, todayLog } = useAppStore();
  const lang = profile.lang;
  const now = Date.now();

  const cardList = Object.values(cards);
  const dueCount = cardList.filter((c) => c.reps > 0 && c.due <= now).length;
  const masteredCount = cardList.filter((c) => cardStatus(c) === 'mastered').length;
  const learningCount = cardList.filter((c) => cardStatus(c) === 'learning').length;
  const myWordsCount = cardList.filter((c) => c.inMyWords).length;
  const dailyTarget = profile.dailyNewGoal;
  const dailyDone = todayLog.reviews;
  const bonusCount = Math.max(0, dailyDone - dailyTarget);
  const goalReached = dailyDone >= dailyTarget;

  return (
    <>
      {installPromptAvailable && (
        <div className="install-banner">
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{t(lang, 'installTitle')}</div>
            <div className="muted" style={{ fontSize: '0.8rem' }}>{t(lang, 'installDesc')}</div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button type="button" className="btn btn-primary" style={{ padding: '7px 12px', fontSize: '0.82rem' }} onClick={onInstallApp}>
              <Download size={15} />
              {t(lang, 'installBtn')}
            </button>
            <button type="button" className="chip-btn" onClick={onDismissInstall}>
              {t(lang, 'dismiss')}
            </button>
          </div>
        </div>
      )}

      <section className="hero-card">
        <div>
          <h1 className="hero-title">{t(lang, 'greeting')}</h1>
          <p className="muted" style={{ margin: '0 0 8px' }}>{t(lang, 'tagline')}</p>
          <span
            className="badge-level"
            style={goalReached ? { background: 'var(--green-soft)', color: 'var(--green)' } : undefined}
          >
            {goalReached ? `✓ ${t(lang, 'dailyGoalDone')} ` : `${t(lang, 'dailyGoal')}: `}
            <span className="en-text">
              {dailyDone}/{dailyTarget}
            </span>
            {bonusCount > 0 && ` (+${bonusCount} ${t(lang, 'bonusToday')})`}
          </span>
        </div>
        <ProgressRing
          value={dailyDone}
          max={dailyTarget}
          label={t(lang, 'dailyGoal')}
        />
      </section>

      <section className="stats-row" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }} aria-label="Stats">
        <div className="stat-tile">
          <Flame size={17} color="var(--amber)" />
          <span className="stat-value" style={{ fontSize: '1.1rem' }}>{profile.streak}</span>
          <span className="stat-label">{t(lang, 'streak')}</span>
        </div>
        <div className="stat-tile">
          <Trophy size={17} color="var(--primary)" />
          <span className="stat-value" style={{ fontSize: '1.1rem' }}>{profile.xp}</span>
          <span className="stat-label">{t(lang, 'xp')}</span>
        </div>
        <div className="stat-tile">
          <Clock size={17} color="var(--blue)" />
          <span className="stat-value" style={{ fontSize: '1.1rem' }}>{learningCount}</span>
          <span className="stat-label">{t(lang, 'learningScheduled')}</span>
        </div>
        <div className="stat-tile">
          <Sparkles size={17} color="var(--green)" />
          <span className="stat-value" style={{ fontSize: '1.1rem' }}>
            {masteredCount}/{allWords.length}
          </span>
          <span className="stat-label">{t(lang, 'wordsMastered')}</span>
        </div>
      </section>

      <section className="action-stack">
        {!profile.placementDone && (
          <button
            id="btn-start-placement"
            type="button"
            className="action-card"
            onClick={() => onStartStudy('placement')}
          >
            <div className="action-left">
              <div className="action-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
                <Compass size={22} />
              </div>
              <div>
                <div className="action-title">{t(lang, 'placementTitle')}</div>
                <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'placementDesc')}</div>
              </div>
            </div>
            <span className="pill">{t(lang, 'startNow')}</span>
          </button>
        )}

        {dueCount > 0 && (
          <button
            id="btn-review-due"
            type="button"
            className="action-card primary-action"
            onClick={() => onStartStudy('review')}
          >
            <div className="action-left">
              <div className="action-icon">
                <RotateCcw size={21} />
              </div>
              <div>
                <div className="action-title">{t(lang, 'reviewDue')}</div>
                <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'reviewDueDesc')}</div>
              </div>
            </div>
            <span className="pill">
              {dueCount} {t(lang, 'cardsDue')}
            </span>
          </button>
        )}

        {myWordsCount > 0 && (
          <button
            id="btn-my-words"
            type="button"
            className="action-card"
            onClick={() => onStartStudy('myWords')}
          >
            <div className="action-left">
              <div className="action-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
                <Star size={21} />
              </div>
              <div>
                <div className="action-title">{t(lang, 'myWords')}</div>
                <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'myWordsDesc')}</div>
              </div>
            </div>
            <span className="pill">{myWordsCount}</span>
          </button>
        )}
      </section>

      <RoadmapSection onLaunchMilestone={onLaunchMilestone} onTestOutUnit={onTestOutUnit} />
    </>
  );
}
