import { useEffect, useState } from 'react';
import { Dna, Flame, GitBranch, Zap } from 'lucide-react';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';
import { ConnectorLogicGame } from './ConnectorLogicGame';
import { MatchRushGame } from './MatchRushGame';
import { RootBuilderGame } from './RootBuilderGame';
import { SynonymSprintGame } from './SynonymSprintGame';

export type MiniGameId = 'match' | 'synonym' | 'connector' | 'root';

export function GamesHub() {
  const lang = useAppStore((s) => s.profile.lang);
  const [activeGame, setActiveGame] = useState<MiniGameId | null>(null);

  const launchGame = (id: MiniGameId) => {
    window.history.pushState({ amirprep: `game-${id}` }, '');
    setActiveGame(id);
  };

  useEffect(() => {
    const onPop = () => {
      if (activeGame) setActiveGame(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [activeGame]);

  if (activeGame === 'match') return <MatchRushGame onExit={() => setActiveGame(null)} />;
  if (activeGame === 'synonym') return <SynonymSprintGame onExit={() => setActiveGame(null)} />;
  if (activeGame === 'connector') return <ConnectorLogicGame onExit={() => setActiveGame(null)} />;
  if (activeGame === 'root') return <RootBuilderGame onExit={() => setActiveGame(null)} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="hero-card">
        <div>
          <h1 className="hero-title">{t(lang, 'gamesHubTitle')}</h1>
          <p className="muted" style={{ margin: 0 }}>{t(lang, 'gamesHubSubtitle')}</p>
        </div>
      </section>

      <section className="action-stack">
        <button id="btn-game-match" type="button" className="action-card primary-action" onClick={() => launchGame('match')}>
          <div className="action-left">
            <div className="action-icon">
              <Zap size={22} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'gameMatchTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'gameMatchDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">~60s</span>
        </button>

        <button id="btn-game-synonym" type="button" className="action-card" onClick={() => launchGame('synonym')}>
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>
              <Flame size={22} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'gameSynonymTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'gameSynonymDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">60s</span>
        </button>

        <button id="btn-game-connector" type="button" className="action-card" onClick={() => launchGame('connector')}>
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}>
              <GitBranch size={21} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'gameConnectorTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'gameConnectorDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">12 Q</span>
        </button>

        <button id="btn-game-root" type="button" className="action-card" onClick={() => launchGame('root')}>
          <div className="action-left">
            <div className="action-icon" style={{ background: 'var(--green-soft)', color: 'var(--green)' }}>
              <Dna size={21} />
            </div>
            <div>
              <div className="action-title">{t(lang, 'gameRootTitle')}</div>
              <div className="muted" style={{ fontSize: '0.82rem' }}>{t(lang, 'gameRootDesc')}</div>
            </div>
          </div>
          <span className="pill en-text">10 Q</span>
        </button>
      </section>
    </div>
  );
}
