// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apply, diff, snapshot } from './diff';
import { stubPseudoStyles } from '../test-helpers';
import { clearImage, imageOf, pseudoPicture, setImage } from './image';

function make(html: string, selector?: string): HTMLElement {
  document.body.innerHTML = html;
  return (selector ? document.querySelector(selector) : document.body.firstElementChild) as HTMLElement;
}

describe('replace image', () => {
  it('img: sets src and drops srcset and sizes, and clearImage restores them', () => {
    const img = make('<img src="a.png" srcset="a2.png 2x" sizes="100vw" alt="x">');
    const attributes = () => Object.fromEntries(Array.from(img.attributes, (a) => [a.name, a.value]));
    const before = attributes();
    setImage(img, 'b.png');
    expect(img.getAttribute('src')).toBe('b.png');
    expect(img.hasAttribute('srcset')).toBe(false);
    expect(img.hasAttribute('sizes')).toBe(false);
    expect(imageOf(img)).toBe('b.png');
    clearImage(img);
    expect(attributes()).toEqual(before);
    expect(imageOf(img)).toBeNull();
  });

  it('picture: every source and the img show the new picture', () => {
    const img = make('<picture><source srcset="a.webp" type="image/webp"><img src="a.png"></picture>', 'img');
    const picture = img.parentElement!;
    const sources = () => picture.querySelector('source')!.getAttribute('srcset');
    setImage(img, 'b.png');
    expect(sources()).toBe('b.png');
    expect(img.getAttribute('src')).toBe('b.png');
    clearImage(img);
    expect(sources()).toBe('a.webp');
    expect(img.getAttribute('src')).toBe('a.png');
  });

  it('video poster, input image and svg image', () => {
    const video = make('<video poster="p.png"></video>');
    setImage(video, 'q.png');
    expect(video.getAttribute('poster')).toBe('q.png');

    const input = make('<input type="image" src="a.png">');
    setImage(input, 'b.png');
    expect(input.getAttribute('src')).toBe('b.png');

    const image = make('<svg><image xlink:href="a.svg"></image></svg>', 'image');
    setImage(image, 'b.svg');
    expect(image.getAttribute('xlink:href')).toBe('b.svg');
    expect(image.hasAttribute('href')).toBe(false);
  });

  it('inline svg: the drawing is swapped for one image that fills the viewBox, and comes back', () => {
    const svg = make('<svg id="logo" class="css-x" viewBox="0 0 781.7 149.5"><path d="M0 0"/><g><circle r="1"/></g></svg>');
    const html = svg.outerHTML;
    setImage(svg, 'logo.png');
    expect(svg.childNodes).toHaveLength(1);
    const stand = svg.firstElementChild!;
    expect(stand.localName).toBe('image');
    expect(stand.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(stand.getAttribute('width')).toBe('781.7');
    expect(stand.getAttribute('height')).toBe('149.5');
    expect(stand.getAttribute('href')).toBe('logo.png');
    expect(svg.getAttribute('class')).toBe('css-x');

    setImage(svg, 'other.png'); // again, as the engine does
    expect(svg.firstElementChild).toBe(stand);
    expect(stand.getAttribute('href')).toBe('other.png');

    svg.innerHTML = '<path d="M1 1"/>'; // the page redraws it
    setImage(svg, 'other.png');
    expect(svg.firstElementChild).toBe(stand);

    clearImage(svg);
    expect(svg.outerHTML).toBe(html);
  });

  it('css background: inline !important, other inline styles kept, and restored', () => {
    const div = make('<div style="color: red; background-image: url(a.png)"></div>');
    setImage(div, 'b.png');
    expect(div.style.backgroundImage).toContain('b.png');
    expect(div.style.getPropertyPriority('background-image')).toBe('important');
    expect(div.style.color).toBe('red');
    clearImage(div);
    expect(div.style.backgroundImage).toContain('a.png');
    expect(div.style.getPropertyPriority('background-image')).toBe('');
  });

  it('a background with no inline style leaves no style attribute behind', () => {
    const div = make('<div class="hero"></div>');
    setImage(div, 'b.png');
    expect(div.hasAttribute('style')).toBe(true);
    clearImage(div);
    expect(div.outerHTML).toBe('<div class="hero"></div>');
  });

  it('apply is idempotent, and snapshot sees through the swap', () => {
    const img = make('<img src="a.png" srcset="a2.png 2x">');
    const before = snapshot(img);
    apply(img, { image: 'b.png' });
    const once = img.outerHTML;
    apply(img, { image: 'b.png' });
    expect(img.outerHTML).toBe(once);
    const after = snapshot(img);
    expect(after.attrs).toEqual(before.attrs);
    expect(after.image).toBe('b.png');
    expect(diff(before, after)).toEqual({ image: 'b.png' });
    expect(diff(after, before)).toEqual({ image: null });
    apply(img, { image: null });
    expect(snapshot(img)).toEqual(before);
  });
});

describe('pseudoPicture', () => {
  afterEach(() => vi.restoreAllMocks());
  const el = () => make('<span class="logo"></span>');

  it('finds an icon-font glyph (text content, no address)', () => {
    stubPseudoStyles({ '::before': { content: '"\ue910"' } });
    expect(pseudoPicture(el(), 'before')).toEqual({ kind: 'glyph', url: '' });
  });

  it('finds a background or a mask picture with its address, per part', () => {
    stubPseudoStyles({ '::after': { backgroundImage: 'url("data:image/svg+xml;base64,AAA")', content: '""' }, '::before': { maskImage: 'url("m.svg")' } });
    const span = el();
    expect(pseudoPicture(span, 'after')).toEqual({ kind: 'background', url: 'data:image/svg+xml;base64,AAA' });
    expect(pseudoPicture(span, 'before')).toEqual({ kind: 'mask', url: 'm.svg' });
  });

  it('ignores a part that draws nothing, only blank text, or is not displayed', () => {
    stubPseudoStyles({ '::before': { content: '" "' }, '::after': { content: '"x"', display: 'none' } });
    const span = el();
    expect(pseudoPicture(span, 'before')).toBeNull();
    expect(pseudoPicture(span, 'after')).toBeNull();
  });
});

describe('pseudoPicture on a replaced glyph', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is still a glyph, with the picture drawn over it as its address', () => {
    stubPseudoStyles({ '::before': { content: '"\ue910"', backgroundImage: 'url("saved.png")' } });
    expect(pseudoPicture(make('<span></span>'), 'before')).toEqual({ kind: 'glyph', url: 'saved.png' });
  });
});
