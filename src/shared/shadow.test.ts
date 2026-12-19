// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { generateSelector, resolveElement } from './selector';
import { deepElementFromPoint, firstChildOf, hostsOf, inShadow, parentOf, queryDeep, SHADOW_SEP } from './shadow';

/** `<my-card>` with an open shadow root holding `inner`, plus the elements inside. */
function card(inner: string, mode: 'open' | 'closed' = 'open') {
  const host = document.createElement('my-card');
  document.body.append(host);
  const root = host.attachShadow({ mode });
  root.innerHTML = inner;
  return { host, root };
}

afterEach(() => (document.body.innerHTML = ''));

describe('shadow paths', () => {
  it('names an element by one selector per root and finds it again', () => {
    const { root } = card('<ul><li class="a">1</li><li class="b">2</li></ul>');
    const li = root.querySelector('.b')!;
    const selector = generateSelector(li);
    expect(selector).toBe(`my-card${SHADOW_SEP}li.b:nth-of-type(2)`);
    expect(resolveElement(document, selector)).toBe(li);
    expect(inShadow(li)).toBe(true);
    expect(hostsOf(li)).toHaveLength(1);
  });

  it('goes through nested roots', () => {
    const outer = card('<section><inner-box></inner-box></section>');
    const innerHost = outer.root.querySelector('inner-box')!;
    const innerRoot = innerHost.attachShadow({ mode: 'open' });
    innerRoot.innerHTML = '<button id="go">go</button>';
    const button = innerRoot.getElementById('go')!;
    const selector = generateSelector(button);
    expect(selector).toBe(`my-card${SHADOW_SEP}inner-box${SHADOW_SEP}#go`);
    expect(queryDeep(document, selector)).toBe(button);
  });

  it('reports every root entered, even when the path breaks below', () => {
    const { root } = card('<p>x</p>');
    const seen: ShadowRoot[] = [];
    expect(queryDeep(document, `my-card${SHADOW_SEP}.missing`, (r) => seen.push(r))).toBeNull();
    expect(seen).toEqual([root]);
  });

  it('finds nothing when the host has no shadow root or the selector is bad', () => {
    document.body.innerHTML = '<my-card></my-card>';
    expect(queryDeep(document, `my-card${SHADOW_SEP}p`)).toBeNull();
    expect(queryDeep(document, `my-card${SHADOW_SEP}[[`)).toBeNull();
  });

  it('keeps plain selectors working', () => {
    document.body.innerHTML = '<p id="x">hi</p>';
    expect(generateSelector(document.getElementById('x')!)).toBe('#x');
    expect(inShadow(document.getElementById('x')!)).toBe(false);
  });

  it('walks between a host and its shadow tree', () => {
    const { host, root } = card('<div id="top"><i></i></div>');
    const top = root.querySelector('#top')!;
    expect(parentOf(top)).toBe(host);
    expect(firstChildOf(host)).toBe(top);
    expect(parentOf(host)).toBe(document.body);
  });

  it('finds the element under a point inside a shadow root', () => {
    const { host, root } = card('<a id="link">x</a>');
    const link = root.querySelector('a')!;
    const original = document.elementsFromPoint;
    document.elementsFromPoint = () => [host, document.body];
    (root as unknown as { elementsFromPoint: () => Element[] }).elementsFromPoint = () => [link];
    expect(deepElementFromPoint(document, 1, 1)).toBe(link);
    // Elements outside the root (like our own overlay) in its list are ignored.
    const outside = document.createElement('div');
    (root as unknown as { elementsFromPoint: () => Element[] }).elementsFromPoint = () => [outside, link];
    expect(deepElementFromPoint(document, 1, 1)).toBe(link);
    (root as unknown as { elementsFromPoint: () => Element[] }).elementsFromPoint = () => [outside];
    expect(deepElementFromPoint(document, 1, 1)).toBe(host);
    document.elementsFromPoint = original;
  });
});

describe('shadowRootOf', () => {
  it('survives an extension API that throws for non-HTML elements', async () => {
    const { shadowRootOf } = await import('./shadow');
    const { host, root } = card('<p>x</p>', 'closed');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    (globalThis as { chrome?: unknown }).chrome = {
      dom: { openOrClosedShadowRoot: (el: Element) => { if (!(el instanceof HTMLElement)) throw new TypeError('bad'); return root; } },
    };
    try {
      expect(shadowRootOf(host)).toBe(root);
      expect(shadowRootOf(svg)).toBeNull();
    } finally {
      delete (globalThis as { chrome?: unknown }).chrome;
    }
  });
});
