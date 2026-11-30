# AmirPrep

Bilingual (Hebrew / English) Progressive Web App for preparing for the Israeli **Amirnet** English placement exam (targeting the 134+ exemption score).

## Phase 1 (Current)
- ~800 original Amirnet-focused vocabulary words (connectors, phrasal verbs, Level 1–3 academic & psychology vocabulary, Latin/Greek roots)
- Spaced-repetition flashcards (SM-2) with English Web Speech pronunciation
- 30-word placement mini-quiz that pre-marks known words
- Searchable, filterable word bank + custom "My Words" deck
- Offline-first IndexedDB storage + optional Firebase Google Sign-In cloud sync + JSON backup export/import
- Full Hebrew (RTL) / English (LTR) and Light / Dark mode toggles

## Development
```bash
npm install
npm run validate:content
npm run test
npm run dev
```
