import type { Changes, ElementState } from './types';

/** Snapshot an element's editable state. Style is read from the inline `style` attribute only. */
export function snapshot(el: Element): ElementState {
  const attrs: Record<string, string> = {};
  for (const attr of Array.from(el.attributes)) {
    if (attr.name !== 'style') attrs[attr.name] = attr.value;
  }
  const style: Record<string, string> = {};
  const inline = (el as HTMLElement).style;
  if (inline) {
    for (let i = 0; i < inline.length; i++) {
      const prop = inline.item(i);
      style[prop] = inline.getPropertyValue(prop);
    }
  }
  return {
    text: el.children.length === 0 ? (el.textContent ?? '') : null,
    attrs,
    style,
    removed: false,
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
  if (after.removed && !before.removed) changes.removed = true;
  return changes;
}

/** Apply saved changes to an element. Removal wins over everything else. */
export function apply(el: Element, changes: Changes): void {
  if (changes.removed) {
    el.remove();
    return;
  }
  if (changes.text !== undefined && el.textContent !== changes.text) el.textContent = changes.text;
  for (const [name, value] of Object.entries(changes.attrs ?? {})) {
    if (value === null) el.removeAttribute(name);
    else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }
  const inline = (el as HTMLElement).style;
  for (const [prop, value] of Object.entries(changes.style ?? {})) {
    if (value === null) inline.removeProperty(prop);
    else if (inline.getPropertyValue(prop) !== value) inline.setProperty(prop, value);
  }
}
