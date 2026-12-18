// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPLIED_ATTR, PREVIEW_ATTR } from '../shared/marker';
import { createEdit } from '../shared/storage';
import type { Changes, Edit } from '../shared/types';
import { buildRules, COVER_MS, createPreview, hiddenSelectors, installRules as installSet, pseudoImages, swappedSelectors } from './rules';

const installRules = (doc: Document, edits: Edit[]) => installSet(doc, buildRules(doc, edits));

const edit = (selector: string, changes: Changes, enabled = true) => ({ ...createEdit({ url: 'https://s.com/', selector, changes }), enabled });

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  document.documentElement.querySelectorAll('style').forEach((s) => s.remove());
});

const rules = () => Array.from(document.styleSheets).flatMap((s) => Array.from(s.cssRules, (r) => r.cssText));

describe('rule inputs', () => {
  it('hiddenSelectors: the last word on an element wins', () => {
    expect(
      hiddenSelectors([edit('.a', { removed: true }), edit('.b', { removed: true }), edit('.b', { removed: false }), edit('.c', { text: 'x' }), edit('.d', { removed: true })]),
    ).toEqual(['.a', '.d']);
  });

  it('swappedSelectors: a restore is not a swap', () => {
    expect(swappedSelectors([edit('.a', { image: 'a.png' }), edit('.b', { image: 'b.png' }), edit('.b', { image: null }), edit('.c', { text: 'x' })])).toEqual(['.a']);
  });

  it('pseudoImages: one per element and part, the last word wins', () => {
    expect(pseudoImages([edit('.a', { pseudo: { before: '1.png', after: '2.png' } }), edit('.a', { pseudo: { before: '3.png' } }), edit('.b', { text: 'x' })])).toEqual([
      { selector: '.a', part: 'before', url: '3.png' },
      { selector: '.a', part: 'after', url: '2.png' },
    ]);
  });
});

describe('installRules', () => {
  it('hides, and can be removed', () => {
    const handle = installRules(document, [edit('.a', { removed: true })]);
    expect(rules()).toEqual(expect.arrayContaining([expect.stringContaining('display: none')]));
    handle.remove();
    expect(rules()).toHaveLength(0);
  });

  it('skips selectors the browser rejects, and ones that try to break out of the rule', () => {
    installRules(document, [
      edit('a{}b', { removed: true }),
      edit('[[bad', { removed: true }),
      edit('.x } body { display: none', { pseudo: { before: 'a.png' } }),
      edit('.y; } * { color: red', { image: 'a.png' }),
    ]);
    expect(rules()).toHaveLength(0);
  });

  it('adds nothing when no edit needs a rule', () => {
    installRules(document, [edit('.a', { text: 'x' }), edit('.a', { image: null })]);
    expect(document.querySelectorAll('style')).toHaveLength(0);
    expect(rules()).toHaveLength(0);
  });

  it('draws a picture on a pseudo-element, keeping the glyph box and switching off a mask', () => {
    installRules(document, [edit('span.logo', { pseudo: { before: 'https://x.com/a.png' } })]);
    const [rule] = rules();
    expect(rule).toContain('span.logo');
    expect(rule).toContain('::before');
    expect(rule).toContain('url("https://x.com/a.png")');
    expect(rule).toMatch(/color: transparent/);
    expect(rule).toMatch(/mask-image: none/);
  });

  it('escapes quotes in an address', () => {
    installRules(document, [edit('.a', { pseudo: { after: 'x.png") } body { color: red; /*' } })]);
    expect(rules()).toHaveLength(1);
    expect(rules()[0]).toContain('\\"');
  });

  describe('cover', () => {
    const cover = () => rules().find((r) => r.includes('visibility'));

    it('keeps a swapped picture invisible until it is marked applied', () => {
      document.body.innerHTML = '<img class="logo"><img class="logo" ' + APPLIED_ATTR + '>';
      installRules(document, [edit('.logo', { image: 'a.png' })]);
      const selector = cover()!.split(' {')[0]!;
      const [pending, done] = Array.from(document.querySelectorAll('.logo'));
      expect(pending!.matches(selector)).toBe(true);
      expect(done!.matches(selector)).toBe(false);
    });

    it('is dropped after a while, so an element that never matches is never left invisible', () => {
      installRules(document, [edit('.never', { image: 'a.png' }), edit('.gone', { removed: true })]);
      expect(cover()).toBeDefined();
      vi.advanceTimersByTime(COVER_MS - 1);
      expect(cover()).toBeDefined();
      vi.advanceTimersByTime(1);
      expect(cover()).toBeUndefined();
      expect(rules().some((r) => r.includes('display: none'))).toBe(true); // only the cover goes
    });

    it('goes with remove(), and its timer with it', () => {
      installRules(document, [edit('.a', { image: 'a.png' })]).remove();
      expect(rules()).toHaveLength(0);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe('while the editor is open', () => {
  it('keepPicturesOnly drops hide and cover rules but keeps pseudo-element pictures', () => {
    const handle = installRules(document, [edit('.a', { removed: true }), edit('.b', { image: 'b.png' }), edit('.c', { pseudo: { before: 'c.png' } })]);
    handle.keepPicturesOnly();
    expect(rules()).toHaveLength(1);
    expect(rules()[0]).toContain('c.png');
    handle.remove();
    expect(rules()).toHaveLength(0);
  });

  it('a saved picture steps aside for the part being previewed, and only that part', () => {
    document.body.innerHTML = '<span class="c"></span>';
    const el = document.querySelector('.c')!;
    installRules(document, [edit('.c', { pseudo: { before: 'saved.png', after: 'saved2.png' } })]);
    const matches = (part: string) => {
      const rule = rules().find((r) => r.includes(`::${part}`))!;
      return el.matches(rule.split(' {')[0]!.replace(`::${part}`, ''));
    };
    expect(matches('before')).toBe(true);
    createPreview(document, el).show({ before: 'new.png' });
    expect(matches('before')).toBe(false);
    expect(matches('after')).toBe(true);
  });
});

describe('createPreview', () => {
  it('styles the element by a marker and takes everything away on clear', () => {
    document.body.innerHTML = '<span id="t"></span>';
    const el = document.getElementById('t')!;
    const preview = createPreview(document, el);
    preview.show({ before: 'a.png' });
    expect(el.hasAttribute(PREVIEW_ATTR)).toBe(true);
    expect(rules()[0]).toContain('::before');
    preview.show({});
    expect(el.hasAttribute(PREVIEW_ATTR)).toBe(false);
    expect(rules()).toHaveLength(0);
    preview.show({ after: 'b.png' });
    expect(rules()).toHaveLength(1);
    preview.clear();
    expect(rules()).toHaveLength(0);
    expect(el.hasAttribute(PREVIEW_ATTR)).toBe(false);
  });
});
