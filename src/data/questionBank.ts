import scQuestions from '../../content/questions/sc.json';
import type { Question } from '../types';

export const SC_QUESTIONS: Question[] = scQuestions as Question[];

export function getUnitScQuestions(unitId: string): Question[] {
  return SC_QUESTIONS.filter((q) => q.unitId === unitId);
}
