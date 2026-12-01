import { BookOpen, ListChecks } from 'lucide-react';
import { getUnitRcPassage, getUnitRsQuestions, getUnitScQuestions } from '../../data/questionBank';
import { getStrategyById } from '../../data/strategyBank';
import type { Milestone } from '../../engines/roadmap';
import { t } from '../../i18n/translations';
import { useAppStore } from '../../store/useAppStore';
import { ConnectorLogicGame } from '../games/ConnectorLogicGame';
import { MatchRushGame } from '../games/MatchRushGame';
import { RootBuilderGame } from '../games/RootBuilderGame';
import { SynonymSprintGame } from '../games/SynonymSprintGame';
import { PracticeSession } from '../practice/PracticeSession';
import { StrategyLessonSession } from '../strategies/StrategyLessonSession';
import { BlendedLessonSession } from './BlendedLessonSession';
import { FlashcardSession, type FlashcardMode } from './FlashcardSession';
import { PlacementQuiz } from './PlacementQuiz';
import { UnitTestSession, type UnitTestKind } from './UnitTestSession';
import { WordBrowser } from './WordBrowser';
import { WordQuizSession } from './WordQuizSession';

export type VocabSubTab = 'study' | 'browse' | 'placement';
export type StudyFormat = 'flashcards' | 'quiz';

export interface ActiveRoadmapTask {
  milestone?: Milestone;
  nextUnitId?: string;
  testOut?: {
    unitId: string;
    title: string;
    wordIds: string[];
  };
}

interface VocabHubProps {
  subTab: VocabSubTab;
  studyMode: FlashcardMode;
  studyFormat: StudyFormat;
  activeTask: ActiveRoadmapTask | null;
  onChangeSubTab: (tab: VocabSubTab) => void;
  onChangeStudyMode: (mode: FlashcardMode) => void;
  onChangeStudyFormat: (fmt: StudyFormat) => void;
  onClearTask: () => void;
  onBackHome: () => void;
}

export function VocabHub({
  subTab,
  studyMode,
  studyFormat,
  activeTask,
  onChangeSubTab,
  onChangeStudyMode,
  onChangeStudyFormat,
  onClearTask,
  onBackHome,
}: VocabHubProps) {
  const lang = useAppStore((s) => s.profile.lang);
  const recordUnitTestResult = useAppStore((s) => s.recordUnitTestResult);

  // If launched directly from a Roadmap node or Test-Out, render the unified session cleanly
  if (subTab === 'study' && activeTask) {
    if (activeTask.testOut) {
      return (
        <UnitTestSession
          key={`testout-${activeTask.testOut.unitId}`}
          unitId={activeTask.testOut.unitId}
          kind="test_out"
          title={activeTask.testOut.title}
          wordIds={activeTask.testOut.wordIds}
          onExit={() => {
            onClearTask();
            onBackHome();
          }}
        />
      );
    }

    const m = activeTask.milestone;
    if (m) {
      const title = lang === 'he' ? m.titleHe : m.titleEn;
      if (m.kind === 'lesson') {
        return (
          <BlendedLessonSession
            key={`blended-${m.id}`}
            milestoneId={m.id}
            wordIds={m.wordIds}
            sessionTitle={title}
            onExit={() => {
              onClearTask();
              onBackHome();
            }}
          />
        );
      }

      if (m.kind === 'sc_practice') {
        return (
          <PracticeSession
            key={`sc-${m.id}`}
            questions={getUnitScQuestions(m.unitId).slice(0, 8)}
            mode="roadmap"
            title={title}
            onComplete={(scorePct) => {
              void recordUnitTestResult({ unitId: m.unitId, milestoneId: m.id, kind: 'sc_practice', scorePct });
            }}
            onExit={() => {
              onClearTask();
              onBackHome();
            }}
          />
        );
      }

      if (m.kind === 'rs_practice') {
        return (
          <PracticeSession
            key={`rs-${m.id}`}
            questions={getUnitRsQuestions(m.unitId).slice(0, 6)}
            mode="roadmap"
            title={title}
            onComplete={(scorePct) => {
              void recordUnitTestResult({ unitId: m.unitId, milestoneId: m.id, kind: 'rs_practice', scorePct });
            }}
            onExit={() => {
              onClearTask();
              onBackHome();
            }}
          />
        );
      }

      if (m.kind === 'rc_practice') {
        const rcBundle = getUnitRcPassage(m.unitId);
        return (
          <PracticeSession
            key={`rc-${m.id}`}
            questions={rcBundle?.questions ?? []}
            passage={rcBundle?.passage}
            mode="roadmap"
            title={title}
            onComplete={(scorePct) => {
              void recordUnitTestResult({ unitId: m.unitId, milestoneId: m.id, kind: 'rc_practice', scorePct });
            }}
            onExit={() => {
              onClearTask();
              onBackHome();
            }}
          />
        );
      }

      if (m.kind === 'strategy') {
        const lesson = m.strategyId ? getStrategyById(m.strategyId) : undefined;
        if (lesson) {
          return (
            <StrategyLessonSession
              key={`strat-${m.id}`}
              lesson={lesson}
              onComplete={(scorePct) => {
                void useAppStore.getState().recordLessonCompletion(m.id, scorePct, scorePct === 100);
              }}
              onExit={() => {
                onClearTask();
                onBackHome();
              }}
            />
          );
        }
      }

      if (m.kind === 'game') {
        const handleGameComplete = (scorePct: number) => {
          void recordUnitTestResult({ unitId: m.unitId, milestoneId: m.id, kind: 'game', scorePct });
        };
        const handleGameExit = () => {
          onClearTask();
          onBackHome();
        };
        if (m.gameId === 'connector') {
          return <ConnectorLogicGame key={`game-${m.id}`} onComplete={handleGameComplete} onExit={handleGameExit} />;
        }
        if (m.gameId === 'synonym') {
          return <SynonymSprintGame key={`game-${m.id}`} onComplete={handleGameComplete} onExit={handleGameExit} />;
        }
        if (m.gameId === 'root') {
          return <RootBuilderGame key={`game-${m.id}`} onComplete={handleGameComplete} onExit={handleGameExit} />;
        }
        return <MatchRushGame key={`game-${m.id}`} onComplete={handleGameComplete} onExit={handleGameExit} />;
      }

      return (
        <UnitTestSession
          key={`test-${m.id}`}
          unitId={m.unitId}
          milestoneId={m.id}
          nextUnitId={activeTask.nextUnitId}
          kind={m.kind as UnitTestKind}
          title={title}
          wordIds={m.wordIds}
          onExit={() => {
            onClearTask();
            onBackHome();
          }}
        />
      );
    }
  }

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
                  className={`filter-chip ${studyMode === m.id ? 'active' : ''}`}
                  onClick={() => onChangeStudyMode(m.id)}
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
            <FlashcardSession key={`fc-${studyMode}`} mode={studyMode} onExit={onBackHome} />
          ) : (
            <WordQuizSession key={`qz-${studyMode}`} mode={studyMode} onExit={onBackHome} />
          )}
        </>
      )}

      {subTab === 'browse' && <WordBrowser />}
      {subTab === 'placement' && <PlacementQuiz onDone={onBackHome} />}
    </>
  );
}
