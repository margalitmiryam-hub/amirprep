import type { AppLang, AppTheme, FlaggedItem } from '../types';

const REPO_ISSUES_URL = 'https://github.com/margalitmiryam-hub/amirprep/issues/new';

export interface BugReportInput {
  title: string;
  details: string;
  lang: AppLang;
  theme: AppTheme;
  screen?: string;
  userAgent?: string;
  hasScreenshot?: boolean;
}

export function buildBugIssueUrl(input: BugReportInput): string {
  const title = input.title.trim() || 'Bug report from AmirPrep';
  const bodyLines = [
    '### Description',
    input.details.trim() || '_No details provided._',
    ...(input.hasScreenshot ? ['', '### Screenshot', '<!-- Paste or attach your screenshot here -->'] : []),
    '',
    '### Environment',
    `- Language: \`${input.lang}\``,
    `- Theme: \`${input.theme}\``,
    `- Screen: \`${input.screen ?? 'unknown'}\``,
    `- Device: \`${input.userAgent ?? 'unknown'}\``,
  ];
  const params = new URLSearchParams({
    title,
    body: bodyLines.join('\n'),
    labels: 'bug',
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
