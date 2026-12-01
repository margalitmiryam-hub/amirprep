import { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, PenLine, Volume2 } from 'lucide-react';
import { WRITING_PROMPTS } from '../../data/questionBank';
import { db, queueSync, todayKey } from '../../db/schema';
import { computeStreak } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { WritingPrompt } from '../../types';

interface WritingPracticeSessionProps {
  onExit: () => void;
}

const DRAFT_STORAGE_KEY = 'amirprep_writing_drafts_v1';

function loadDrafts(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(DRAFT_STORAGE_KEY) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function saveDraft(id: string, text: string) {
  const all = loadDrafts();
  all[id] = text;
  localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(all));
}

const RUBRIC_ITEMS = [
  { he: 'עניתי ישירות על השאלה והבעתי עמדה ברורה במשפט הפתיחה', en: 'Answered the prompt directly with a clear opening stance' },
  { he: 'השתמשתי ב-2+ מילות קישור אקדמיות (Although / However / Consequently)', en: 'Used 2+ academic connectors (Although / However / Consequently)' },
  { he: 'הבאתי לפחות נימוק או דוגמה קונקרטית אחת', en: 'Included at least one concrete reason or example' },
  { he: 'עמדתי בטווח של 80–120 מילים', en: 'Stayed within the 80–120 word target range' },
  { he: 'בדקתי זמנים, אותיות גדולות וסימני פיסוק', en: 'Checked verb tenses, capitalization, and punctuation' },
];

