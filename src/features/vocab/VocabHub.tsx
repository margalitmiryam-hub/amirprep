import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';
import { FlashcardSession, type FlashcardMode } from './FlashcardSession';
import { PlacementQuiz } from './PlacementQuiz';
import { WordBrowser } from './WordBrowser';

export type VocabSubTab = 'study' | 'browse' | 'placement';

interface VocabHubProps {
  subTab: VocabSubTab;
  studyMode: FlashcardMode;
  onChangeSubTab: (tab: VocabSubTab) => void;
  onChangeStudyMode: (mode: FlashcardMode) => void;
  onBackHome: () => void;
}

export function VocabHub({
  subTab,
  studyMode,
  onChangeSubTab,
  onChangeStudyMode,
  onBackHome,
}: VocabHubProps) {
  const lang = useAppStore((s) => s.profile.lang);

  return (
    <>
      <div className="segmented" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'study'}
          className={subTab === 'study' ? 'active' : ''}
          onClick={() => onChangeSubTab('study')}
        >
          {t(lang, 'tabStudy')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'browse'}
          className={subTab === 'browse' ? 'active' : ''}
          onClick={() => onChangeSubTab('browse')}
        >
          {t(lang, 'tabBrowse')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'placement'}
          className={subTab === 'placement' ? 'active' : ''}
          onClick={() => onChangeSubTab('placement')}
        >
          {t(lang, 'tabPlacement')}
        </button>
      </div>

      {subTab === 'study' && (
        <>
          <div className="filter-row">
            {([
              { id: 'review', label: t(lang, 'reviewDue') },
              { id: 'new', label: t(lang, 'learnNew') },
              { id: 'myWords', label: t(lang, 'myWords') },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`filter-chip ${studyMode === m.id ? 'active' : ''}`}
                onClick={() => onChangeStudyMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <FlashcardSession key={studyMode} mode={studyMode} onExit={onBackHome} />
        </>
      )}

      {subTab === 'browse' && <WordBrowser />}
      {subTab === 'placement' && <PlacementQuiz onDone={onBackHome} />}
    </>
  );
}
