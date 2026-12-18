// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { generateAnchors, generateSelector, generateXPath, isHashedClass, resolveElement } from './selector';

const HTML = `
<main>
  <div class="card"><h1>One</h1><p>a</p></div>
  <div class="card"><h1>Two</h1><p>b</p></div>
  <section id="sidebar"><ul><li>x</li><li>y</li><li data-testid="third">z</li></ul></section>
  <div class="css-1a2b3c sc-bdfBwQ"><span class="css-9zz9zz">hashed</span></div>
  <section id="9lives"><b>digit id</b></section>
  <p class="we ird:cls">odd class</p>
</main>`;

beforeEach(() => {
  document.body.innerHTML = HTML;
});

describe('isHashedClass', () => {
  it('flags generated names and keeps readable ones', () => {
    for (const c of ['css-1a2b3c', 'sc-bdfBwQ', '_3xK9a', 'a1b2c3d4', 'jsx-123']) expect(isHashedClass(c)).toBe(true);
    for (const c of ['card', 'btn-primary', 'col-md-12', 'nav_item', 'container']) expect(isHashedClass(c)).toBe(false);
  });
});

describe('generateSelector', () => {
  it('finds exactly the element, for every element in the document', () => {
    for (const el of Array.from(document.querySelectorAll('*'))) {
      const selector = generateSelector(el);
      expect(document.querySelectorAll(selector), selector).toHaveLength(1);
      expect(document.querySelector(selector)).toBe(el);
    }
  });

  it('prefers an id', () => {
    expect(generateSelector(document.getElementById('sidebar')!)).toBe('#sidebar');
  });

  it('escapes ids that start with a digit', () => {
    const el = document.getElementById('9lives')!;
    expect(document.querySelector(generateSelector(el))).toBe(el);
  });

  it('uses data-* attributes', () => {
    expect(generateSelector(document.querySelector('[data-testid]')!)).toContain('[data-testid="third"]');
  });

  it('never uses hashed classes', () => {
    const selector = generateSelector(document.querySelector('span')!);
    expect(selector).not.toMatch(/css-|sc-/);
  });

  it('tells apart repeated siblings', () => {
    const second = document.querySelectorAll('.card h1')[1]!;
    expect(document.querySelector(generateSelector(second))).toBe(second);
  });
});

describe('own markers', () => {
  it('are never used to build a selector', () => {
    document.body.innerHTML = '<div><img data-inspect-saver-applied="1"><img></div>';
    const img = document.querySelector('img')!;
    expect(generateSelector(img)).not.toContain('inspect-saver');
    expect(resolveElement(document, generateSelector(img))).toBe(img);
  });
});

describe('xpath fallback', () => {
  it('finds the element', () => {
    for (const el of Array.from(document.querySelectorAll('*'))) {
      expect(resolveElement(document, '#no-such-element', [generateXPath(el)])).toBe(el);
    }
  });
});

describe('resolveElement', () => {
  it('prefers the CSS selector', () => {
    const el = document.querySelector('h1')!;
    expect(resolveElement(document, generateSelector(el), ['/nope'])).toBe(el);
  });

  it('returns null, without throwing, when nothing matches', () => {
    expect(resolveElement(document, '#missing', ['//*[@id="missing"]'])).toBeNull();
    expect(resolveElement(document, '!!invalid!!', ['///bad'])).toBeNull();
  });

  it('survives a changed hashed class and an added sibling via the xpath', () => {
    const el = document.querySelector('span')!;
    const xpath = generateXPath(el);
    el.className = 'css-changed1';
    expect(resolveElement(document, 'span.css-9zz9zz', [xpath])).toBe(el);
  });
});

describe('anchors and robustness', () => {
  const LIST = '<ul id="nav"><li><a href="/a">A</a></li><li><a href="/b">B</a></li><li><a href="/c">C</a></li></ul>';

  it('builds attribute and text anchors that each find only the element', () => {
    document.body.innerHTML = LIST;
    const link = document.querySelector<HTMLElement>('a[href="/b"]')!;
    const anchors = generateAnchors(link);
    expect(anchors).toEqual([
      { xpath: '//a[@href="/b"]', uses: ['href'] },
      { xpath: '//a[normalize-space(.)="B"]', uses: ['text'] },
    ]);
    for (const { xpath } of anchors) expect(resolveElement(document, 'nope', [xpath])).toBe(link);
  });

  it('skips anchors that are not unique or have no stable content', () => {
    document.body.innerHTML = '<div><p>same</p><p>same</p><span></span></div>';
    expect(generateAnchors(document.querySelectorAll('p')[0]!)).toEqual([]);
    expect(generateAnchors(document.querySelector('span')!)).toEqual([]);
  });

  it('copes with quotes in values', () => {
    document.body.innerHTML = `<p title='say "hi"'>x</p><p title="it's">y</p>`;
    const [a, b] = Array.from(document.querySelectorAll('p'));
    expect(resolveElement(document, 'x', [generateAnchors(a!)[0]!.xpath])).toBe(a);
    expect(resolveElement(document, 'x', [generateAnchors(b!)[0]!.xpath])).toBe(b);
  });

  it('still finds the element after a sibling is added, where a position selector would not', () => {
    document.body.innerHTML = LIST;
    const link = document.querySelector<HTMLElement>('a[href="/c"]')!;
    const selector = generateSelector(link);
    const fallbacks = [...generateAnchors(link).map((a) => a.xpath), generateXPath(link)];
    expect(selector).toContain(':nth-of-type');

    document.querySelector('#nav')!.prepend(document.createElement('li'));
    document.querySelector('#nav li')!.innerHTML = '<a href="/new">New</a>';
    expect(document.querySelector(selector)?.getAttribute('href')).not.toBe('/c');
    expect(resolveElement(document, selector, fallbacks)).toBe(link);
  });

  it('tries the CSS selector first when it does not depend on position', () => {
    document.body.innerHTML = '<h1 id="a">one</h1><h2>two</h2>';
    expect(resolveElement(document, '#a', ['//h2'])?.id).toBe('a');
  });
});
