import { useMemo, useState } from 'react';
import { Plus, Star, Volume2 } from 'lucide-react';
import { cardStatus } from '../../engines/srs';
import { t } from '../../i18n/translations';
import { speakEnglish } from '../../services/tts';
import { useAppStore } from '../../store/useAppStore';

export function WordBrowser() {
  const { profile, cards, allWords, toggleMyWord, addCustomWord } = useAppStore();
  const lang = profile.lang;

  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<number>(0); // 0 = all
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'learning' | 'mastered'>('all');
  const [visibleCount, setVisibleCount] = useState(40);
  const [addOpen, setAddOpen] = useState(false);
  const [newEn, setNewEn] = useState('');
  const [newHe, setNewHe] = useState('');
  const [newEx, setNewEx] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allWords.filter((w) => {
      if (levelFilter !== 0 && w.level !== levelFilter) return false;
      if (tagFilter === 'myWords' && !cards[w.id]?.inMyWords) return false;
      if (tagFilter === 'connector' && !w.tags.includes('connector')) return false;
      if (tagFilter === 'psychology' && !w.tags.includes('psychology')) return false;
      if (tagFilter === 'root' && !w.root) return false;
      if (statusFilter !== 'all' && cardStatus(cards[w.id]) !== statusFilter) return false;
      if (q && !w.en.toLowerCase().includes(q) && !w.he.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allWords, cards, query, levelFilter, tagFilter, statusFilter]);

  const handleAdd = async () => {
    if (!newEn.trim() || !newHe.trim()) return;
    await addCustomWord(newEn, newHe, newEx);
    setNewEn('');
    setNewHe('');
    setNewEx('');
    setAddOpen(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          id="word-search-input"
          type="search"
          className="search-input"
          placeholder={t(lang, 'searchPlaceholder')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setVisibleCount(40);
          }}
        />
        <button
          id="btn-add-word"
          type="button"
          className="btn btn-primary"
          style={{ flexShrink: 0, padding: '0 14px' }}
          onClick={() => setAddOpen(true)}
        >
          <Plus size={18} />
          {t(lang, 'addWordBtn')}
        </button>
      </div>

      <div className="filter-row">
        {[
          { v: 0, label: t(lang, 'allLevels') },
          { v: 1, label: t(lang, 'level1') },
          { v: 2, label: t(lang, 'level2') },
          { v: 3, label: t(lang, 'level3') },
        ].map((item) => (
          <button
            key={item.v}
            type="button"
            className={`filter-chip ${levelFilter === item.v ? 'active' : ''}`}
            onClick={() => setLevelFilter(item.v)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="filter-row">
        {[
          { v: 'all', label: t(lang, 'filterAll') },
          { v: 'connector', label: t(lang, 'filterConnectors') },
          { v: 'psychology', label: t(lang, 'filterPsychology') },
          { v: 'root', label: t(lang, 'filterRoots') },
          { v: 'myWords', label: t(lang, 'filterMyWords') },
        ].map((item) => (
          <button
            key={item.v}
            type="button"
            className={`filter-chip ${tagFilter === item.v ? 'active' : ''}`}
            onClick={() => setTagFilter(item.v)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="filter-row">
        {(['all', 'new', 'learning', 'mastered'] as const).map((st) => (
          <button
            key={st}
            type="button"
            className={`filter-chip ${statusFilter === st ? 'active' : ''}`}
            onClick={() => setStatusFilter(st)}
          >
            {t(lang, st === 'all' ? 'statusAll' : st === 'new' ? 'statusNew' : st === 'learning' ? 'statusLearning' : 'statusMastered')}
          </button>
        ))}
      </div>

      <div className="muted" style={{ fontSize: '0.82rem' }}>
        {filtered.length} {t(lang, 'ofTotal')} {allWords.length}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtered.slice(0, visibleCount).map((w) => {
          const card = cards[w.id];
          const st = cardStatus(card);
          const starred = Boolean(card?.inMyWords);
          let scheduleLabel: string | null = null;
          if (st === 'mastered') {
            scheduleLabel = t(lang, 'knownBadge');
          } else if (st === 'learning' && card) {
            const diffDays = Math.ceil((card.due - Date.now()) / (24 * 60 * 60 * 1000));
            if (diffDays <= 0) scheduleLabel = t(lang, 'dueNowLabel');
            else if (diffDays === 1) scheduleLabel = t(lang, 'dueTomorrow');
            else scheduleLabel = t(lang, 'dueInDays', { days: diffDays });
          }
          return (
            <div key={w.id} className="word-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span className={`status-dot status-${st}`} title={st} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong className="en-text" style={{ fontSize: '1rem' }}>{w.en}</strong>
                    <span className="badge-level" style={{ fontSize: '0.68rem' }}>L{w.level}</span>
                    {scheduleLabel && (
                      <span
                        className="badge-level"
                        style={{
                          fontSize: '0.66rem',
                          background: st === 'mastered' ? 'var(--green-soft)' : 'var(--amber-soft)',
                          color: st === 'mastered' ? 'var(--green)' : 'var(--amber)',
                        }}
                      >
                        {scheduleLabel}
                      </span>
                    )}
                  </div>
                  <div className="muted" style={{ fontSize: '0.88rem' }}>{w.he}</div>
                  {w.root && (
                    <div className="muted en-text" style={{ fontSize: '0.75rem', opacity: 0.85 }}>
                      {w.root}
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 34, height: 34 }}
                  aria-label={t(lang, 'listen')}
                  onClick={() => speakEnglish(w.en, profile.ttsRate)}
                >
                  <Volume2 size={16} />
                </button>
                <button
                  type="button"
                  className={`icon-btn ${starred ? 'starred' : ''}`}
                  style={{ width: 34, height: 34 }}
                  aria-label={t(lang, 'myWords')}
                  onClick={() => void toggleMyWord(w.id)}
                >
                  <Star size={16} fill={starred ? 'currentColor' : 'none'} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length > visibleCount && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setVisibleCount((c) => c + 40)}
        >
          +40 ({filtered.length - visibleCount} {t(lang, 'cardsLeft')})
        </button>
      )}

      {addOpen && (
        <div className="modal-backdrop" onClick={() => setAddOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>{t(lang, 'addWordTitle')}</h3>
            <label className="field-label">
              {t(lang, 'englishWord')}
              <input
                className="field-input en-text"
                value={newEn}
                onChange={(e) => setNewEn(e.target.value)}
                placeholder="e.g. resilient"
              />
            </label>
            <label className="field-label">
              {t(lang, 'hebrewMeaning')}
              <input
                className="field-input"
                value={newHe}
                onChange={(e) => setNewHe(e.target.value)}
                placeholder="למשל: עמיד / בעל חוסן"
              />
            </label>
            <label className="field-label">
              {t(lang, 'exampleOptional')}
              <input
                className="field-input en-text"
                value={newEx}
                onChange={(e) => setNewEx(e.target.value)}
                placeholder="Children are often surprisingly resilient."
              />
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setAddOpen(false)}>
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!newEn.trim() || !newHe.trim()}
                onClick={() => void handleAdd()}
              >
                {t(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
