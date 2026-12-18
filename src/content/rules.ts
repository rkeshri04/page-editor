import { cssUrl } from '../shared/image';
import { APPLIED_ATTR, PREVIEW_ATTR } from '../shared/marker';
import type { Edit, PseudoPart } from '../shared/types';

/** How long pictures stay covered while their edits load. After this nothing is left invisible. */
export const COVER_MS = 1500;

const PARTS: PseudoPart[] = ['before', 'after'];

/** Last word wins per key. Returns the keys whose last value passes `keep`. */
function lastWords<T>(entries: Iterable<[string, T]>, keep: (value: T) => boolean): string[] {
  const state = new Map<string, T>();
  for (const [key, value] of entries) state.set(key, value);
  return Array.from(state).filter(([, value]) => keep(value)).map(([key]) => key);
}

/** CSS selectors of the elements the edits end up hiding (the last word on each element wins). */
export function hiddenSelectors(edits: Edit[]): string[] {
  return lastWords(edits.filter((e) => e.changes.removed !== undefined).map((e): [string, boolean] => [e.selector, e.changes.removed!]), Boolean);
}

/** Selectors of elements whose own picture an edit swaps (the last word wins; a restore is not a swap). */
export function swappedSelectors(edits: Edit[]): string[] {
  return lastWords(edits.filter((e) => e.changes.image !== undefined).map((e): [string, string | null] => [e.selector, e.changes.image!]), (image) => image !== null);
}

export interface PseudoImage {
  selector: string;
  part: PseudoPart;
  url: string;
}

/** The pictures the edits put on `::before` / `::after`, one per element and part (the last word wins). */
export function pseudoImages(edits: Edit[]): PseudoImage[] {
  const latest = new Map<string, PseudoImage>();
  for (const { selector, changes } of edits) {
    for (const part of PARTS) {
      const url = changes.pseudo?.[part];
      if (url !== undefined) latest.set(`${part}\n${selector}`, { selector, part, url });
    }
  }
  return Array.from(latest.values());
}

/**
 * The declarations that show a picture where a pseudo-element drew something else. Its box stays as it was: an icon
 * glyph keeps its `content` (made transparent) so the box keeps the glyph's size, and a mask is switched off so the
 * picture is not cut to its shape.
 */
const pseudoDeclarations = (url: string): string =>
  [
    'color: transparent', '-webkit-text-fill-color: transparent', 'text-shadow: none',
    'mask-image: none', '-webkit-mask-image: none',
    `background-image: ${cssUrl(url)}`, 'background-size: contain', 'background-repeat: no-repeat', 'background-position: center',
  ].map((declaration) => `${declaration} !important;`).join(' ');

/** A selector the browser accepts as a whole. Checked first, so what we paste into a rule can't break out of it. */
function isValidSelector(doc: Document, selector: string): boolean {
  try {
    doc.createDocumentFragment().querySelector(selector);
    return true;
  } catch {
    return false;
  }
}

interface Sheet {
  rules: CSSStyleSheet;
  remove(): void;
}

/** A stylesheet of our own. Adopted when possible (page CSP and DOM scripts can't touch it), else a `<style>`. */
function createSheet(doc: Document): Sheet | null {
  try {
    const rules = new (doc.defaultView as Window & typeof globalThis).CSSStyleSheet();
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, rules];
    return { rules, remove: () => (doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== rules)) };
  } catch {
    const style = doc.createElement('style');
    doc.documentElement.append(style);
    if (!style.sheet) {
      style.remove(); // blocked by the page's policy
      return null;
    }
    return { rules: style.sheet, remove: () => style.remove() };
  }
}

/** A sheet holding `rules`; ones the browser rejects are skipped. Null when there is nothing to hold. */
function installSheet(doc: Document, rules: string[]): Sheet | null {
  const sheet = rules.length ? createSheet(doc) : null;
  if (!sheet) return null;
  for (const rule of rules) {
    try {
      sheet.rules.insertRule(rule, sheet.rules.cssRules.length);
    } catch {
      // A rule the browser rejects: the engine still applies the edit by element.
    }
  }
  return sheet;
}

