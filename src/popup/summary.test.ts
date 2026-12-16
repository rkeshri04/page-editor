import { describe, expect, it } from 'vitest';
import { describeScope, summarizeChanges } from './summary';

describe('summarizeChanges', () => {
  it('lists each kind of change', () => {
    expect(summarizeChanges({ text: 'x', attrs: { a: '1', b: null }, style: { color: 'red' } })).toBe(
      'text, 2 attributes, 1 style',
    );
  });
  it('reports removal and empty edits', () => {
    expect(summarizeChanges({ removed: true, text: 'x' })).toBe('removed');
    expect(summarizeChanges({})).toBe('no changes');
    expect(summarizeChanges({ text: 'x', blockClick: true })).toBe('text, click disabled');
  });
});

describe('describeScope', () => {
  it('describes each scope', () => {
    expect(describeScope({ scope: 'site', path: '/a', search: '' })).toBe('whole site');
    expect(describeScope({ scope: 'path', path: '/a', search: '?q=1' })).toBe('/a only');
    expect(describeScope({ scope: 'url', path: '/a', search: '?q=1' })).toBe('/a?q=1 only');
  });
});
