import rcData from '../../content/questions/rc.json';
import rsQuestions from '../../content/questions/rs.json';
import scQuestions from '../../content/questions/sc.json';
import type { Question, ReadingPassage } from '../types';

interface RcBundle {
  passages: ReadingPassage[];
  questions: Question[];
}

const rcBundle = rcData as RcBundle;

export const SC_QUESTIONS: Question[] = scQuestions as Question[];
export const RS_QUESTIONS: Question[] = rsQuestions as Question[];
export const RC_PASSAGES: ReadingPassage[] = rcBundle.passages;
export const RC_QUESTIONS: Question[] = rcBundle.questions;
export const ALL_QUESTIONS: Question[] = [...SC_QUESTIONS, ...RS_QUESTIONS, ...RC_QUESTIONS];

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

export function getUnitRcPassage(unitId: string): { passage: ReadingPassage; questions: Question[] } | null {
  const passage = RC_PASSAGES.find((p) => p.unitId === unitId) ?? RC_PASSAGES[0];
  if (!passage) return null;
  return { passage, questions: getPassageQuestions(passage.id) };
}
