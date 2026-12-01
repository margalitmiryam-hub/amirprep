import lessonsRaw from '../../content/strategies/lessons.json';
import type { StrategyLesson } from '../types';

export const STRATEGY_LESSONS: StrategyLesson[] = (lessonsRaw as StrategyLesson[]).sort(
  (a, b) => a.order - b.order,
);

export function getStrategyById(id: string): StrategyLesson | undefined {
  return STRATEGY_LESSONS.find((s) => s.id === id);
}

export function getUnitStrategies(unitId: string): StrategyLesson[] {
  return STRATEGY_LESSONS.filter((s) => s.unitId === unitId);
}
