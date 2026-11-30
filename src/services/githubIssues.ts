import type { AppLang, AppTheme, FlaggedItem } from '../types';

const REPO_OWNER = 'margalitmiryam-hub';
const REPO_NAME = 'amirprep';
const REPO_API_BASE = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`;
const REPO_ISSUES_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/issues/new`;

const TOKEN_STORAGE_KEY = 'amirprep_gh_token_v1';
const DRAFTS_STORAGE_KEY = 'amirprep_issue_drafts_v1';

export type IssueKind = 'bug' | 'enhancement';

export interface BugReportInput {
  kind?: IssueKind;
  title: string;
  details: string;
  lang: AppLang;
  theme: AppTheme;
  screen?: string;
  userAgent?: string;
  hasScreenshot?: boolean;
  screenshotUrl?: string;
}

export interface OfflineIssueDraft {
  id: string;
  kind: IssueKind;
  title: string;
  details: string;
  imageBase64?: string;
  createdAt: number;
}

export function getGitHubToken(): string | null {
  try {
    const val = localStorage.getItem(TOKEN_STORAGE_KEY)?.trim();
    return val || null;
  } catch {
    return null;
  }
}

export function saveGitHubToken(token: string | null): void {
  if (!token || !token.trim()) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } else {
    localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
  }
}

export function getIssueDrafts(): OfflineIssueDraft[] {
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as OfflineIssueDraft[]) : [];
  } catch {
    return [];
  }
}

export function saveIssueDraft(draft: OfflineIssueDraft): OfflineIssueDraft[] {
  const next = [draft, ...getIssueDrafts()].slice(0, 10);
  localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function deleteIssueDraft(id: string): OfflineIssueDraft[] {
  const next = getIssueDrafts().filter((d) => d.id !== id);
  localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function buildIssueBody(input: BugReportInput): string {
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true);

  const lines = [
    '### Description',
    input.details.trim() || '_No details provided._',
  ];

  if (input.screenshotUrl) {
    lines.push('', '### Screenshot', `![screenshot](${input.screenshotUrl})`);
  } else if (input.hasScreenshot) {
    lines.push('', '### Screenshot', '<!-- Paste or attach your screenshot here -->');
  }

  lines.push(
    '',
    '### Environment',
    `- Type: \`${input.kind ?? 'bug'}\``,
    `- Language: \`${input.lang}\``,
    `- Theme: \`${input.theme}\``,
    `- Mode: \`${isStandalone ? 'PWA standalone' : 'Browser'}\``,
    `- Screen: \`${input.screen ?? 'unknown'}\``,
    `- Timestamp: \`${new Date().toISOString()}\``,
    `- Device: \`${input.userAgent ?? 'unknown'}\``,
  );

  return lines.join('\n');
}

export function buildBugIssueUrl(input: BugReportInput): string {
  const kind = input.kind ?? 'bug';
  const defaultTitle = kind === 'enhancement' ? 'Feature request from AmirPrep' : 'Bug report from AmirPrep';
  const title = input.title.trim() || defaultTitle;
  const params = new URLSearchParams({
    title,
    body: buildIssueBody(input),
    labels: kind,
  });
  return `${REPO_ISSUES_URL}?${params.toString()}`;
}

export function buildFlagsIssueUrl(flags: FlaggedItem[], lang: AppLang): string {
  const lines = [
    '### Flagged Vocabulary / Content Items',
    ...flags.map((f) => `- \`${f.itemId}\` (${f.itemType}): ${f.note || 'flagged without note'}`),
    '',
    `_Submitted from AmirPrep (${lang})_`,
  ];
  const params = new URLSearchParams({
    title: `Content feedback (${flags.length} item${flags.length === 1 ? '' : 's'})`,
    body: lines.join('\n'),
    labels: 'content',
  });
  return `${REPO_ISSUES_URL}?${params.toString()}`;
}

/**
 * Compresses an image File client-side via <canvas> to max 1280px JPEG (~100-180KB).
 * Returns raw base64 (without data URL prefix).
 */
export async function compressImageToJpegBase64(file: File, maxDim = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      resolve(dataUrl.replace(/^data:image\/jpeg;base64,/, ''));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };
    img.src = url;
  });
}

/**
 * 1-tap silent submission via GitHub REST API using the user's local fine-grained PAT.
 * Uploads optional JPEG screenshot to bug-reports/ or feature-requests/, then creates the Issue.
 */
export async function submitIssueViaApi(
  input: BugReportInput & { imageBase64?: string },
  token: string,
): Promise<{ number: number; htmlUrl: string }> {
  const kind: IssueKind = input.kind ?? 'bug';
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  let screenshotUrl: string | undefined;
  if (input.imageBase64) {
    const folder = kind === 'enhancement' ? 'feature-requests' : 'bug-reports';
    const filePath = `${folder}/${Date.now()}.jpg`;
    const putResp = await fetch(`${REPO_API_BASE}/contents/${filePath}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: `Add ${kind} screenshot (${filePath})`,
        content: input.imageBase64,
      }),
    });
    if (!putResp.ok) {
      throw new Error(`Screenshot upload failed (${putResp.status})`);
    }
    const putJson = (await putResp.json()) as { content?: { download_url?: string } };
    screenshotUrl =
      putJson.content?.download_url ||
      `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/main/${filePath}`;
  }

  const defaultTitle = kind === 'enhancement' ? 'Feature request from AmirPrep' : 'Bug report from AmirPrep';
  const postResp = await fetch(`${REPO_API_BASE}/issues`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: input.title.trim() || defaultTitle,
      body: buildIssueBody({ ...input, screenshotUrl }),
      labels: [kind],
    }),
  });

  if (!postResp.ok) {
    throw new Error(`Issue creation failed (${postResp.status})`);
  }

  const created = (await postResp.json()) as { number: number; html_url: string };
  return { number: created.number, htmlUrl: created.html_url };
}
