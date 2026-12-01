import { useRef, useState } from 'react';
import {
  Bug,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  ImagePlus,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  Send,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import { t } from '../../i18n/translations';
import { decryptJson, encryptJson, isEncryptedEnvelope } from '../../services/crypto';
import { saveFirebaseConfig, type FirebaseWebConfig } from '../../services/firebase';
import {
  buildBugIssueUrl,
  buildFlagsIssueUrl,
  compressImageToJpegBase64,
  deleteIssueDraft,
  getGitHubToken,
  getIssueDrafts,
  saveGitHubToken,
  saveIssueDraft,
  submitIssueViaApi,
  type IssueKind,
  type OfflineIssueDraft,
} from '../../services/githubIssues';
import { useAppStore } from '../../store/useAppStore';
import type { BackupPayload } from '../../types';
import { ProgressDashboard } from '../progress/ProgressDashboard';

export function ProfileView() {
  const {
    profile,
    flags,
    user,
    syncStatus,
    firebaseReady,
    updateProfile,
    signIn,
    signOut,
    triggerSync,
    exportBackup,
    importBackup,
    resetAll,
  } = useAppStore();
  const lang = profile.lang;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [fbModalOpen, setFbModalOpen] = useState(false);
  const [fbJson, setFbJson] = useState('');
  const [authErr, setAuthErr] = useState<string | null>(null);

  // 1-tap GitHub reporting state
  const [ghToken, setGhToken] = useState<string | null>(() => getGitHubToken());
  const [ghModalOpen, setGhModalOpen] = useState(false);
  const [ghTokenInput, setGhTokenInput] = useState('');
  const [drafts, setDrafts] = useState<OfflineIssueDraft[]>(() => getIssueDrafts());

  const [bugModalOpen, setBugModalOpen] = useState(false);
  const [bugKind, setBugKind] = useState<IssueKind>('bug');
  const [bugTitle, setBugTitle] = useState('');
  const [bugDetails, setBugDetails] = useState('');
  const [bugImage, setBugImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [bugSubmitting, setBugSubmitting] = useState(false);
  const [bugFeedback, setBugFeedback] = useState<string | null>(null);

  const flashFeedback = (msg: string) => {
    setBugFeedback(msg);
    setTimeout(() => setBugFeedback(null), 5000);
  };

  const handleExport = async () => {
    const payload = await exportBackup();
    const pass = backupPassphrase.trim();
    let outObj: unknown = payload;
    let suffix = '';
    if (pass.length > 0) {
      if (pass.length < 4) {
        setStatusMsg(t(lang, 'encryptPassphrasePlaceholder'));
        setTimeout(() => setStatusMsg(null), 3000);
        return;
      }
      outObj = await encryptJson(payload, pass);
      suffix = '-encrypted';
    }
    const blob = new Blob([JSON.stringify(outObj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amirprep-backup${suffix}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    if (pass) setBackupPassphrase('');
  };

  const handleImport = async (file: File) => {
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      let payload: BackupPayload;
      if (isEncryptedEnvelope(parsed)) {
        const pass = window.prompt(t(lang, 'enterDecryptPassphrase'));
        if (!pass) return;
        try {
          payload = await decryptJson<BackupPayload>(parsed, pass);
        } catch {
          setStatusMsg(t(lang, 'decryptFailed'));
          setTimeout(() => setStatusMsg(null), 4000);
          return;
        }
      } else {
        payload = parsed as BackupPayload;
      }
      await importBackup(payload);
      setStatusMsg(t(lang, 'backupImported'));
    } catch {
      setStatusMsg(t(lang, 'backupError'));
    }
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const handleShareBug = async () => {
    const reportText = [
      `AmirPrep [${bugKind.toUpperCase()}]: ${bugTitle.trim() || '(no title)'}`,
      bugDetails.trim(),
      `---`,
      `Lang: ${lang} | Theme: ${profile.theme} | Screen: ${window.innerWidth}x${window.innerHeight}`,
    ]
      .filter(Boolean)
      .join('\n');

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: `AmirPrep ${bugKind}`, text: reportText });
        setBugModalOpen(false);
        return;
      } catch {
        // User canceled or share unavailable -> fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(reportText);
      flashFeedback(t(lang, 'shareReportCopied'));
      setBugModalOpen(false);
    } catch {
      window.open(`mailto:?subject=${encodeURIComponent(`AmirPrep ${bugKind}`)}&body=${encodeURIComponent(reportText)}`);
    }
  };

  const handleSafeSignOut = async () => {
    await signOut();
    if (window.confirm(t(lang, 'signOutClearPrompt'))) {
      await resetAll();
    }
  };

  const handleSaveFirebase = () => {
    try {
      const parsed = JSON.parse(fbJson) as Partial<FirebaseWebConfig>;
      if (!parsed.apiKey || !parsed.projectId || !parsed.authDomain) {
        throw new Error('Missing required fields');
      }
      saveFirebaseConfig(parsed as FirebaseWebConfig);
      window.location.reload();
    } catch {
      setAuthErr('Invalid JSON config. Required: apiKey, authDomain, projectId, appId.');
    }
  };

  const handleSignIn = async () => {
    setAuthErr(null);
    try {
      await signIn();
    } catch (e) {
      setAuthErr((e as Error).message || 'Sign-in failed');
    }
  };

  const handleSubmitBug = async () => {
    setBugSubmitting(true);
    try {
      let imageBase64: string | undefined;
      if (bugImage) {
        imageBase64 = await compressImageToJpegBase64(bugImage.file);
      }

      if (ghToken) {
        if (!navigator.onLine) {
          const next = saveIssueDraft({
            id: `draft_${Date.now()}`,
            kind: bugKind,
            title: bugTitle,
            details: bugDetails,
            imageBase64,
            createdAt: Date.now(),
          });
          setDrafts(next);
          flashFeedback(t(lang, 'savedOfflineDraft'));
        } else {
          const created = await submitIssueViaApi(
            {
              kind: bugKind,
              title: bugTitle,
              details: bugDetails,
              lang,
              theme: profile.theme,
              screen: `${window.innerWidth}x${window.innerHeight}`,
              userAgent: navigator.userAgent,
              imageBase64,
            },
            ghToken,
          );
          flashFeedback(t(lang, 'issueSubmitted', { num: created.number }));
        }
      } else {
        if (bugImage && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
          try {
            await navigator.clipboard.write([
              new ClipboardItem({ [bugImage.file.type || 'image/png']: bugImage.file }),
            ]);
          } catch {
            // Clipboard image write may be restricted; fallback still works
          }
        }
        const url = buildBugIssueUrl({
          kind: bugKind,
          title: bugTitle,
          details: bugDetails,
          lang,
          theme: profile.theme,
          screen: `${window.innerWidth}x${window.innerHeight}`,
          userAgent: navigator.userAgent,
          hasScreenshot: Boolean(bugImage),
        });
        window.open(url, '_blank', 'noopener,noreferrer');
      }

      if (bugImage) URL.revokeObjectURL(bugImage.previewUrl);
      setBugImage(null);
      setBugTitle('');
      setBugDetails('');
      setBugModalOpen(false);
    } catch (err) {
      // Save as offline draft on network/API failure so nothing is lost
      let imageBase64: string | undefined;
      if (bugImage) {
        try {
          imageBase64 = await compressImageToJpegBase64(bugImage.file);
        } catch {
          imageBase64 = undefined;
        }
      }
      const next = saveIssueDraft({
        id: `draft_${Date.now()}`,
        kind: bugKind,
        title: bugTitle,
        details: bugDetails,
        imageBase64,
        createdAt: Date.now(),
      });
      setDrafts(next);
      flashFeedback(`${(err as Error).message} — ${t(lang, 'savedOfflineDraft')}`);
      setBugModalOpen(false);
    } finally {
      setBugSubmitting(false);
    }
  };

  const handleSendDraft = async (draft: OfflineIssueDraft) => {
    if (!ghToken) {
      setGhModalOpen(true);
      return;
    }
    try {
      const created = await submitIssueViaApi(
        {
          kind: draft.kind,
          title: draft.title,
          details: draft.details,
          lang,
          theme: profile.theme,
          screen: `${window.innerWidth}x${window.innerHeight}`,
          userAgent: navigator.userAgent,
          imageBase64: draft.imageBase64,
        },
        ghToken,
      );
      setDrafts(deleteIssueDraft(draft.id));
      flashFeedback(t(lang, 'issueSubmitted', { num: created.number }));
    } catch (err) {
      flashFeedback((err as Error).message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h1 className="hero-title" style={{ margin: 0 }}>{t(lang, 'settingsTitle')}</h1>

      {bugFeedback && (
        <div
          className="card"
          style={{
            background: 'var(--green-soft)',
            borderColor: 'var(--green)',
            color: 'var(--green)',
            fontWeight: 600,
            fontSize: '0.88rem',
          }}
        >
          {bugFeedback}
        </div>
      )}

      <ProgressDashboard />

      <section className="card">
        <div className="setting-row">
          <span>{t(lang, 'languageLabel')}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`filter-chip ${lang === 'he' ? 'active' : ''}`}
              onClick={() => void updateProfile({ lang: 'he' })}
            >
              עברית
            </button>
            <button
              type="button"
              className={`filter-chip ${lang === 'en' ? 'active' : ''}`}
              onClick={() => void updateProfile({ lang: 'en' })}
            >
              English
            </button>
          </div>
        </div>

        <div className="setting-row">
          <span>{t(lang, 'themeLabel')}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className={`filter-chip ${profile.theme === 'light' ? 'active' : ''}`}
              onClick={() => void updateProfile({ theme: 'light' })}
            >
              {t(lang, 'themeLight')}
            </button>
            <button
              type="button"
              className={`filter-chip ${profile.theme === 'dark' ? 'active' : ''}`}
              onClick={() => void updateProfile({ theme: 'dark' })}
            >
              {t(lang, 'themeDark')}
            </button>
          </div>
        </div>

        <div className="setting-row">
          <span>{t(lang, 'dailyGoalLabel')}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            {[10, 15, 20, 30].map((n) => (
              <button
                key={n}
                type="button"
                className={`filter-chip ${profile.dailyNewGoal === n ? 'active' : ''}`}
                onClick={() => void updateProfile({ dailyNewGoal: n })}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="setting-row">
          <span>{t(lang, 'ttsSpeedLabel')}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            {[0.8, 0.95, 1.15].map((r) => (
              <button
                key={r}
                type="button"
                className={`filter-chip ${profile.ttsRate === r ? 'active' : ''}`}
                onClick={() => void updateProfile({ ttsRate: r })}
              >
                {r}x
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong>{t(lang, 'connectGhTitle')}</strong>
          <KeyRound size={18} color={ghToken ? 'var(--green)' : 'var(--text-muted)'} />
        </div>
        <div className="muted" style={{ fontSize: '0.84rem' }}>
          {ghToken ? t(lang, 'ghConnected') : t(lang, 'ghNotConnected')}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            id="btn-report-bug"
            type="button"
            className="btn btn-primary"
            onClick={() => setBugModalOpen(true)}
          >
            <Bug size={16} />
            {t(lang, 'reportBugBtn')}
          </button>
        </div>
      </section>

      {drafts.length > 0 && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong>
            {t(lang, 'offlineDraftsTitle')} ({drafts.length})
          </strong>
          {drafts.map((d) => (
            <div
              key={d.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                borderBottom: '1px solid var(--border)',
                paddingBottom: 6,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{d.title || d.kind}</div>
                <div className="muted" style={{ fontSize: '0.78rem' }}>{d.details.slice(0, 60)}</div>
              </div>
              <button type="button" className="chip-btn" onClick={() => void handleSendDraft(d)}>
                <Send size={13} />
                {t(lang, 'sendDraft')}
              </button>
            </div>
          ))}
        </section>
      )}

      {firebaseReady && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong>{t(lang, 'cloudSyncTitle')}</strong>
            {user ? <Cloud size={18} color="var(--green)" /> : <CloudOff size={18} color="var(--text-muted)" />}
          </div>

          <div className="muted" style={{ fontSize: '0.86rem' }}>
            {user ? (
              <>
                {t(lang, 'syncConnected')} <span className="en-text">{user.email}</span> ·{' '}
                {syncStatus === 'syncing'
                  ? t(lang, 'syncStatusSyncing')
                  : syncStatus === 'error'
                    ? t(lang, 'syncStatusError')
                    : t(lang, 'syncStatusSynced')}
              </>
            ) : (
              t(lang, 'syncStatusLocal')
            )}
          </div>

          {authErr && <div style={{ color: 'var(--red)', fontSize: '0.84rem' }}>{authErr}</div>}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {user ? (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => void triggerSync()}>
                  <RefreshCw size={16} />
                  {t(lang, 'syncNow')}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => void handleSafeSignOut()}>
                  <LogOut size={16} />
                  {t(lang, 'signOut')}
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => void handleSignIn()}>
                <LogIn size={16} />
                {t(lang, 'signInGoogle')}
              </button>
            )}
          </div>
        </section>
      )}

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong>{t(lang, 'backupTitle')}</strong>
          <Lock size={16} color="var(--primary)" />
        </div>
        <input
          type="password"
          className="field-input"
          placeholder={t(lang, 'encryptPassphrasePlaceholder')}
          value={backupPassphrase}
          onChange={(e) => setBackupPassphrase(e.target.value)}
        />
        <div className="muted" style={{ fontSize: '0.78rem', marginTop: -4 }}>
          {t(lang, 'encryptBackupHint')}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={() => void handleExport()}>
            <Download size={16} />
            {t(lang, 'exportBackup')}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} />
            {t(lang, 'importBackup')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImport(f);
            }}
          />
        </div>
        {statusMsg && <div style={{ fontSize: '0.86rem', color: 'var(--primary)' }}>{statusMsg}</div>}
      </section>

      {/* Collapsed Advanced / Developer Settings */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button
          type="button"
          onClick={() => setShowAdvanced((s) => !s)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'none',
            border: 'none',
            padding: 0,
            color: 'var(--text)',
            fontWeight: 700,
            fontSize: '0.9rem',
            cursor: 'pointer',
          }}
        >
          <span>{t(lang, 'advancedDevToggle')}</span>
          {showAdvanced ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        {showAdvanced && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
            {ghToken ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  saveGitHubToken(null);
                  setGhToken(null);
                }}
              >
                <KeyRound size={15} />
                {t(lang, 'disconnect')} (GitHub)
              </button>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={() => setGhModalOpen(true)}>
                <KeyRound size={15} />
                {t(lang, 'connectGhBtn')}
              </button>
            )}

            {!firebaseReady && (
              <button type="button" className="btn btn-secondary" onClick={() => setFbModalOpen(true)}>
                <Cloud size={15} />
                {t(lang, 'configureFirebase')}
              </button>
            )}
          </div>
        )}
      </section>

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <strong>
            {t(lang, 'flaggedTitle')} ({flags.length})
          </strong>
          {flags.length > 0 && (
            <button
              type="button"
              className="chip-btn"
              onClick={() => window.open(buildFlagsIssueUrl(flags, lang), '_blank', 'noopener,noreferrer')}
            >
              <ExternalLink size={14} />
              {t(lang, 'sendFlagsToGithub')}
            </button>
          )}
        </div>
        {flags.length === 0 ? (
          <span className="muted" style={{ fontSize: '0.86rem' }}>{t(lang, 'noFlags')}</span>
        ) : (
          flags.slice(0, 10).map((f) => (
            <div key={f.id} style={{ fontSize: '0.85rem', borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
              <span className="en-text" style={{ fontWeight: 600 }}>{f.itemId}</span>
              {f.note && <span className="muted"> — {f.note}</span>}
            </div>
          ))
        )}
      </section>

      <button
        type="button"
        className="btn btn-danger"
        onClick={() => {
          if (window.confirm(t(lang, 'resetConfirm'))) {
            void resetAll();
          }
        }}
      >
        <Trash2 size={16} />
        {t(lang, 'resetProgress')}
      </button>

      {bugModalOpen && (
        <div className="modal-backdrop" onClick={() => !bugSubmitting && setBugModalOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>{t(lang, 'reportBugTitle')}</h3>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`filter-chip ${bugKind === 'bug' ? 'active' : ''}`}
                onClick={() => setBugKind('bug')}
              >
                🐛 {t(lang, 'kindBug')}
              </button>
              <button
                type="button"
                className={`filter-chip ${bugKind === 'enhancement' ? 'active' : ''}`}
                onClick={() => setBugKind('enhancement')}
              >
                ✨ {t(lang, 'kindFeature')}
              </button>
            </div>
            <input
              className="field-input"
              placeholder={t(lang, 'reportBugSummaryPlaceholder')}
              value={bugTitle}
              onChange={(e) => setBugTitle(e.target.value)}
            />
            <textarea
              className="field-input"
              rows={4}
              placeholder={t(lang, 'reportBugDetailsPlaceholder')}
              value={bugDetails}
              onChange={(e) => setBugDetails(e.target.value)}
            />
            <input
              ref={screenshotInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (bugImage) URL.revokeObjectURL(bugImage.previewUrl);
                setBugImage({ file, previewUrl: URL.createObjectURL(file) });
              }}
            />
            {bugImage ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <img
                  src={bugImage.previewUrl}
                  alt="Screenshot preview"
                  style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="en-text" style={{ fontSize: '0.82rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {bugImage.file.name}
                  </div>
                  {!ghToken && <div className="muted" style={{ fontSize: '0.76rem' }}>{t(lang, 'screenshotHint')}</div>}
                </div>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => {
                    URL.revokeObjectURL(bugImage.previewUrl);
                    setBugImage(null);
                  }}
                >
                  {t(lang, 'removeScreenshot')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ justifyContent: 'flex-start' }}
                onClick={() => screenshotInputRef.current?.click()}
              >
                <ImagePlus size={16} />
                {t(lang, 'attachScreenshot')}
              </button>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={bugSubmitting}
                onClick={() => setBugModalOpen(false)}
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={bugSubmitting}
                onClick={() => void handleShareBug()}
              >
                <Share2 size={15} />
                {t(lang, 'shareReportBtn')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={bugSubmitting}
                onClick={() => void handleSubmitBug()}
              >
                {ghToken ? <Send size={15} /> : <ExternalLink size={15} />}
                {bugSubmitting
                  ? t(lang, 'submitting')
                  : ghToken
                    ? t(lang, 'submitSilently')
                    : t(lang, 'openGithubIssue')}
              </button>
            </div>
          </div>
        </div>
      )}

      {ghModalOpen && (
        <div className="modal-backdrop" onClick={() => setGhModalOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>{t(lang, 'connectGhTitle')}</h3>
            <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
              {t(lang, 'ghTokenPlaceholder')}
            </p>
            <input
              type="password"
              className="field-input en-text"
              placeholder="github_pat_..."
              value={ghTokenInput}
              onChange={(e) => setGhTokenInput(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setGhModalOpen(false)}>
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!ghTokenInput.trim()}
                onClick={() => {
                  saveGitHubToken(ghTokenInput);
                  setGhToken(ghTokenInput.trim());
                  setGhTokenInput('');
                  setGhModalOpen(false);
                }}
              >
                {t(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {fbModalOpen && (
        <div className="modal-backdrop" onClick={() => setFbModalOpen(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>{t(lang, 'firebaseModalTitle')}</h3>
            <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>{t(lang, 'firebaseModalDesc')}</p>
            <textarea
              className="field-input en-text"
              rows={7}
              placeholder={'{\n  "apiKey": "...",\n  "authDomain": "...",\n  "projectId": "...",\n  "appId": "..."\n}'}
              value={fbJson}
              onChange={(e) => setFbJson(e.target.value)}
            />
            {authErr && <div style={{ color: 'var(--red)', fontSize: '0.82rem' }}>{authErr}</div>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setFbModalOpen(false)}>
                {t(lang, 'cancel')}
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSaveFirebase}>
                {t(lang, 'save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
