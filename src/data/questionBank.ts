import grammarQuestions from '../../content/questions/grammar.json';
import listeningData from '../../content/questions/listening.json';
import rcData from '../../content/questions/rc.json';
import rsQuestions from '../../content/questions/rs.json';
import scQuestions from '../../content/questions/sc.json';
import wordformQuestions from '../../content/questions/wordform.json';
import writingPrompts from '../../content/writing/prompts.json';
import type { Question, ReadingPassage, WritingPrompt } from '../types';

interface PassageBundle {
  passages: ReadingPassage[];
  questions: Question[];
}

const rcBundle = rcData as PassageBundle;
const listenBundle = listeningData as PassageBundle;

export const SC_QUESTIONS: Question[] = scQuestions as Question[];
export const RS_QUESTIONS: Question[] = rsQuestions as Question[];
export const RC_PASSAGES: ReadingPassage[] = rcBundle.passages;
export const RC_QUESTIONS: Question[] = rcBundle.questions;
export const GRAMMAR_QUESTIONS: Question[] = grammarQuestions as Question[];
export const WORDFORM_QUESTIONS: Question[] = wordformQuestions as Question[];
export const LISTEN_PASSAGES: ReadingPassage[] = listenBundle.passages;
export const LISTEN_QUESTIONS: Question[] = listenBundle.questions;
export const WRITING_PROMPTS: WritingPrompt[] = writingPrompts as WritingPrompt[];

export const ALL_QUESTIONS: Question[] = [
  ...SC_QUESTIONS,
  ...RS_QUESTIONS,
  ...RC_QUESTIONS,
  ...GRAMMAR_QUESTIONS,
  ...WORDFORM_QUESTIONS,
  ...LISTEN_QUESTIONS,
];

export function getUnitScQuestions(unitId: string): Question[] {
  return SC_QUESTIONS.filter((q) => q.unitId === unitId);
}

export function getUnitRsQuestions(unitId: string): Question[] {
  return RS_QUESTIONS.filter((q) => q.unitId === unitId);
}

export function getPassageById(passageId?: string): ReadingPassage | undefined {
  if (!passageId) return undefined;
  return RC_PASSAGES.find((p) => p.id === passageId);
}

export function getPassageQuestions(passageId: string): Question[] {
  return RC_QUESTIONS.filter((q) => q.passageId === passageId);
}

export function getListeningQuestions(passageId: string): Question[] {
  return LISTEN_QUESTIONS.filter((q) => q.passageId === passageId);
}

export function getUnitRcPassage(unitId: string): { passage: ReadingPassage; questions: Question[] } | null {
  const passage = RC_PASSAGES.find((p) => p.unitId === unitId) ?? RC_PASSAGES[0];
  if (!passage) return null;
  return { passage, questions: getPassageQuestions(passage.id) };
}
