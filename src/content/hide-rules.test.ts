// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createEdit } from '../shared/storage';
import type { Changes } from '../shared/types';
import { hiddenSelectors, installHideRules } from './hide-rules';

const edit = (selector: string, changes: Changes, enabled = true) => ({ ...createEdit({ url: 'https://s.com/', selector, changes }), enabled });

afterEach(() => {
  document.head.innerHTML = '';
  document.documentElement.querySelectorAll('style').forEach((s) => s.remove());
});

describe('hiddenSelectors', () => {
  it('lists elements whose last word is hide, in order', () => {
    expect(
      hiddenSelectors([
        edit('.a', { removed: true }),
        edit('.b', { removed: true }),
        edit('.b', { removed: false }),
        edit('.c', { text: 'x' }),
        edit('.d', { removed: true }),
      ]),
    ).toEqual(['.a', '.d']);
  });
});

describe('installHideRules', () => {
  const rules = () => Array.from(document.styleSheets).flatMap((s) => Array.from(s.cssRules, (r) => r.cssText));

  it('adds a rule per hidden selector, skips ones the browser rejects, and can be removed', () => {
    const handle = installHideRules(document, [edit('.a', { removed: true }), edit('a{}b', { removed: true }), edit('[[bad', { removed: true })]);
    expect(rules().join('\n')).toContain('.a');
    expect(rules()).toHaveLength(1);
    handle.remove();
    expect(rules()).toHaveLength(0);
  });

  it('adds nothing when no edit hides', () => {
    installHideRules(document, [edit('.a', { text: 'x' })]);
    expect(document.querySelectorAll('style')).toHaveLength(0);
    expect(rules()).toHaveLength(0);
  });
});
