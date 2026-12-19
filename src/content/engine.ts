import { apply } from '../shared/diff';
import { APPLIED_ATTR } from '../shared/marker';
import { resolveElement } from '../shared/selector';
import { isShadowPath } from '../shared/shadow';
import type { Edit } from '../shared/types';

const OBSERVED = { childList: true, subtree: true, attributes: true, characterData: true };
/** How often an edit inside a shadow root is looked for while the page is young. */
const RETRY_MS = 250;

export interface EngineOptions {
  /** How long after start the page is watched closely (and counts as still being searched). */
  settleMs?: number;
  /** Minimum gap between two passes while settling, so a framework that fights back can't spin the CPU. */
  minGapMs?: number;
  /** Minimum gap once settled. Watching never ends: lazy loaders and late re-renders can undo an edit at any time. */
  slowGapMs?: number;
  /** How many times per second the page may undo an edit and get it back at once, before the page wins and normal gaps apply. */
  urgentPerSecond?: number;
}

export interface Engine {
  /** Stop watching for good. */
  stop(): void;
  /** Apply every edit right now. */
  flush(): void;
  /** Ids of edits whose element has been found at least once. */
  readonly matched: ReadonlySet<string>;
  /** True while the page is young enough that an unmatched edit may yet appear. */
  readonly searching: boolean;
}

/**
 * Apply `edits` now, then keep re-applying while the page changes (late renders, framework re-renders, lazy loaders).
 * Applying is idempotent, so our own mutations settle after one extra pass. After `settleMs` passes run at most
 * once per `slowGapMs`.
 */
export function startEngine(doc: Document, edits: Edit[], { settleMs = 20_000, minGapMs = 50, slowGapMs = 1_000, urgentPerSecond = 20 }: EngineOptions = {}): Engine {
  const matched = new Set<string>();
  if (!edits.length) return { stop() {}, flush() {}, matched, searching: false };

  /** Elements already found. Reused while attached, so a later change to the page can't move an edit to a lookalike. */
  const found = new Map<string, Element>();
  let searching = true;
  let lastRun = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Urgent passes in the current one-second window. */
  let urgent = { count: 0, since: 0 };
  /** Shadow roots already watched: the document observer can't see inside them. */
  const watched = new WeakSet<ShadowRoot>();
  const watchRoot = (root: ShadowRoot) => {
    if (watched.has(root)) return;
    watched.add(root);
    observer.observe(root, OBSERVED);
  };
  /** Edits inside shadow roots. A root may be attached after its host (nothing to observe yet), so these are looked for again on a timer. */
  const inShadows = edits.filter((e) => isShadowPath(e.selector));
  let retry: ReturnType<typeof setTimeout> | undefined;
  const retryLater = () => {
    clearTimeout(retry);
    if (inShadows.some((e) => !found.get(e.id)?.isConnected)) retry = setTimeout(pass, searching ? RETRY_MS : slowGapMs);
  };

  const pass = () => {
    timer = undefined;
    lastRun = Date.now();
    for (const edit of edits) {
      try {
        let el = found.get(edit.id);
        if (!el?.isConnected) {
          el = resolveElement(doc, edit.selector, edit.fallbacks, watchRoot) ?? undefined;
          if (el) found.set(edit.id, el);
        }
        if (el) {
          matched.add(edit.id);
          apply(el, edit.changes);
          // Lifts the cover that kept a swapped picture invisible (see `rules.ts`).
          if (edit.changes.image && !el.hasAttribute(APPLIED_ATTR)) el.setAttribute(APPLIED_ATTR, '');
        }
      } catch {
        // A bad edit must never break the page or the other edits.
      }
    }
    retryLater();
  };

  /**
   * True when the page touched an element we already edited (rewrote an attribute or its text, or replaced it).
   * Observer callbacks run before the next paint, so fixing it right away means the original is never drawn.
   * A page that fights back gets `urgentPerSecond` of these, then the normal gaps.
   */
  const undone = (records: MutationRecord[]): boolean => {
    const edited = new Set(found.values());
    const hit = Array.from(edited).some((el) => !el.isConnected) || records.some((r) => {
      const node = r.target.nodeType === Node.ELEMENT_NODE ? (r.target as Element) : r.target.parentElement;
      return node !== null && edited.has(node) && r.attributeName !== APPLIED_ATTR;
    });
    if (!hit) return false;
    const now = Date.now();
    if (now - urgent.since >= 1000) urgent = { count: 0, since: now };
    return ++urgent.count <= urgentPerSecond;
  };

  const observer = new MutationObserver((records) => {
    if (undone(records)) {
      clearTimeout(timer);
      pass();
      return;
    }
    if (timer !== undefined) return;
    const wait = lastRun + (searching ? minGapMs : slowGapMs) - Date.now();
    if (wait <= 0) pass();
    else timer = setTimeout(pass, wait);
  });

  const settled = setTimeout(() => (searching = false), settleMs);

  pass();
  observer.observe(doc, OBSERVED);
  return {
    stop() {
      searching = false;
      observer.disconnect();
      clearTimeout(timer);
      clearTimeout(retry);
      clearTimeout(settled);
    },
    flush() {
      clearTimeout(timer);
      pass();
    },
    matched,
    get searching() {
      return searching;
    },
  };
}
