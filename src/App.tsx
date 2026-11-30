import { useEffect, useState } from 'react';
import { ClipboardCheck, Gamepad2, Globe, Moon, Sun } from 'lucide-react';
import { BottomNav, type MainTab } from './components/BottomNav';
import type { Milestone, RoadmapUnit } from './engines/roadmap';
import { HomeView, type StudyStartMode } from './features/home/HomeView';
import { ProfileView } from './features/settings/ProfileView';
import type { FlashcardMode } from './features/vocab/FlashcardSession';
import { VocabHub, type ActiveRoadmapTask, type StudyFormat, type VocabSubTab } from './features/vocab/VocabHub';
import { t } from './i18n/translations';
import { useAppStore } from './store/useAppStore';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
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

  useEffect(() => {
    void init();
  }, [init]);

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

  const handleStartStudy = (mode: StudyStartMode) => {
    setActiveTask(null);
    if (mode === 'placement') {
      setVocabSubTab('placement');
    } else {
      setStudyMode(mode);
      setVocabSubTab('study');
    }
    setTab('learn');
  };

  const handleLaunchMilestone = (milestone: Milestone, nextUnitId?: string) => {
    setActiveTask({ milestone, nextUnitId });
    setVocabSubTab('study');
    setTab('learn');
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

  return (
    <div className="app-shell">
      <header className="top-bar">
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

        {tab === 'practice' && (
          <section className="card" style={{ textAlign: 'center', padding: '32px 20px' }}>
            <ClipboardCheck size={42} color="var(--primary)" style={{ marginBottom: 10 }} />
            <h1 className="hero-title">{t(lang, 'comingSoonPractice')}</h1>
            <p className="muted" style={{ margin: '8px 0 0' }}>{t(lang, 'comingSoonPracticeDesc')}</p>
          </section>
        )}

        {tab === 'games' && (
          <section className="card" style={{ textAlign: 'center', padding: '32px 20px' }}>
            <Gamepad2 size={42} color="var(--amber)" style={{ marginBottom: 10 }} />
            <h1 className="hero-title">{t(lang, 'comingSoonGames')}</h1>
            <p className="muted" style={{ margin: '8px 0 0' }}>{t(lang, 'comingSoonGamesDesc')}</p>
          </section>
        )}

        {tab === 'me' && <ProfileView />}
      </main>

      <BottomNav
        active={tab}
        lang={lang}
        onChange={(next) => {
          setActiveTask(null);
          setTab(next);
        }}
      />
    </div>
  );
}

export default App;
