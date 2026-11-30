import rsQuestions from '../../content/questions/rs.json';
import scQuestions from '../../content/questions/sc.json';
import type { Question } from '../types';

export const SC_QUESTIONS: Question[] = scQuestions as Question[];
export const RS_QUESTIONS: Question[] = rsQuestions as Question[];
export const ALL_QUESTIONS: Question[] = [...SC_QUESTIONS, ...RS_QUESTIONS];

export function getUnitScQuestions(unitId: string): Question[] {
  return SC_QUESTIONS.filter((q) => q.unitId === unitId);
}

export function getUnitRsQuestions(unitId: string): Question[] {
  return RS_QUESTIONS.filter((q) => q.unitId === unitId);
}
