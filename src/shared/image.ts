import type { PseudoPart } from './types';

/**
 * "Replace image": show a chosen picture in place of what the element shows now. How depends on the element:
 *  - `<img>`, `<picture>`, `<input type=image>`, `<video>` poster, SVG `<image>`: the source attribute(s). A `srcset`
 *    (and the `<source>` tags of a `<picture>`) would override `src`, so they are set or cleared too.
 *  - inline `<svg>`: its drawing is swapped for a single `<image>` that fills the viewBox. The element keeps its
 *    class, size and place, so the layout holds.
 *  - anything else with a CSS background (or `mask-image`, as icon sets use): an inline `!important` override.
 * What was there is kept here so the swap can be undone and `snapshot` can see through it.
 */
const SVG_NS = 'http://www.w3.org/2000/svg';
const CSS_URL = /url\(\s*(['"]?)(.*?)\1\s*\)/;

type CssMode = 'background' | 'mask';
interface Replaced {
  url: string;
  /** Original attribute values we overwrote (null = it was not set), per element (a picture touches several). */
  attrs: Map<Element, Map<string, string | null>>;
  /** Original inline values of the CSS properties we overwrote. */
  style: Map<string, { value: string; priority: string }>;
  hadStyleAttr: boolean;
  /** Inline SVG: the original drawing, and the `<image>` that stands in for it. */
  children?: Node[];
  stand?: Element;
  mode?: CssMode;
}

const replaced = new WeakMap<Element, Replaced>();

/** The address of the picture an edit put in place of the original, or null. */
export const imageOf = (el: Element): string | null => replaced.get(el)?.url ?? null;

/** Original values of this element's own attributes that the swap overwrote (null = was not set). */
export const replacedAttrs = (el: Element): ReadonlyMap<string, string | null> | undefined => replaced.get(el)?.attrs.get(el);

/** Original inline values of the CSS properties the swap overwrote ('' = was not set). */
export function replacedStyle(el: Element): Record<string, string> | undefined {
  const state = replaced.get(el);
  return state && Object.fromEntries(Array.from(state.style, ([prop, { value }]) => [prop, value]));
}

const isSvgRoot = (el: Element): boolean => el.localName === 'svg' && el.namespaceURI === SVG_NS;
const isInput = (el: Element): boolean => el.localName === 'input' && el.getAttribute('type')?.toLowerCase() === 'image';
const pictureOf = (el: Element): Element | null => {
  const parent = el.parentElement;
  return parent?.localName === 'picture' && (el.localName === 'img' || el.localName === 'source') ? parent : null;
};

/** The first CSS picture an element shows: a background, or a mask (icon sets draw icons that way). */
export function cssImage(el: Element): { mode: CssMode; url: string } | null {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (!style) return null;
  const background = CSS_URL.exec(style.backgroundImage);
  if (background) return { mode: 'background', url: background[2] ?? '' };
  const mask = CSS_URL.exec(style.maskImage || style.getPropertyValue('-webkit-mask-image'));
  return mask ? { mode: 'mask', url: mask[2] ?? '' } : null;
}

/** A CSS `url("...")` value for an address, safe against quotes and newlines in it. */
export const cssUrl = (url: string): string => `url("${url.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\a ')}")`;

/** What a `::before` / `::after` draws: an icon-font glyph (text content), or a background or mask picture. */
export interface PseudoPicture {
  kind: 'glyph' | CssMode;
  /** Address of the picture; empty for a glyph. */
  url: string;
}

/**
 * The picture one pseudo-element draws, or null when it draws none (or is not generated). Icon fonts put a character
 * from a custom font in `content`, so there is no address; only a replacement picture can stand in for it.
 */
export function pseudoPicture(el: Element, part: PseudoPart): PseudoPicture | null {
  const style = el.ownerDocument.defaultView?.getComputedStyle(el, `::${part}`);
  if (!style || style.display === 'none') return null;
  const background = CSS_URL.exec(style.backgroundImage)?.[2];
  const mask = CSS_URL.exec(style.maskImage || style.getPropertyValue('-webkit-mask-image'))?.[2];
  // A glyph with a background is either an icon over a picture or our own replacement (it keeps the glyph, transparent).
  if (/^(["'])(.*)\1$/s.exec(style.content)?.[2]?.trim()) return { kind: 'glyph', url: background ?? '' };
  if (background !== undefined) return { kind: 'background', url: background };
  return mask !== undefined ? { kind: 'mask', url: mask } : null;
}

/** Attribute writes for the element types whose picture is an attribute; null for the others. */
function attributeWrites(el: Element, url: string): [Element, string, string | null][] | null {
  const picture = pictureOf(el);
  if (picture) {
    return Array.from(picture.querySelectorAll(':scope > source, :scope > img'), (part): [Element, string, string | null][] =>
      part.localName === 'source' ? [[part, 'srcset', url]] : [[part, 'src', url], [part, 'srcset', null], [part, 'sizes', null]],
    ).flat();
  }
  if (el.localName === 'img') return [[el, 'src', url], [el, 'srcset', null], [el, 'sizes', null]];
  if (isInput(el)) return [[el, 'src', url]];
  if (el.localName === 'video') return [[el, 'poster', url]];
  if (el.localName === 'image') return [[el, !el.hasAttribute('href') && el.hasAttribute('xlink:href') ? 'xlink:href' : 'href', url]];
  return null;
}

/** The element's own attributes that hold its picture (the picture field edits them, not the attribute list). */
export const pictureAttributes = (el: Element): string[] =>
  (attributeWrites(el, '') ?? []).filter(([target]) => target === el).map(([, name]) => name);

function writeAttributes(state: Replaced, writes: [Element, string, string | null][]): void {
  for (const [target, name, value] of writes) {
    const originals = state.attrs.get(target) ?? new Map<string, string | null>();
    state.attrs.set(target, originals);
    if (!originals.has(name)) originals.set(name, target.getAttribute(name));
    if (target.getAttribute(name) === value) continue;
    if (value === null) target.removeAttribute(name);
    else target.setAttribute(name, value);
  }
}

/** Size of an inline SVG's drawing area, as `x y width height`. */
function viewBoxOf(svg: Element): [number, number, number, number] {
  const box = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (box.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0) return box as [number, number, number, number];
  const rect = svg.getBoundingClientRect();
  return [0, 0, rect.width || Number.parseFloat(svg.getAttribute('width') ?? '') || 100, rect.height || Number.parseFloat(svg.getAttribute('height') ?? '') || 100];
}

function swapSvg(svg: Element, state: Replaced, url: string): void {
  if (!state.stand) {
    const [x, y, width, height] = viewBoxOf(svg);
    const stand = svg.ownerDocument.createElementNS(SVG_NS, 'image');
    for (const [name, value] of Object.entries({ x, y, width, height, preserveAspectRatio: 'xMidYMid meet' })) stand.setAttribute(name, String(value));
    state.children = Array.from(svg.childNodes);
    state.stand = stand;
  }
  if (state.stand.parentNode !== svg || svg.childNodes.length !== 1) svg.replaceChildren(state.stand); // the page redrew it
  if (state.stand.getAttribute('href') !== url) state.stand.setAttribute('href', url);
}

function writeStyle(el: Element, state: Replaced, url: string): void {
  const inline = (el as HTMLElement).style;
  const value = cssUrl(url);
  const writes: [string, string][] =
    state.mode === 'mask'
      ? [['mask-image', 'none'], ['-webkit-mask-image', 'none'], ['background-image', value], ['background-size', 'contain'], ['background-repeat', 'no-repeat'], ['background-position', 'center']]
      : [['background-image', value]];
  for (const [prop, next] of writes) {
    if (!state.style.has(prop)) state.style.set(prop, { value: inline.getPropertyValue(prop), priority: inline.getPropertyPriority(prop) });
    if (inline.getPropertyValue(prop) !== next || inline.getPropertyPriority(prop) !== 'important') inline.setProperty(prop, next, 'important');
  }
}

/** Show `url` in place of the element's own picture. Safe to call again (the engine does, every pass). */
export function setImage(el: Element, url: string): void {
  let state = replaced.get(el);
  if (!state) {
    const css = cssImage(el);
    state = { url, attrs: new Map(), style: new Map(), hadStyleAttr: el.hasAttribute('style'), mode: css?.mode };
    replaced.set(el, state);
  }
  state.url = url;
  const writes = attributeWrites(el, url);
  if (writes) writeAttributes(state, writes);
  else if (isSvgRoot(el)) swapSvg(el, state, url);
  else writeStyle(el, state, url);
}

/** Put the original picture back. */
export function clearImage(el: Element): void {
  const state = replaced.get(el);
  if (!state) return;
  replaced.delete(el);
  for (const [target, originals] of state.attrs) {
    for (const [name, value] of originals) {
      if (value === null) target.removeAttribute(name);
      else target.setAttribute(name, value);
    }
  }
  if (state.children) el.replaceChildren(...state.children);
  const inline = (el as HTMLElement).style;
  for (const [prop, { value, priority }] of state.style) {
    if (value) inline.setProperty(prop, value, priority);
    else inline.removeProperty(prop);
  }
  if (!state.hadStyleAttr && state.style.size && !inline.length) el.removeAttribute('style');
}
