import { apply } from '../shared/diff';
import { resolveElement } from '../shared/selector';
import type { Edit } from '../shared/types';

export interface EngineOptions {
  /** How long after start the page is watched closely (and counts as still being searched). */
  settleMs?: number;
  /** Minimum gap between two passes while settling, so a framework that fights back can't spin the CPU. */
  minGapMs?: number;
  /** Minimum gap once settled. Watching never ends: lazy loaders and late re-renders can undo an edit at any time. */
  slowGapMs?: number;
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
export function startEngine(doc: Document, edits: Edit[], { settleMs = 20_000, minGapMs = 50, slowGapMs = 1_000 }: EngineOptions = {}): Engine {
  const matched = new Set<string>();
  if (!edits.length) return { stop() {}, flush() {}, matched, searching: false };

  /** Elements already found. Reused while attached, so a later change to the page can't move an edit to a lookalike. */
  const found = new Map<string, Element>();
  let searching = true;
  let lastRun = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const pass = () => {
    timer = undefined;
    lastRun = Date.now();
    for (const edit of edits) {
      try {
        let el = found.get(edit.id);
        if (!el?.isConnected) {
          el = resolveElement(doc, edit.selector, edit.fallbacks) ?? undefined;
          if (el) found.set(edit.id, el);
        }
        if (el) {
          matched.add(edit.id);
          apply(el, edit.changes);
        }
      } catch {
        // A bad edit must never break the page or the other edits.
      }
    }
  };

  const observer = new MutationObserver(() => {
    if (timer !== undefined) return;
    const wait = lastRun + (searching ? minGapMs : slowGapMs) - Date.now();
    if (wait <= 0) pass();
    else timer = setTimeout(pass, wait);
  });

  const settled = setTimeout(() => (searching = false), settleMs);

  pass();
  observer.observe(doc, { childList: true, subtree: true, attributes: true, characterData: true });
  return {
    stop() {
      searching = false;
      observer.disconnect();
      clearTimeout(timer);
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
