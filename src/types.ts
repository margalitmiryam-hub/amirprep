export type PartOfSpeech = 'n' | 'v' | 'adj' | 'adv' | 'conn' | 'phr';

export interface Word {
  id: string;
  en: string;
  he: string;
  pos: PartOfSpeech;
  level: 1 | 2 | 3 | 4 | 5;
  example: string;
  exampleHe?: string;
  root?: string;
  synonyms?: string[];
  antonyms?: string[];
  note?: string;
  tags: string[];
  isCustom?: boolean;
}

export type SrsGrade = 0 | 1 | 2 | 3; // 0=Again, 1=Hard, 2=Good, 3=Easy

export interface SrsCard {
  wordId: string;
  ease: number;
  interval: number; // days
  reps: number;
  due: number; // epoch ms
  lapses: number;
  inMyWords?: boolean;
  known?: boolean; // pre-marked from placement quiz
  updatedAt: number;
}

export interface DailyLog {
  date: string; // YYYY-MM-DD
  reviews: number;
  newLearned: number;
  xp: number;
  updatedAt: number;
}

export interface FlaggedItem {
  id: string;
  itemId: string;
  itemType: 'word' | 'question';
  note: string;
  createdAt: number;
}

export type AppLang = 'he' | 'en';
export type AppTheme = 'light' | 'dark';

export interface UnitProgress {
  unitId: string;
  preTestScore: number | null; // 0-100
  midTestScore: number | null; // 0-100
  scPracticeScore?: number | null; // 0-100
  rsPracticeScore?: number | null; // 0-100
  rcPracticeScore?: number | null; // 0-100
  gameScore?: number | null; // 0-100
  unlockExamScore: number | null; // 0-100
  unlocked: boolean;
  goldCrown: boolean;
  updatedAt: number;
}

export interface LessonRecord {
  completed: boolean;
  score: number;
  crowned: boolean;
  updatedAt: number;
}

export interface UserProfile {
  id: 'default';
  lang: AppLang;
  theme: AppTheme;
  dailyNewGoal: number;
  dailyReviewGoal: number;
  ttsRate: number;
  xp: number;
  streak: number;
  lastStudyDate: string | null;
  placementDone: boolean;
  placementLevel: number | null;
  unitProgress?: Record<string, UnitProgress>;
  lessonProgress?: Record<string, LessonRecord>;
  crownedMilestones?: string[];
  updatedAt: number;
}

export interface BackupPayload {
  version: 1;
  exportedAt: number;
  profile: UserProfile | null;
  cards: SrsCard[];
  customWords: Word[];
  dailyLogs: DailyLog[];
  flags: FlaggedItem[];
}

export type QType = 'SC' | 'RS' | 'RC' | 'GRAMMAR' | 'WORDFORM' | 'LISTEN';

export interface Question {
  id: string;
  type: QType;
  unitId: string;
  difficulty: number;
  stem: string;
  passageId?: string;
  options: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;
  explanation: { he: string; en: string };
  skill: string[];
  wordIds?: string[];
}

export interface QuestionAttempt {
  id: string;
  qid: string;
  type: QType;
  correct: boolean;
  ms: number;
  at: number;
  mode: 'learn' | 'timed' | 'roadmap';
}

export interface PracticeMistake {
  qid: string;
  type: QType;
  wrongCount: number;
  lastWrongAt: number;
}

export interface ReadingPassage {
  id: string;
  unitId: string;
  title: string;
  topic: string;
  difficulty: number;
  paragraphs: string[];
}