const valid = (doc: Document, selectors: string[]): string[] => selectors.filter((selector) => isValidSelector(doc, selector));

export interface Rules {
  /** Take every rule away. */
  remove(): void;
  /**
   * Keep only the pictures on `::before` / `::after`, for while the editor is open: hide and cover rules would fight
   * its preview, but a picture rule steps aside for the part the editor previews (see `createPreview`).
   */
  keepPicturesOnly(): void;
}

/** The text of every rule the edits need, by kind (each kind is its own sheet, so it can be taken away on its own). */
export interface RuleSet {
  hide: string[];
  pictures: string[];
  cover: string[];
}

export const isEmptyRuleSet = (set: RuleSet): boolean => !set.hide.length && !set.pictures.length && !set.cover.length;

export function buildRules(doc: Document, edits: Edit[]): RuleSet {
  return {
    hide: valid(doc, hiddenSelectors(edits)).map((selector) => `${selector} { display: none !important; }`),
    pictures: pseudoImages(edits)
      .filter(({ selector }) => isValidSelector(doc, selector))
      .map(({ selector, part, url }) => `:is(${selector}):not([${PREVIEW_ATTR}~="${part}"])::${part} { ${pseudoDeclarations(url)} }`),
    cover: valid(doc, swappedSelectors(edits)).map((selector) => `:is(${selector}):not([${APPLIED_ATTR}]) { visibility: hidden !important; }`),
  };
}

/**
 * The extension's stylesheet, from the rules `buildRules` made of the enabled edits. It applies before first paint
 * and the page can't undo it:
 *  - hidden elements: `display: none`;
 *  - pictures on `::before` / `::after`: the replacement drawn in the same box (only a rule can style these);
 *  - pictures an element shows itself (`<img>`, `<video>`, inline `<svg>`, backgrounds): CSS can't swap them, so they are
 *    kept invisible until the engine has applied the edit (it sets `APPLIED_ATTR`), or for `COVER_MS` at most.
 * A picture rule skips a part the editor is previewing (listed in `PREVIEW_ATTR`), so the preview shows instead.
 * Rules need a CSS selector, so an edit found only through its XPath fallback gets none; the engine still applies it.
 */
export function installRules(doc: Document, set: RuleSet): Rules {
  const hide = installSheet(doc, set.hide);
  const pictures = installSheet(doc, set.pictures);
  const cover = installSheet(doc, set.cover);
  const lift = cover ? setTimeout(cover.remove, COVER_MS) : undefined;
  const keepPicturesOnly = () => {
    clearTimeout(lift);
    hide?.remove();
    cover?.remove();
  };
  return {
    keepPicturesOnly,
    remove() {
      keepPicturesOnly();
      pictures?.remove();
    },
  };
}

/**
 * The editor's live preview of pictures on `::before` / `::after` of the element being edited. The element's
 * `PREVIEW_ATTR` lists the parts previewed, so the saved picture rules step aside for exactly those parts.
 */
export interface Preview {
  /** Show these pictures (parts not listed show as they are). */
  show(images: Partial<Record<PseudoPart, string>>): void;
  clear(): void;
}

export function createPreview(doc: Document, el: Element): Preview {
  let sheet: Sheet | null = null;
  const clear = () => {
    sheet?.remove();
    sheet = null;
    el.removeAttribute(PREVIEW_ATTR);
  };
  return {
    clear,
    show(images) {
      clear();
      const parts = PARTS.filter((part) => images[part]);
      if (!parts.length) return;
      el.setAttribute(PREVIEW_ATTR, parts.join(' '));
      sheet = installSheet(doc, parts.map((part) => `[${PREVIEW_ATTR}~="${part}"]::${part} { ${pseudoDeclarations(images[part]!)} }`));
    },
  };
}
