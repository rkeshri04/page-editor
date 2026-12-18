// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { dropEarlyRules, keepEarlyRules, takeEarlyRules } from './early';
import type { RuleSet } from './rules';

const set: RuleSet = { hide: ['.a { display: none !important; }'], pictures: [], cover: [':is(img.b):not([x]) { visibility: hidden !important; }'] };
const KEY = 'inspect-saver-early-rules';

afterEach(() => {
  sessionStorage.clear();
  history.replaceState(null, '', '/');
});

describe('early rules', () => {
  it('come back once for the same page, and are gone after that', () => {
    keepEarlyRules(window, set);
    expect(takeEarlyRules(window)).toEqual(set);
    expect(sessionStorage.getItem(KEY)).toBeNull();
    expect(takeEarlyRules(window)).toBeNull();
  });

  it('ignore the hash', () => {
    keepEarlyRules(window, set);
    history.replaceState(null, '', '/#section');
    expect(takeEarlyRules(window)).toEqual(set);
  });

  it('are not used on another page, and are still removed', () => {
    keepEarlyRules(window, set);
    history.replaceState(null, '', '/other');
    expect(takeEarlyRules(window)).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('reject a bad value', () => {
    sessionStorage.setItem(KEY, '{"href":"' + location.href + '","rules":{"hide":[1],"pictures":[],"cover":[]}}');
    expect(takeEarlyRules(window)).toBeNull();
    sessionStorage.setItem(KEY, 'not json');
    expect(takeEarlyRules(window)).toBeNull();
  });

  it('can be dropped when the page comes back from the back/forward cache', () => {
    keepEarlyRules(window, set);
    dropEarlyRules(window);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
});
