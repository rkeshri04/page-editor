/** Selector generation and resolution. Prefers ids and data-* attributes, avoids hashed classes. */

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

function matchCount(doc: Document, selector: string): number {
  try {
    return doc.querySelectorAll(selector).length;
  } catch {
    return 0;
  }
}

function isUnique(el: Element, selector: string): boolean {
  const doc = el.ownerDocument;
  return matchCount(doc, selector) === 1 && doc.querySelector(selector) === el;
}

function dataAttribute(el: Element): string | null {
  for (const attr of Array.from(el.attributes)) {
    if (attr.name.startsWith('data-') && attr.value && attr.value.length <= 60) {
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

/** Shortest child-combinator CSS selector, walking up from `el` until it matches only `el`. */
export function generateSelector(el: Element): string {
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

function queryXPath(doc: Document, xpath: string): Element | null {
  try {
    const result = doc.evaluate(xpath, doc, null, 9 /* FIRST_ORDERED_NODE_TYPE */, null);
    return result.singleNodeValue instanceof Element ? result.singleNodeValue : null;
  } catch {
    return null;
  }
}

/** Find the element: CSS selector first, then each XPath fallback. Null when nothing matches. */
export function resolveElement(doc: Document, selector: string, fallbacks: string[] = []): Element | null {
  try {
    const found = doc.querySelector(selector);
    if (found) return found;
  } catch {
    // Invalid selector: fall through to the fallbacks.
  }
  for (const xpath of fallbacks) {
    const found = queryXPath(doc, xpath);
    if (found) return found;
  }
  return null;
}
