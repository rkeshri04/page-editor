import { describe, expect, it } from 'vitest';
import { isHideOnly, splitChanges } from './changes';

describe('splitChanges', () => {
  it('keeps hiding apart from everything else', () => {
    expect(splitChanges({ removed: true, text: 'x', style: { color: 'red' } })).toEqual([{ removed: true }, { text: 'x', style: { color: 'red' } }]);
    expect(splitChanges({ text: 'x' })).toEqual([{ text: 'x' }]);
    expect(splitChanges({ removed: false })).toEqual([{ removed: false }]);
    expect(splitChanges({})).toEqual([]);
  });
});

describe('isHideOnly', () => {
  it('is true only for a record that just hides or shows', () => {
    expect(isHideOnly({ removed: true })).toBe(true);
    expect(isHideOnly({ removed: true, text: 'x' })).toBe(false);
    expect(isHideOnly({ text: 'x' })).toBe(false);
  });
});
