import { BookOpen, ListChecks } from 'lucide-react';
import type { Milestone } from '../../engines/roadmap';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';
import { FlashcardSession, type FlashcardMode } from './FlashcardSession';
import { PlacementQuiz } from './PlacementQuiz';
import { WordBrowser } from './WordBrowser';
import { WordQuizSession } from './WordQuizSession';

export type VocabSubTab = 'study' | 'browse' | 'placement';
export type StudyFormat = 'flashcards' | 'quiz';

interface VocabHubProps {
  subTab: VocabSubTab;
  studyMode: FlashcardMode;
  studyFormat: StudyFormat;
  activeMilestone: Milestone | null;
  onChangeSubTab: (tab: VocabSubTab) => void;
  onChangeStudyMode: (mode: FlashcardMode) => void;
  onChangeStudyFormat: (fmt: StudyFormat) => void;
  onClearMilestone: () => void;
  onBackHome: () => void;
}

export function VocabHub({
  subTab,
  studyMode,
  studyFormat,
  activeMilestone,
  onChangeSubTab,
  onChangeStudyMode,
  onChangeStudyFormat,
  onClearMilestone,
  onBackHome,
}: VocabHubProps) {
  const lang = useAppStore((s) => s.profile.lang);
  const milestoneTitle = activeMilestone
    ? lang === 'he'
      ? activeMilestone.titleHe
      : activeMilestone.titleEn
    : undefined;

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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="filter-row" style={{ flex: 1 }}>
              {([
                { id: 'review', label: t(lang, 'reviewDue') },
                { id: 'new', label: t(lang, 'learnNew') },
                { id: 'myWords', label: t(lang, 'myWords') },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`filter-chip ${!activeMilestone && studyMode === m.id ? 'active' : ''}`}
                  onClick={() => {
                    onClearMilestone();
                    onChangeStudyMode(m.id);
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className={`chip-btn ${studyFormat === 'flashcards' ? 'active' : ''}`}
                style={studyFormat === 'flashcards' ? { background: 'var(--primary-soft)', color: 'var(--primary)', borderColor: 'var(--primary)' } : undefined}
                onClick={() => onChangeStudyFormat('flashcards')}
                aria-label={t(lang, 'studyFlashcards')}
              >
                <BookOpen size={14} />
              </button>
              <button
                type="button"
                className={`chip-btn ${studyFormat === 'quiz' ? 'active' : ''}`}
                style={studyFormat === 'quiz' ? { background: 'var(--primary-soft)', color: 'var(--primary)', borderColor: 'var(--primary)' } : undefined}
                onClick={() => onChangeStudyFormat('quiz')}
                aria-label={t(lang, 'quizModeTitle')}
              >
                <ListChecks size={14} />
              </button>
            </div>
          </div>

          {studyFormat === 'flashcards' ? (
            <FlashcardSession
              key={`fc-${activeMilestone?.id ?? studyMode}`}
              mode={studyMode}
              wordIds={activeMilestone?.wordIds}
              sessionTitle={milestoneTitle}
              onExit={onBackHome}
            />
          ) : (
            <WordQuizSession
              key={`qz-${activeMilestone?.id ?? studyMode}`}
              mode={studyMode}
              wordIds={activeMilestone?.wordIds}
              sessionTitle={milestoneTitle}
              onExit={onBackHome}
            />
          )}
        </>
      )}

      {subTab === 'browse' && <WordBrowser />}
      {subTab === 'placement' && <PlacementQuiz onDone={onBackHome} />}
    </>
  );
}
