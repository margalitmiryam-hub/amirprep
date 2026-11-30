import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildBugIssueUrl,
  buildFlagsIssueUrl,
  deleteIssueDraft,
  getGitHubToken,
  getIssueDrafts,
  saveGitHubToken,
  saveIssueDraft,
  submitIssueViaApi,
} from '../githubIssues';

describe('GitHub Issue helpers & 1-tap API submission', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('builds a pre-filled bug issue URL with environment details and screenshot section', () => {
    const url = buildBugIssueUrl({
      title: 'Audio silent on flashcard',
      details: 'Tapped speaker icon and heard nothing.',
      lang: 'he',
      theme: 'dark',
      screen: '390x844',
      userAgent: 'Android Chrome',
      hasScreenshot: true,
    });
    expect(url).toContain('https://github.com/margalitmiryam-hub/amirprep/issues/new?');
    expect(url).toContain('labels=bug');
    expect(url).toContain('Audio+silent+on+flashcard');
    expect(url).toContain('390x844');
    expect(url).toContain('Screenshot');
  });

  it('builds a content feedback issue URL listing flagged items', () => {
    const url = buildFlagsIssueUrl(
      [{ id: 'flg_1', itemId: 'w_0012', itemType: 'word', note: 'Typo in Hebrew', createdAt: 1 }],
      'he',
    );
    expect(url).toContain('labels=content');
    expect(url).toContain('w_0012');
    expect(url).toContain('Typo+in+Hebrew');
  });

  it('stores and clears fine-grained PAT in localStorage', () => {
    expect(getGitHubToken()).toBeNull();
    saveGitHubToken('github_pat_test_123');
    expect(getGitHubToken()).toBe('github_pat_test_123');
    saveGitHubToken(null);
    expect(getGitHubToken()).toBeNull();
  });

  it('persists and deletes offline issue drafts', () => {
    saveIssueDraft({
      id: 'd_1',
      kind: 'bug',
      title: 'Offline test',
      details: 'Saved on bus',
      createdAt: 100,
    });
    expect(getIssueDrafts()).toHaveLength(1);
    deleteIssueDraft('d_1');
    expect(getIssueDrafts()).toHaveLength(0);
  });

  it('uploads screenshot and creates issue via GitHub REST API', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: { download_url: 'https://raw.githubusercontent.com/x/y/main/bug-reports/1.jpg' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ number: 42, html_url: 'https://github.com/margalitmiryam-hub/amirprep/issues/42' }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const res = await submitIssueViaApi(
      {
        kind: 'bug',
        title: 'Button overlap',
        details: 'Overlaps on small screen',
        lang: 'he',
        theme: 'dark',
        imageBase64: 'ZmFrZQ==',
      },
      'github_pat_abc',
    );

    expect(res.number).toBe(42);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/contents/bug-reports/');
    expect(String(fetchMock.mock.calls[1][0])).toContain('/issues');
  });
});