export function WritingPracticeSession({ onExit }: WritingPracticeSessionProps) {
  const { profile, refreshFromDb } = useAppStore();
  const lang = profile.lang;

  const [activePrompt, setActivePrompt] = useState<WritingPrompt | null>(null);
  const [draft, setDraft] = useState('');
  const [checked, setChecked] = useState<boolean[]>([false, false, false, false, false]);
  const [showModel, setShowModel] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const openPrompt = (p: WritingPrompt) => {
    const all = loadDrafts();
    setActivePrompt(p);
    setDraft(all[p.id] ?? '');
    setChecked([false, false, false, false, false]);
    setShowModel(false);
    setSavedBanner(false);
  };

  const handleComplete = async () => {
    if (!activePrompt) return;
    saveDraft(activePrompt.id, draft);
    const now = Date.now();
    const today = todayKey();
    const xpEarned = 20;
    const existingLog = await db.dailyLogs.get(today);
    const nextLog = {
      date: today,
      reviews: (existingLog?.reviews ?? 0) + 1,
      newLearned: existingLog?.newLearned ?? 0,
      xp: (existingLog?.xp ?? 0) + xpEarned,
      updatedAt: now,
    };
    const nextStreak = computeStreak(profile.lastStudyDate, profile.streak, today);
    const nextProfile = {
      ...profile,
      xp: profile.xp + xpEarned,
      streak: nextStreak,
      lastStudyDate: today,
      updatedAt: now,
    };
    await db.transaction('rw', [db.dailyLogs, db.profile, db.pendingSync], async () => {
      await db.dailyLogs.put(nextLog);
      await db.profile.put(nextProfile);
      await queueSync('dailyLogs', today, now);
      await queueSync('profile', 'default', now);
    });
    await refreshFromDb();
    setSavedBanner(true);
  };

  if (!activePrompt) {
    const saved = loadDrafts();
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <section className="hero-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <h1 className="hero-title">{t(lang, 'pilotWritingTitle')}</h1>
              <p className="muted" style={{ margin: 0 }}>{t(lang, 'pilotWritingDesc')}</p>
            </div>
            <button type="button" className="chip-btn" onClick={onExit}>
              {t(lang, 'backToHome')}
            </button>
          </div>
        </section>

        <section className="action-stack">
          {WRITING_PROMPTS.map((p, idx) => {
            const words = (saved[p.id] ?? '').trim().split(/\s+/).filter(Boolean).length;
            return (
              <button key={p.id} type="button" className="action-card" onClick={() => openPrompt(p)}>
                <div className="action-left">
                  <div
                    className="action-icon"
                    style={
                      words >= 70
                        ? { background: 'var(--green-soft)', color: 'var(--green)' }
                        : { background: 'var(--primary-soft)', color: 'var(--primary)' }
                    }
                  >
                    {words >= 70 ? <CheckCircle2 size={20} /> : <PenLine size={20} />}
                  </div>
                  <div style={{ textAlign: 'start' }}>
                    <div className="action-title en-text">#{idx + 1} · {p.topic}</div>
                    <div className="muted" style={{ fontSize: '0.8rem' }}>
                      {lang === 'he' ? p.promptHe.slice(0, 72) : p.promptEn.slice(0, 72)}…
                    </div>
                  </div>
                </div>
                <span className="pill en-text">{words > 0 ? `${words}w` : '80–120w'}</span>
              </button>
            );
          })}
        </section>
      </div>
    );
  }

  const wordCount = draft.trim().split(/\s+/).filter(Boolean).length;
  const inRange = wordCount >= 80 && wordCount <= 120;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="badge-level en-text">{activePrompt.topic}</span>
          <button type="button" className="chip-btn" onClick={() => setActivePrompt(null)}>
            {lang === 'he' ? 'כל המטלות' : 'All Prompts'}
          </button>
        </div>
        <div className="en-text" dir="ltr" style={{ fontWeight: 600, fontSize: '0.95rem', lineHeight: 1.5 }}>
          {activePrompt.promptEn}
        </div>
        <div className="muted" style={{ fontSize: '0.84rem', lineHeight: 1.45 }}>
          {activePrompt.promptHe}
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: '0.8rem' }} className="muted">{t(lang, 'writingConnectorsTip')}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} dir="ltr">
          {activePrompt.connectors.map((c) => (
            <button
              key={c}
              type="button"
              className="chip-btn en-text"
              style={{ fontSize: '0.8rem' }}
              onClick={() => {
                const next = draft.length > 0 && !draft.endsWith(' ') ? `${draft} ${c} ` : `${draft}${c} `;
                setDraft(next);
                saveDraft(activePrompt.id, next);
              }}
            >
              + {c}
            </button>
          ))}
        </div>

        <textarea
          dir="ltr"
          className="en-text"
          rows={7}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            saveDraft(activePrompt.id, e.target.value);
            setSavedBanner(false);
          }}
          placeholder="Write your 80–120 word response in English here..."
          style={{
            width: '100%',
            padding: '10px 12px',
            borderRadius: 10,
            border: '1.5px solid var(--border)',
            background: 'var(--bg-soft)',
            color: 'var(--text)',
            fontSize: '0.94rem',
            lineHeight: 1.55,
            resize: 'vertical',
            boxSizing: 'border-box',
          }}
        />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem' }}>
          <span className="muted">{t(lang, 'writingTargetRange')}</span>
          <span
            className="en-text"
            style={{
              fontWeight: 700,
              color: inRange ? 'var(--green)' : wordCount > 120 ? 'var(--amber)' : 'var(--muted)',
            }}
          >
            {wordCount} {t(lang, 'writingWordCount')}
          </span>
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: '0.94rem' }}>{t(lang, 'writingRubricTitle')}</h2>
        {RUBRIC_ITEMS.map((item, i) => (
          <label
            key={i}
            style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem', cursor: 'pointer' }}
          >
            <input
              type="checkbox"
              checked={checked[i]}
              onChange={() => setChecked((prev) => prev.map((v, idx) => (idx === i ? !v : v)))}
            />
            <span>{item[lang]}</span>
          </label>
        ))}

        <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-primary"
            style={{ flex: 1 }}
            disabled={wordCount < 20}
            onClick={() => void handleComplete()}
          >
            {t(lang, 'writingSaveComplete')}
          </button>
          <button type="button" className="chip-btn" onClick={() => setShowModel((s) => !s)}>
            {showModel ? <EyeOff size={15} /> : <Eye size={15} />}
            <span>{showModel ? t(lang, 'writingHideModel') : t(lang, 'writingShowModel')}</span>
          </button>
        </div>

        {savedBanner && (
          <div style={{ color: 'var(--green)', fontWeight: 700, fontSize: '0.86rem' }}>
            ✓ {lang === 'he' ? 'הטיוטה נשמרה! +20 XP נוספו להיום' : 'Draft saved! +20 XP earned today'}
          </div>
        )}

        {showModel && (
          <div
            dir="ltr"
            className="en-text"
            style={{ background: 'var(--bg-soft)', borderRadius: 10, padding: '10px 12px', fontSize: '0.88rem', lineHeight: 1.55 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <strong>Model Answer</strong>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 30, height: 30 }}
                onClick={() => speakEnglish(activePrompt.modelAnswer, profile.ttsRate)}
                aria-label="Listen"
              >
                <Volume2 size={15} />
              </button>
            </div>
            {activePrompt.modelAnswer}
          </div>
        )}
      </section>
    </div>
  );
}
