import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Gamepad2, Globe, Moon, Sun } from 'lucide-react';
import { BottomNav, type MainTab } from './components/BottomNav';
import type { Milestone, RoadmapUnit } from './engines/roadmap';
import { HomeView, type StudyStartMode } from './features/home/HomeView';
import { PracticeHub } from './features/practice/PracticeHub';
import { ProfileView } from './features/settings/ProfileView';
import type { FlashcardMode } from './features/vocab/FlashcardSession';
import { VocabHub, type ActiveRoadmapTask, type StudyFormat, type VocabSubTab } from './features/vocab/VocabHub';
import { t } from './i18n/translations';
import { useAppStore } from './store/useAppStore';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface NavSnapshot {
  tab: MainTab;
  vocabSubTab: VocabSubTab;
  studyMode: FlashcardMode;
  hasTask: boolean;
}

export function App() {
  const { ready, profile, init, updateProfile } = useAppStore();
  const [tab, setTab] = useState<MainTab>('home');
  const [vocabSubTab, setVocabSubTab] = useState<VocabSubTab>('study');
  const [studyMode, setStudyMode] = useState<FlashcardMode>('new');
  const [studyFormat, setStudyFormat] = useState<StudyFormat>('flashcards');
  const [activeTask, setActiveTask] = useState<ActiveRoadmapTask | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState(false);

  const pushNav = useCallback((snap: NavSnapshot) => {
    window.history.pushState({ amirprepNav: snap }, '');
  }, []);

  useEffect(() => {
    void init();
    // Seed initial history state so Android swipe-back navigates inside the app first
    window.history.replaceState(
      { amirprepNav: { tab: 'home', vocabSubTab: 'study', studyMode: 'new', hasTask: false } satisfies NavSnapshot },
      '',
    );
  }, [init]);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const snap = (e.state as { amirprepNav?: NavSnapshot } | null)?.amirprepNav;
      if (!snap) {
        setActiveTask(null);
        setTab('home');
        return;
      }
      if (!snap.hasTask) setActiveTask(null);
      setTab(snap.tab);
      setVocabSubTab(snap.vocabSubTab);
      setStudyMode(snap.studyMode);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.lang = profile.lang;
    document.documentElement.dir = profile.lang === 'he' ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('data-theme', profile.theme);
  }, [profile.lang, profile.theme]);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const navigateTab = (next: MainTab) => {
    setActiveTask(null);
    setTab(next);
    if (next !== 'home') {
      pushNav({ tab: next, vocabSubTab, studyMode, hasTask: false });
    }
  };

  const handleStartStudy = (mode: StudyStartMode) => {
    setActiveTask(null);
    const nextSub: VocabSubTab = mode === 'placement' ? 'placement' : 'study';
    const nextMode: FlashcardMode = mode === 'placement' ? studyMode : mode;
    setVocabSubTab(nextSub);
    setStudyMode(nextMode);
    setTab('learn');
    pushNav({ tab: 'learn', vocabSubTab: nextSub, studyMode: nextMode, hasTask: false });
  };

  const handleLaunchMilestone = (milestone: Milestone, nextUnitId?: string) => {
    setActiveTask({ milestone, nextUnitId });
    setVocabSubTab('study');
    setTab('learn');
    pushNav({ tab: 'learn', vocabSubTab: 'study', studyMode, hasTask: true });
  };

  const handleTestOutUnit = (unit: RoadmapUnit) => {
    const step = Math.max(1, Math.floor(unit.allWordIds.length / 14));
    const sampled: string[] = [];
    for (let i = 0; i < unit.allWordIds.length && sampled.length < 14; i += step) {
      sampled.push(unit.allWordIds[i]);
    }
    setActiveTask({
      testOut: {
        unitId: unit.id,
        title: profile.lang === 'he' ? `מבחן קפיצה · ${unit.titleHe}` : `Test Out · ${unit.titleEn}`,
        wordIds: sampled,
      },
    });
    setVocabSubTab('study');
    setTab('learn');
    pushNav({ tab: 'learn', vocabSubTab: 'study', studyMode, hasTask: true });
  };

  const handleInstall = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    setInstallEvent(null);
  };

  if (!ready) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <div className="brand-mark" style={{ width: 48, height: 48, fontSize: '1.4rem' }}>A</div>
      </div>
    );
  }

  const lang = profile.lang;
  const showBackBtn = Boolean(activeTask) || tab !== 'home';
  const BackIcon = lang === 'he' ? ArrowRight : ArrowLeft;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {showBackBtn && (
            <button
              id="btn-nav-back"
              type="button"
              className="icon-btn"
              style={{ width: 34, height: 34 }}
              aria-label={t(lang, 'backToHome')}
              onClick={() => window.history.back()}
            >
              <BackIcon size={18} />
            </button>
          )}
          <button
            id="btn-brand-home"
            type="button"
            className="brand"
            onClick={() => {
              setActiveTask(null);
              setTab('home');
            }}
            aria-label={t(lang, 'backToHome')}
          >
            <span className="brand-mark">A</span>
            <span className="en-text">{t(lang, 'appName')}</span>
          </button>
        </div>
        <div className="top-actions">
          <button
            id="btn-toggle-lang"
            type="button"
            className="chip-btn"
            onClick={() => void updateProfile({ lang: lang === 'he' ? 'en' : 'he' })}
            aria-label={t(lang, 'languageLabel')}
          >
            <Globe size={15} />
            <span>{lang === 'he' ? 'EN' : 'עב'}</span>
          </button>
          <button
            id="btn-toggle-theme"
            type="button"
            className="chip-btn"
            onClick={() => void updateProfile({ theme: profile.theme === 'light' ? 'dark' : 'light' })}
            aria-label={t(lang, 'themeLabel')}
          >
            {profile.theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </button>
        </div>
      </header>

      <main className="main-content">
        {tab === 'home' && (
          <HomeView
            onStartStudy={handleStartStudy}
            onLaunchMilestone={handleLaunchMilestone}
            onTestOutUnit={handleTestOutUnit}
            installPromptAvailable={Boolean(installEvent) && !installDismissed}
            onInstallApp={() => void handleInstall()}
            onDismissInstall={() => setInstallDismissed(true)}
          />
        )}

        {tab === 'learn' && (
          <VocabHub
            subTab={vocabSubTab}
            studyMode={studyMode}
            studyFormat={studyFormat}
            activeTask={activeTask}
            onChangeSubTab={(sub) => {
              setActiveTask(null);
              setVocabSubTab(sub);
            }}
            onChangeStudyMode={setStudyMode}
            onChangeStudyFormat={setStudyFormat}
            onClearTask={() => setActiveTask(null)}
            onBackHome={() => {
              setActiveTask(null);
              setTab('home');
            }}
          />
        )}

        {tab === 'practice' && <PracticeHub />}

        {tab === 'games' && (
          <section className="card" style={{ textAlign: 'center', padding: '32px 20px' }}>
            <Gamepad2 size={42} color="var(--amber)" style={{ marginBottom: 10 }} />
            <h1 className="hero-title">{t(lang, 'comingSoonGames')}</h1>
            <p className="muted" style={{ margin: '8px 0 0' }}>{t(lang, 'comingSoonGamesDesc')}</p>
          </section>
        )}

        {tab === 'me' && <ProfileView />}
      </main>

      <BottomNav active={tab} lang={lang} onChange={navigateTab} />
    </div>
  );
}

export default App;
