import { shadowRootOf } from './shadow';

/**
 * Editable text. An element with no child elements (and no shadow root drawing something else) owns all its text.
 * One that has children owns its first non-blank direct text node ("Hello <b>x</b>" edits "Hello "); the children stay.
 * The node we last wrote to is remembered, so clearing it to "" doesn't make the next pass pick another node.
 */
const edited = new WeakMap<Element, Text>();

function textNode(el: Element): Text | null {
  const known = edited.get(el);
  if (known?.parentNode === el) return known;
  for (const node of Array.from(el.childNodes)) {
    if (node instanceof Text && node.data.trim()) return node;
  }
  return null;
}

const ownsAllText = (el: Element): boolean => el.children.length === 0 && !shadowRootOf(el);

/** The text the element lets you edit, or null when it has none (children only, a shadow root, ...). */
export function getText(el: Element): string | null {
  if (ownsAllText(el)) return el.textContent ?? '';
  return el.children.length ? (textNode(el)?.data ?? null) : null;
}

export function setText(el: Element, text: string): void {
  if (ownsAllText(el)) {
    if (el.textContent !== text) el.textContent = text;
    return;
  }
  const node = textNode(el);
  if (!node) return;
  if (node.data !== text) node.data = text;
  edited.set(el, node);
}
