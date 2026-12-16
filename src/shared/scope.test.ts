import { describe, expect, it } from 'vitest';
import { matchesScope } from './scope';
import type { Edit } from './types';

const base = { origin: 'https://site.com', path: '/page', search: '?a=1' } satisfies Partial<Edit>;

describe('matchesScope', () => {
  it('site: any page of the origin', () => {
    const e = { ...base, scope: 'site' } as const;
    expect(matchesScope(e, 'https://site.com/')).toBe(true);
    expect(matchesScope(e, 'https://site.com/other?x=1#h')).toBe(true);
    expect(matchesScope(e, 'https://other.com/page')).toBe(false);
    expect(matchesScope(e, 'http://site.com/page')).toBe(false);
    expect(matchesScope(e, 'https://sub.site.com/page')).toBe(false);
  });

  it('path: same pathname, any query, trailing slash ignored', () => {
    const e = { ...base, scope: 'path' } as const;
    expect(matchesScope(e, 'https://site.com/page')).toBe(true);
    expect(matchesScope(e, 'https://site.com/page/?z=9#top')).toBe(true);
    expect(matchesScope(e, 'https://site.com/page/sub')).toBe(false);
    expect(matchesScope(e, 'https://site.com/')).toBe(false);
  });

  it('url: same pathname and query, hash ignored', () => {
    const e = { ...base, scope: 'url' } as const;
    expect(matchesScope(e, 'https://site.com/page?a=1#x')).toBe(true);
    expect(matchesScope(e, 'https://site.com/page?a=2')).toBe(false);
    expect(matchesScope(e, 'https://site.com/page')).toBe(false);
  });

  it('root path and invalid urls', () => {
    expect(matchesScope({ ...base, scope: 'path', path: '/' }, 'https://site.com')).toBe(true);
    expect(matchesScope({ ...base, scope: 'site' }, 'not a url')).toBe(false);
  });
});
