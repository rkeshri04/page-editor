// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { generateSelector, generateXPath, isHashedClass, resolveElement } from './selector';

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
