import { describe, expect, it } from 'vitest';
import { buildBugIssueUrl, buildFlagsIssueUrl } from '../githubIssues';

describe('GitHub Issue URL builders', () => {
  it('builds a pre-filled bug issue URL with environment details', () => {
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
});
