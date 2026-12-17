/**
 * "Hide": `display: none !important` set inline. The element stays in the page (unlike removing it, this can't
 * break a framework that owns the node, can be found and edited later, and nothing shifts). The element's own inline
 * `display` is kept here so it can be restored and still read by `snapshot` (no phantom style diffs).
 */
interface Hidden {
  /** Inline `display` before hiding, with its priority (empty = not set). */
  value: string;
  priority: string;
  /** Whether the element had a `style` attribute before hiding. */
  hadStyleAttr: boolean;
}

const hidden = new WeakMap<Element, Hidden>();

export const isHidden = (el: Element): boolean => hidden.has(el);

/** The inline `display` the element had before hiding ('' when none), or undefined when it is not hidden. */
export const hiddenDisplay = (el: Element): string | undefined => hidden.get(el)?.value;

const inlineOf = (el: Element) => (el as HTMLElement).style as CSSStyleDeclaration | undefined;

/** Hide the element, and hide it again if the page has since set its `display` to something else. */
export function hide(el: Element): void {
  const inline = inlineOf(el);
  if (!inline) return;
  const ours = inline.getPropertyValue('display') === 'none' && inline.getPropertyPriority('display') === 'important';
  const state = hidden.get(el);
  if (ours && state) return;
  // Whatever the page set is the element's own display now (nothing, if it already looked hidden by us).
  const own = ours ? { value: '', priority: '' } : { value: inline.getPropertyValue('display'), priority: inline.getPropertyPriority('display') };
  if (state) Object.assign(state, own);
  else hidden.set(el, { ...own, hadStyleAttr: el.hasAttribute('style') });
  if (!ours) inline.setProperty('display', 'none', 'important');
}

export function unhide(el: Element): void {
  const state = hidden.get(el);
  const inline = inlineOf(el);
  if (!state || !inline) return;
  hidden.delete(el);
  if (state.value) inline.setProperty('display', state.value, state.priority);
  else inline.removeProperty('display');
  if (!state.hadStyleAttr && !inline.length) el.removeAttribute('style');
}

/** An edit set `display` while the element is hidden: it becomes the display to restore, the hiding stays. */
export function setHiddenDisplay(el: Element, value: string | null): void {
  const state = hidden.get(el);
  if (state) Object.assign(state, { value: value ?? '', priority: '' });
}
