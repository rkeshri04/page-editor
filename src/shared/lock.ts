/**
 * "Disable click": the element stops reacting to clicks. Links get `href="javascript:void(0)"`, so the browser's
 * status bar shows that instead of the real address (the original is kept here so it can be restored and still
 * read by `snapshot`). The click guard means the URL never runs. Color, underline and cursor are pinned inline
 * if they would change, so the element looks the same.
 */
interface Lock {
  /** The original `href`, or null when the element had none. */
  href: string | null;
  /** Inline values of the pinned style properties before locking (empty string = not set). */
  pinned: Record<string, string>;
  /** Whether the element had a `style` attribute before locking. */
  hadStyleAttr: boolean;
}

const VOID_HREF = 'javascript:void(0)';
const LOOK = ['color', 'text-decoration', 'cursor'] as const;
const locks = new WeakMap<Element, Lock>();
const guarded = new WeakSet<Window>();
const EVENTS = ['click', 'auxclick', 'dblclick', 'mousedown', 'pointerdown'];

/** Block the page's handlers and default actions for events that start inside a locked element. */
function guard(win: Window): void {
  if (guarded.has(win)) return;
  guarded.add(win);
  const block = (event: Event) => {
    if (!event.composedPath().some((node) => node instanceof Element && locks.has(node))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const type of EVENTS) win.addEventListener(type, block, true);
}

export const isLocked = (el: Element): boolean => locks.has(el);

/** The lock's saved `href` (null if none), or undefined when the element is not locked. */
export const lockedHref = (el: Element): string | null | undefined => locks.get(el)?.href;

/** Original inline values of the properties pinned by the lock, for `snapshot` to see through it. */
export const lockedStyle = (el: Element): Record<string, string> | undefined => locks.get(el)?.pinned;

export function lock(el: Element): void {
  if (locks.has(el)) return;
  const win = el.ownerDocument.defaultView;
  if (!win) return;
  guard(win);
  const inline = (el as HTMLElement).style;
  const before = LOOK.map((prop) => win.getComputedStyle(el).getPropertyValue(prop));
  const state: Lock = { href: el.getAttribute('href'), pinned: {}, hadStyleAttr: el.hasAttribute('style') };
  if (state.href !== null) el.setAttribute('href', VOID_HREF);
  locks.set(el, state);
  if (!inline) return;
  const after = win.getComputedStyle(el);
  LOOK.forEach((prop, i) => {
    if (after.getPropertyValue(prop) === before[i]) return;
    state.pinned[prop] = inline.getPropertyValue(prop);
    inline.setProperty(prop, before[i]!);
  });
}

export function unlock(el: Element): void {
  const state = locks.get(el);
  if (!state) return;
  locks.delete(el);
  const inline = (el as HTMLElement).style;
  for (const [prop, value] of Object.entries(state.pinned)) {
    if (value) inline.setProperty(prop, value);
    else inline.removeProperty(prop);
  }
  if (!state.hadStyleAttr && !inline.length) el.removeAttribute('style');
  if (state.href !== null) el.setAttribute('href', state.href);
}

/** Change the remembered `href` of a locked element (an edit set `href` while it is locked). */
export function setLockedHref(el: Element, href: string | null): void {
  const state = locks.get(el);
  if (state) state.href = href;
}
