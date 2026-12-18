// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubPseudoStyles } from '../test-helpers';
import { detectMedia, detectPseudoMedia, findPictures, readImageFile } from './media';

const first = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
};

afterEach(() => vi.restoreAllMocks());

describe('detectPseudoMedia', () => {
  it('lists each part that draws a picture, with a label saying what it is', () => {
    stubPseudoStyles({ '::before': { content: '"\ue910"' }, '::after': { backgroundImage: 'url("arrow.svg")' } });
    expect(detectPseudoMedia(first('<span></span>'))).toEqual([
      { part: 'before', label: 'Before: icon glyph', current: '' },
      { part: 'after', label: 'After: background image', current: 'arrow.svg' },
    ]);
  });

  it('is empty when no part draws anything', () => {
    stubPseudoStyles({});
    expect(detectPseudoMedia(first('<span></span>'))).toEqual([]);
  });

  it('findPictures also offers an element that only has a pseudo-element picture', () => {
    document.body.innerHTML = '<div><span class="logo"></span><p></p></div>';
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) =>
      pseudo === '::before' && el.classList.contains('logo')
        ? ({ display: 'inline', backgroundImage: 'none', maskImage: 'none', content: '"\ue910"', getPropertyValue: () => '' } as unknown as CSSStyleDeclaration)
        : pseudo ? ({ display: 'inline', backgroundImage: 'none', maskImage: 'none', content: 'none', getPropertyValue: () => '' } as unknown as CSSStyleDeclaration) : real(el),
    );
    expect(findPictures(document.body.firstElementChild!)).toEqual([document.querySelector('.logo')]);
  });
});

describe('detectMedia', () => {
  it('reads the picture of each kind of element', () => {
    expect(detectMedia(first('<img src="a.png">'))).toEqual({ label: 'Image', current: 'a.png' });
    expect(detectMedia(first('<input type="image" src="b.png">'))).toMatchObject({ current: 'b.png' });
    expect(detectMedia(first('<video poster="p.png"></video>'))).toEqual({ label: 'Poster image', current: 'p.png' });
    expect(detectMedia(first('<svg><image xlink:href="s.svg"/></svg>').firstElementChild!)).toMatchObject({ current: 's.svg' });
    expect(detectMedia(first('<picture><source srcset="a.webp 1x, b.webp 2x"></picture>').firstElementChild!)).toMatchObject({ current: 'a.webp' });
  });

  it('knows an inline svg has a drawing but no address', () => {
    expect(detectMedia(first('<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>'))).toEqual({ label: 'Inline SVG drawing', current: '' });
  });

  it('finds a CSS background image, ignoring gradients', () => {
    expect(detectMedia(first('<div style="background-image: url(&quot;bg.png&quot;)"></div>'))).toEqual({ label: 'Background image', current: 'bg.png' });
    expect(detectMedia(first('<div style="background-image: linear-gradient(red, blue)"></div>'))).toBeNull();
  });

  it('ignores plain elements and media sources', () => {
    expect(detectMedia(first('<p>hi</p>'))).toBeNull();
    expect(detectMedia(first('<video><source src="v.mp4"></video>').firstElementChild!)).toBeNull();
  });
});

describe('findPictures', () => {
  it('lists pictures inside an element, not the parts of an svg or picture sources', () => {
    const root = first(`<a href="/"><svg id="s"><path d="M0 0"/></svg><picture><source srcset="x.webp"><img id="i" src="x.png"></picture><span id="bg" style="background-image: url(b.png)"></span><p>t</p></a>`);
    expect(findPictures(root).map((e) => e.id)).toEqual(['s', 'i', 'bg']);
  });

  it('offers the svg around a picked part of it', () => {
    first('<svg id="s"><path id="p" d="M0 0"/></svg>');
    expect(findPictures(document.getElementById('p')!).map((e) => e.id)).toEqual(['s']);
  });

  it('is empty for an element with no pictures', () => {
    expect(findPictures(first('<div><p>t</p></div>'))).toEqual([]);
  });
});

describe('readImageFile', () => {
  it('rejects non-images and big files, and reads images as data URLs', async () => {
    await expect(readImageFile(new File(['x'], 'a.txt', { type: 'text/plain' }))).rejects.toThrow('not an image');
    await expect(readImageFile(new File([new Uint8Array(1024 * 1024 + 1)], 'a.png', { type: 'image/png' }))).rejects.toThrow('over 1 MB');
    await expect(readImageFile(new File(['x'], 'a.png', { type: 'image/png' }))).resolves.toMatch(/^data:image\/png;base64,/);
  });
});
