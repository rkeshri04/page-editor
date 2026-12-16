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
}

/**
 * Apply `edits` now, then keep re-applying while the page changes (late renders, framework re-renders).
 * Applying is idempotent, so our own mutations settle after one extra pass. Stops after `timeoutMs`.
 */
export function startEngine(doc: Document, edits: Edit[], { timeoutMs = 20_000, minGapMs = 50 }: EngineOptions = {}): Engine {
  if (!edits.length) return { stop() {} };

  let lastRun = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const pass = () => {
    timer = undefined;
    lastRun = Date.now();
    for (const edit of edits) {
      try {
        const el = resolveElement(doc, edit.selector, edit.fallbacks);
        if (el) apply(el, edit.changes);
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
    observer.disconnect();
    clearTimeout(timer);
    clearTimeout(deadline);
  };
  const deadline = setTimeout(stop, timeoutMs);

  pass();
  observer.observe(doc, { childList: true, subtree: true, attributes: true, characterData: true });
  return { stop };
}
