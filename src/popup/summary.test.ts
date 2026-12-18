import { describe, expect, it } from 'vitest';
import type { Edit } from '../shared/types';
import { describeScope, groupEdits, isMissing, kindLabel, summarizeChanges } from './summary';

const edit = (over: Partial<Edit>): Edit => ({
  id: Math.random().toString(),
  origin: 'https://a.com',
  scope: 'site',
  path: '/',
  search: '',
  selector: 'a.btn',
  fallbacks: [],
  changes: {},
  enabled: true,
  createdAt: 1,
  ...over,
});

describe('summarizeChanges', () => {
  it('lists each kind of change', () => {
    expect(summarizeChanges({ text: 'x', attrs: { a: '1', b: null }, style: { color: 'red' } })).toBe(
      'Text, 2 attributes, 1 style',
    );
    expect(summarizeChanges({ text: 'x', blockClick: true })).toBe('Text, click disabled');
  });
  it('reports removal and empty edits', () => {
    expect(summarizeChanges({ removed: true, text: 'x' })).toBe('Hidden, text');
    expect(summarizeChanges({})).toBe('No changes');
  });
});

describe('describeScope', () => {
  it('describes each scope', () => {
    expect(describeScope({ scope: 'site', path: '/a', search: '' })).toBe('Whole site');
    expect(describeScope({ scope: 'path', path: '/a', search: '?q=1' })).toBe('/a only');
    expect(describeScope({ scope: 'url', path: '/a', search: '?q=1' })).toBe('/a?q=1 only');
  });
});

describe('kindLabel', () => {
  it('uses the stored tag first', () => {
    expect(kindLabel({ tag: 'button', selector: '#x', fallbacks: [] })).toBe('Button');
  });
  it('reads the tag from the selector or XPath', () => {
    expect(kindLabel({ selector: 'main > div.card h1', fallbacks: [] })).toBe('Heading');
    expect(kindLabel({ selector: 'a.cb-btn.cb-btn-primary', fallbacks: [] })).toBe('Link');
    expect(kindLabel({ selector: '#x', fallbacks: ['/html/body/p[2]'] })).toBe('Text');
  });
  it('falls back to Element', () => {
    expect(kindLabel({ selector: '#x', fallbacks: ['//*[@id="x"]'] })).toBe('Element');
    expect(kindLabel({ tag: 'foo-bar', selector: '#x', fallbacks: [] })).toBe('Element');
  });
});

describe('groupEdits', () => {
  it('merges edits of the same element, newer winning', () => {
    const groups = groupEdits([
      edit({ createdAt: 3, changes: { blockClick: true } }),
      edit({ createdAt: 1, changes: { style: { color: 'red' }, text: 'a' } }),
      edit({ createdAt: 2, changes: { style: { color: 'blue', margin: '1px' } } }),
      edit({ selector: 'h1', createdAt: 9, changes: { text: 'x' } }),
    ]);
    expect(groups.map((g) => g.selector)).toEqual(['h1', 'a.btn']);
    expect(groups[1]!.changes).toEqual({ text: 'a', style: { color: 'blue', margin: '1px' }, blockClick: true });
    expect(groups[1]!.edits).toHaveLength(3);
    expect(groups[1]!.updatedAt).toBe(3);
  });
});

describe('isMissing', () => {
  const group = (over: Partial<Edit> = {}) => groupEdits([edit({ id: 'a', origin: 'https://s.com', ...over })])[0]!;
  const none = new Set<string>();

  it('flags a loaded, in-scope edit that found nothing', () => {
    expect(isMissing(group(), 'https://s.com/', new Set(['a']), none)).toBe(true);
  });
  it('is false when matched', () => {
    expect(isMissing(group(), 'https://s.com/', new Set(['a']), new Set(['a']))).toBe(false);
  });
  it('ignores edits the page did not load, disabled ones and other paths', () => {
    expect(isMissing(group(), 'https://s.com/', none, none)).toBe(false);
    expect(isMissing(group({ enabled: false }), 'https://s.com/', new Set(['a']), none)).toBe(false);
    expect(isMissing(group({ scope: 'path', path: '/x' }), 'https://s.com/', new Set(['a']), none)).toBe(false);
  });
});

describe('groupEdits with switched-off edits', () => {
  it('describes only the edits that are on', () => {
    const [group] = groupEdits([
      edit({ id: 'old', changes: { removed: true }, enabled: false, createdAt: 1 }),
      edit({ id: 'new', changes: { style: { color: 'red' } }, createdAt: 2 }),
    ]);
    expect(group!.changes).toEqual({ style: { color: 'red' } });
    expect(group!.enabled).toBe(true);
  });

  it('describes everything when all are off', () => {
    const [group] = groupEdits([edit({ changes: { removed: true }, enabled: false })]);
    expect(group!.changes.removed).toBe(true);
    expect(group!.enabled).toBe(false);
  });
});

describe('groupEdits kinds', () => {
  it('separates the records that only hide from the others', () => {
    const [group] = groupEdits([
      edit({ id: 'h', changes: { removed: true }, createdAt: 1 }),
      edit({ id: 'c', changes: { style: { color: 'red' } }, createdAt: 2 }),
    ]);
    expect(group!.hideEdits.map((e) => e.id)).toEqual(['h']);
    expect(group!.otherEdits.map((e) => e.id)).toEqual(['c']);
    expect(group!.changes).toEqual({ removed: true, style: { color: 'red' } });
  });

  it('counts a picture on a pseudo-element as an image', () => {
    expect(summarizeChanges({ pseudo: { before: 'a.png' } })).toBe('Image');
    expect(summarizeChanges({ pseudo: {} })).toBe('No changes');
  });

  it('describes an image change', () => {
    expect(summarizeChanges({ image: 'a.png' })).toBe('Image');
  });
});
