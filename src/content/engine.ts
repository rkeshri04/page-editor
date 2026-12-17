import { apply } from '../shared/diff';
import { resolveElement } from '../shared/selector';
import type { Edit } from '../shared/types';

export interface EngineOptions {
  /** Stop watching the page this long after start. */
  timeoutMs?: number;
  /** Minimum gap between two passes, so a framework that fights back can't spin the CPU. */
  minGapMs?: number;
}

export interface Engine {
  stop(): void;
  /** Ids of edits whose element has been found at least once (a removed element still counts). */
  readonly matched: ReadonlySet<string>;
  /** True while the page is still being watched, so an unmatched edit may yet appear. */
  readonly running: boolean;
}

/**
 * Apply `edits` now, then keep re-applying while the page changes (late renders, framework re-renders).
 * Applying is idempotent, so our own mutations settle after one extra pass. Stops after `timeoutMs`.
 */
export function startEngine(doc: Document, edits: Edit[], { timeoutMs = 20_000, minGapMs = 50 }: EngineOptions = {}): Engine {
  const matched = new Set<string>();
  if (!edits.length) return { stop() {}, matched, running: false };

  /** Elements already found. Reused while attached, so a later edit to the page can't move an edit to a lookalike. */
  const found = new Map<string, Element>();
  let running = true;
  let lastRun = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const pass = () => {
    timer = undefined;
    lastRun = Date.now();
    for (const edit of edits) {
      try {
        // Removed elements are gone for good; there is nothing left to look up.
        if (edit.changes.removed && matched.has(edit.id)) continue;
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
    const wait = lastRun + minGapMs - Date.now();
    if (wait <= 0) pass();
    else timer = setTimeout(pass, wait);
  });

  const stop = () => {
    running = false;
    observer.disconnect();
    clearTimeout(timer);
    clearTimeout(deadline);
  };
  const deadline = setTimeout(stop, timeoutMs);

  pass();
  observer.observe(doc, { childList: true, subtree: true, attributes: true, characterData: true });
  return {
    stop,
    matched,
    get running() {
      return running;
    },
  };
}
