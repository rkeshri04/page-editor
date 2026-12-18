import { hide, hiddenDisplay, isHidden, setHiddenDisplay, unhide } from './hide';
import { clearImage, imageOf, replacedAttrs, replacedStyle, setImage } from './image';
import { isOwnAttr } from './marker';
import { isLocked, lock, lockedHref, lockedStyle, setLockedHref, unlock } from './lock';
import type { Changes, ElementState } from './types';

/** Snapshot an element's editable state. Style is read from the inline `style` attribute only. */
export function snapshot(el: Element): ElementState {
  const attrs: Record<string, string> = {};
  for (const attr of Array.from(el.attributes)) {
    if (attr.name !== 'style' && !isOwnAttr(attr.name)) attrs[attr.name] = attr.value;
  }
  const style: Record<string, string> = {};
  const inline = (el as HTMLElement).style;
  if (inline) {
    for (let i = 0; i < inline.length; i++) {
      const prop = inline.item(i);
      style[prop] = inline.getPropertyValue(prop);
    }
  }
  // A locked element has no `href` and some pinned inline styles; report it as it was before locking.
  const href = lockedHref(el);
  if (href !== undefined) {
    if (href !== null) attrs.href = href;
    for (const [prop, value] of Object.entries(lockedStyle(el) ?? {})) {
      if (value) style[prop] = value;
      else delete style[prop];
    }
  }
  // Our own changes (hiding, a swapped picture) are reported as they were, so they never show up as edits by hand.
  const hiddenWas = hiddenDisplay(el);
  if (hiddenWas !== undefined) {
    if (hiddenWas) style.display = hiddenWas;
    else delete style.display;
  }
  for (const [name, value] of replacedAttrs(el) ?? []) {
    if (value === null) delete attrs[name];
    else attrs[name] = value;
  }
  for (const [prop, value] of Object.entries(replacedStyle(el) ?? {})) {
    if (value) style[prop] = value;
    else delete style[prop];
  }
  return {
    text: el.children.length === 0 ? (el.textContent ?? '') : null,
    attrs,
    style,
    removed: isHidden(el),
    blockClick: isLocked(el),
    image: imageOf(el),
  };
}

/** Keys of `after` that changed from `before`, with `null` for keys that disappeared. */
function diffMap(before: Record<string, string>, after: Record<string, string>): Record<string, string | null> | undefined {
  const out: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(after)) {
    if (before[key] !== value) out[key] = value;
  }
  for (const key of Object.keys(before)) {
    if (!(key in after)) out[key] = null;
  }
  return Object.keys(out).length ? out : undefined;
}

/** What changed between two snapshots. Fields that did not change are left out. */
export function diff(before: ElementState, after: ElementState): Changes {
  const changes: Changes = {};
  if (after.text !== null && before.text !== after.text) changes.text = after.text;
  const attrs = diffMap(before.attrs, after.attrs);
  if (attrs) changes.attrs = attrs;
  const style = diffMap(before.style, after.style);
  if (style) changes.style = style;
  if (after.removed !== before.removed) changes.removed = after.removed;
  if (after.blockClick !== before.blockClick) changes.blockClick = after.blockClick;
  if (after.image !== before.image) changes.image = after.image;
  return changes;
}

/** The `value` attribute only sets a form field's default; once the field has been used, the property wins. */
function syncValue(el: Element, value: string | null): void {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const next = value ?? '';
    if (el.value !== next) el.value = next;
  }
}

/** Apply saved changes to an element. `pseudo` pictures are not applied here: they are stylesheet rules (see `content/rules.ts`). Hiding goes last, so the other changes are in place whenever it is shown again. */
export function apply(el: Element, changes: Changes): void {
  if (changes.text !== undefined && el.textContent !== changes.text) {
    el.textContent = changes.text;
    if (el instanceof HTMLTextAreaElement) el.value = changes.text;
  }
  for (const [name, value] of Object.entries(changes.attrs ?? {})) {
    if (name === 'href' && isLocked(el)) setLockedHref(el, value);
    else if (value === null) el.removeAttribute(name);
    else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    if (name === 'value') syncValue(el, value);
  }
  const inline = (el as HTMLElement).style;
  for (const [prop, value] of Object.entries(changes.style ?? {})) {
    if (prop === 'display' && isHidden(el)) setHiddenDisplay(el, value);
    else if (value === null) inline.removeProperty(prop);
    else if (inline.getPropertyValue(prop) !== value) inline.setProperty(prop, value);
  }
  if (typeof changes.image === 'string') setImage(el, changes.image);
  else if (changes.image === null) clearImage(el);
  if (changes.removed) hide(el);
  else if (changes.removed === false) unhide(el);
  if (changes.blockClick) lock(el);
  else if (changes.blockClick === false) unlock(el);
}
