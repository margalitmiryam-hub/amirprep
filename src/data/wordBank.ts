import connectors from '../../content/words/connectors.json';
import level1 from '../../content/words/level1.json';
import level2 from '../../content/words/level2.json';
import level3 from '../../content/words/level3.json';
import type { Word } from '../types';

export const BUILTIN_WORDS: Word[] = [
  ...(connectors as Word[]),
  ...(level1 as Word[]),
  ...(level2 as Word[]),
  ...(level3 as Word[]),
];
