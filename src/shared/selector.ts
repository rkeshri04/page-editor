/** Selector generation and resolution. Prefers ids and data-* attributes, avoids hashed classes. */
import { isOwnAttr } from './marker';
import { SHADOW_SEP, hostsOf, queryDeep } from './shadow';

const HASHED_PREFIX = /^(css|sc|jsx|emotion|svelte|styled|jss)-/i;

/** Heuristic for build-generated class names, which change between deploys. */
export function isHashedClass(name: string): boolean {
  if (HASHED_PREFIX.test(name) || /^[_$]/.test(name)) return true;
  if (/[-_]/.test(name)) return false;
  if (name.length >= 6 && /\d/.test(name) && /[a-z]/i.test(name)) return true;
  return name.length >= 5 && /[a-z][A-Z]/.test(name) && /[A-Z][a-z]/.test(name) && /[A-Z].*[A-Z]/.test(name);
}

export function escapeIdent(value: string): string {
  const escaped = value.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
  // A leading digit (or "-digit") must be written as a hex escape.
  return escaped.replace(/^(-?)(\d)/, (_, dash: string, digit: string) => `${dash}\\3${digit} `);
}

function escapeString(value: string): string {
  return value.replace(/["\\]/g, '\\$&');
}

/** The document or shadow root the element sits directly in: selectors are unique within it. */
function scopeOf(el: Element): ParentNode {
  const root = el.getRootNode();
  return 'querySelectorAll' in root ? (root as ParentNode) : el.ownerDocument;
}

function isUnique(el: Element, selector: string): boolean {
  try {
    const matches = scopeOf(el).querySelectorAll(selector);
    return matches.length === 1 && matches[0] === el;
  } catch {
    return false;
  }
}

function dataAttribute(el: Element): string | null {
  for (const attr of Array.from(el.attributes)) {
    if (attr.name.startsWith('data-') && !isOwnAttr(attr.name) && attr.value && attr.value.length <= 60 && !attr.value.includes('>>>')) {
      return `[${attr.name}="${escapeString(attr.value)}"]`;
    }
  }
  return null;
}

/** One path step: tag, plus a data-* attribute or stable classes, plus nth-of-type when siblings share the tag. */
function segment(el: Element): string {
  const tag = el.tagName.toLowerCase();
  if (tag === 'html' || tag === 'body') return tag;
  let step = tag + (dataAttribute(el) ?? '');
  if (step === tag) {
    const classes = Array.from(el.classList).filter((c) => !isHashedClass(c)).slice(0, 2);
    step += classes.map((c) => `.${escapeIdent(c)}`).join('');
  }
  const parent = el.parentElement;
  if (parent && Array.from(parent.children).some((s) => s !== el && s.tagName === el.tagName)) {
    step += `:nth-of-type(${Array.from(parent.children).filter((s) => s.tagName === el.tagName).indexOf(el) + 1})`;
  }
  return step;
}

/** Shortest child-combinator CSS selector, walking up from `el` until it matches only `el` (within its own shadow root). */
function generateLocalSelector(el: Element): string {
  let current: Element | null = el;
  let selector = '';
  while (current) {
    const id = current.id;
    if (id && !isHashedClass(id)) {
      const byId = `#${escapeIdent(id)}`;
      const candidate = selector ? `${byId} > ${selector}` : byId;
      if (isUnique(el, candidate)) return candidate;
    }
    selector = selector ? `${segment(current)} > ${selector}` : segment(current);
    if (isUnique(el, selector)) return selector;
    current = current.parentElement;
  }
  return selector;
}

/** The selector of `el`: one part per shadow root it sits in (outermost host first), joined with `SHADOW_SEP`. */
export function generateSelector(el: Element): string {
  return [...hostsOf(el), el].map(generateLocalSelector).join(SHADOW_SEP);
}

/** Absolute XPath, anchored on the nearest ancestor id when there is one. */
export function generateXPath(el: Element): string {
  const parts: string[] = [];
  let current: Element | null = el;
  while (current) {
    if (current.id) {
      parts.unshift(`*[@id="${current.id.replace(/"/g, '')}"]`);
      return `//${parts.join('/')}`;
    }
    const tag = current.tagName.toLowerCase();
    const same = current.parentElement
      ? Array.from(current.parentElement.children).filter((s) => s.tagName === current!.tagName)
      : [];
    parts.unshift(same.length > 1 ? `${tag}[${same.indexOf(current) + 1}]` : tag);
    current = current.parentElement;
  }
  return `/${parts.join('/')}`;
}

/** An XPath that finds the element by content instead of position. `uses` names what it relies on: "text" or attribute names. */
export interface Anchor {
  xpath: string;
  uses: string[];
}

/** Attributes that identify an element and rarely change, most telling first. */
const ANCHOR_ATTRS = ['name', 'href', 'src', 'alt', 'title', 'aria-label', 'role', 'type', 'placeholder', 'for'];
const MAX_ANCHOR_VALUE = 200;

/** An XPath string literal, or null when the value contains both kinds of quote. */
function xpathLiteral(value: string): string | null {
  if (!value.includes('"')) return `"${value}"`;
  return value.includes("'") ? null : `'${value}'`;
}

function isUniqueXPath(el: Element, xpath: string): boolean {
  try {
    const result = el.ownerDocument.evaluate(xpath, el.ownerDocument, null, 7 /* ORDERED_NODE_SNAPSHOT_TYPE */, null);
    return result.snapshotLength === 1 && result.snapshotItem(0) === el;
  } catch {
    return false;
  }
}

/**
 * Position-independent XPaths for the element (tag plus attributes, or tag plus its text), each unique on the page
 * right now. They still find the element after a sibling is added. Call this before the element is edited.
 */
export function generateAnchors(el: Element): Anchor[] {
  const tag = el.tagName.toLowerCase();
  const anchors: Anchor[] = [];

  let xpath = `//${tag}`;
  const used: string[] = [];
  for (const name of ANCHOR_ATTRS) {
    const value = el.getAttribute(name);
    const literal = value && value.length <= MAX_ANCHOR_VALUE ? xpathLiteral(value) : null;
    if (!literal) continue;
    xpath += `[@${name}=${literal}]`;
    used.push(name);
    if (isUniqueXPath(el, xpath)) {
      anchors.push({ xpath, uses: [...used] });
      break;
    }
    if (used.length === 3) break;
  }

  const text = el.children.length === 0 ? (el.textContent ?? '').replace(/\s+/g, ' ').trim() : '';
  const literal = text && text.length <= 80 ? xpathLiteral(text) : null;
  if (literal) {
    const byText = `//${tag}[normalize-space(.)=${literal}]`;
    if (isUniqueXPath(el, byText)) anchors.push({ xpath: byText, uses: ['text'] });
  }
  return anchors;
}

function queryXPath(doc: Document, xpath: string): Element | null {
  try {
    const result = doc.evaluate(xpath, doc, null, 9 /* FIRST_ORDERED_NODE_TYPE */, null);
    return result.singleNodeValue instanceof Element ? result.singleNodeValue : null;
  } catch {
    return null;
  }
}

/**
 * Find the element. Normally the CSS selector goes first, then each XPath fallback. A selector that counts
 * siblings (`:nth-of-type`) breaks when the page adds one, so there the fallbacks (anchors first) go first.
 * Selectors may cross shadow roots (see `shadow.ts`; `onRoot` hears of each one entered); XPath cannot, so those have no fallbacks.
 * Null when nothing matches.
 */
export function resolveElement(doc: Document, selector: string, fallbacks: string[] = [], onRoot?: (root: ShadowRoot) => void): Element | null {
  const byCss = () => queryDeep(doc, selector, onRoot);
  const byFallback = () => {
    for (const xpath of fallbacks) {
      const found = queryXPath(doc, xpath);
      if (found) return found;
    }
    return null;
  };
  return selector.includes(':nth-of-type') ? (byFallback() ?? byCss()) : (byCss() ?? byFallback());
}
