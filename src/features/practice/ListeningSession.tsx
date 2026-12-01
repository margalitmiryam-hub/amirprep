import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Headphones, Square, Volume2 } from 'lucide-react';
import { getListeningQuestions, LISTEN_PASSAGES } from '../../data/questionBank';
import { db, queueSync, todayKey } from '../../db/schema';
import { computeStreak } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { speakEnglish, stopSpeaking } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';
import type { ReadingPassage } from '../../types';

interface ListeningSessionProps {
  onExit: () => void;
}

export function ListeningSession({ onExit }: ListeningSessionProps) {
  const { profile, refreshFromDb } = useAppStore();
  const lang = profile.lang;

  const [selectedPassage, setSelectedPassage] = useState<ReadingPassage | null>(null);
  const [speed, setSpeed] = useState<0.85 | 1.0>(0.85);
  const [playing, setPlaying] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [qIdx, setQIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const togglePlay = (p: ReadingPassage) => {
    if (playing) {
      stopSpeaking();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    speakEnglish(p.paragraphs.join(' '), speed);
    // Reset playing state gently if speechSynthesis finishes
    const checkDone = window.setInterval(() => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis.speaking) {
        setPlaying(false);
        window.clearInterval(checkDone);
      }
    }, 600);
  };

  if (!selectedPassage) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <section className="hero-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <h1 className="hero-title">{t(lang, 'pilotListeningTitle')}</h1>
              <p className="muted" style={{ margin: 0 }}>{t(lang, 'pilotListeningDesc')}</p>
            </div>
            <button type="button" className="chip-btn" onClick={onExit}>
              {t(lang, 'backToHome')}
            </button>
          </div>
        </section>

        <section className="action-stack">
          {LISTEN_PASSAGES.map((p) => {
            const qs = getListeningQuestions(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className="action-card"
                onClick={() => {
                  stopSpeaking();
                  setSelectedPassage(p);
                  setQIdx(0);
                  setPicked(null);
                  setCorrectCount(0);
                  setShowTranscript(false);
                  setDone(false);
                  setPlaying(false);
                }}
              >
                <div className="action-left">
                  <div className="action-icon" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}>
                    <Headphones size={20} />
                  </div>
                  <div style={{ textAlign: 'start' }}>
                    <div className="action-title en-text">{p.title}</div>
                    <div className="muted en-text" style={{ fontSize: '0.8rem' }}>
                      {p.topic} · Level {p.difficulty}
                    </div>
                  </div>
                </div>
                <span className="pill en-text">{qs.length} Q</span>
              </button>
            );
          })}
        </section>
      </div>
    );
  }

  const questions = getListeningQuestions(selectedPassage.id);
  const currentQ = questions[qIdx];

  const handleAnswer = async (idx: number) => {
    if (picked !== null || !currentQ) return;
    setPicked(idx);
    const isRight = idx === currentQ.answer;
    if (isRight) setCorrectCount((c) => c + 1);

    const now = Date.now();
    await db.attempts.put({
      id: `att_${now}_${currentQ.id}`,
      qid: currentQ.id,
      type: 'LISTEN',
      correct: isRight,
      ms: 0,
      at: now,
      mode: 'learn',
    });
    if (!isRight) {
      const prev = await db.mistakes.get(currentQ.id);
      await db.mistakes.put({
        qid: currentQ.id,
        type: 'LISTEN',
        wrongCount: (prev?.wrongCount ?? 0) + 1,
        lastWrongAt: now,
      });
    } else {
      await db.mistakes.delete(currentQ.id);
    }
  };

  const handleNext = async () => {
    if (qIdx + 1 >= questions.length) {
      stopSpeaking();
      setPlaying(false);
      const now = Date.now();
      const today = todayKey();
      const xpEarned = 15 + correctCount * 5;
      const existingLog = await db.dailyLogs.get(today);
      const nextLog = {
        date: today,
        reviews: (existingLog?.reviews ?? 0) + questions.length,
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
      setDone(true);
    } else {
      setQIdx((i) => i + 1);
      setPicked(null);
    }
  };

  if (done) {
    const pct = Math.round((correctCount / Math.max(1, questions.length)) * 100);
    return (
      <section className="card" style={{ textAlign: 'center', padding: '26px 20px' }}>
        <CheckCircle2 size={46} color="var(--green)" style={{ marginBottom: 8 }} />
        <h2 className="en-text" style={{ margin: '0 0 6px' }}>{selectedPassage.title}</h2>
        <div className="en-text" style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--primary)' }}>
          {pct}%
        </div>
        <p className="muted" style={{ margin: '6px 0 18px' }}>
          {correctCount}/{questions.length} · +{15 + correctCount * 5} XP
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn-primary"
            style={{ flex: 1 }}
            onClick={() => setSelectedPassage(null)}
          >
            {lang === 'he' ? 'לרשימת ההרצאות' : 'All Lectures'}
          </button>
          <button type="button" className="chip-btn" onClick={onExit}>
            {t(lang, 'backToHome')}
          </button>
        </div>
      </section>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div className="en-text" style={{ fontWeight: 700, fontSize: '0.98rem' }}>{selectedPassage.title}</div>
            <div className="muted en-text" style={{ fontSize: '0.78rem' }}>{selectedPassage.topic}</div>
          </div>
          <button
            type="button"
            className="chip-btn en-text"
            onClick={() => setSpeed((s) => (s === 0.85 ? 1.0 : 0.85))}
          >
            {speed}×
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-primary"
            style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            onClick={() => togglePlay(selectedPassage)}
          >
            {playing ? <Square size={16} /> : <Volume2 size={18} />}
            <span>{playing ? t(lang, 'listenStopAudio') : t(lang, 'listenPlayAudio')}</span>
          </button>
          <button
            type="button"
            className="chip-btn"
            onClick={() => setShowTranscript((s) => !s)}
          >
            {showTranscript ? <EyeOff size={15} /> : <Eye size={15} />}
            <span>{showTranscript ? t(lang, 'listenHideTranscript') : t(lang, 'listenShowTranscript')}</span>
          </button>
        </div>

        {showTranscript && (
          <div dir="ltr" className="en-text" style={{ background: 'var(--bg-soft)', borderRadius: 10, padding: '10px 12px', fontSize: '0.86rem', lineHeight: 1.55 }}>
            {selectedPassage.paragraphs.map((para, i) => (
              <p key={i} style={{ margin: i === 0 ? '0 0 8px' : 0 }}>{para}</p>
            ))}
          </div>
        )}
      </section>

      {currentQ && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="badge-level en-text">Q {qIdx + 1} / {questions.length}</span>
            <button type="button" className="chip-btn" onClick={() => { stopSpeaking(); setSelectedPassage(null); }}>
              {lang === 'he' ? 'החלף הרצאה' : 'Switch Clip'}
            </button>
          </div>
          <div className="en-text" dir="ltr" style={{ fontWeight: 600, fontSize: '0.98rem', lineHeight: 1.5 }}>
            {currentQ.stem}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {currentQ.options.map((opt, idx) => {
              let style: React.CSSProperties = {
                textAlign: 'left',
                direction: 'ltr',
                padding: '11px 13px',
                borderRadius: 11,
                border: '1.5px solid var(--border)',
                background: 'var(--bg-soft)',
                color: 'var(--text)',
                cursor: picked === null ? 'pointer' : 'default',
              };
              if (picked !== null) {
                if (idx === currentQ.answer) {
                  style = { ...style, background: 'var(--green-soft)', borderColor: 'var(--green)', color: 'var(--green)', fontWeight: 700 };
                } else if (idx === picked) {
                  style = { ...style, background: 'var(--red-soft)', borderColor: 'var(--red)', color: 'var(--red)' };
                }
              }
              return (
                <button key={idx} type="button" className="en-text" style={style} onClick={() => void handleAnswer(idx)}>
                  {String.fromCharCode(65 + idx)}. {opt}
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <>
              <div
                style={{
                  background: picked === currentQ.answer ? 'var(--green-soft)' : 'var(--amber-soft)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  fontSize: '0.86rem',
                }}
              >
                <strong>{picked === currentQ.answer ? t(lang, 'correctExcl') : `${t(lang, 'explanationLabel')}:`} </strong>
                {currentQ.explanation[lang]}
              </div>
              <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={() => void handleNext()}>
                {qIdx + 1 >= questions.length ? t(lang, 'finishSection') : lang === 'he' ? 'לשאלה הבאה' : 'Next Question'}
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
