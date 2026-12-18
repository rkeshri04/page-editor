/**
 * Rules for the first frame after a reload. Saved edits come from extension storage, which can only be read
 * asynchronously, and on a reload the browser often paints the page (with pictures still decoded in memory) before
 * that read returns. So when the page goes away, the rules it had are left in the tab's `sessionStorage` for the
 * same address; the next load reads and deletes them at `document_start`, before any page script runs, and
 * installs them at once. The real rules replace them as soon as storage answers.
 *
 * Only built rule text is kept (no edit records), and only from `pagehide` until the next load starts.
 */
import type { RuleSet } from './rules';

const KEY = 'inspect-saver-early-rules';

interface Kept {
  href: string;
  rules: RuleSet;
}

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((v) => typeof v === 'string');
const isKept = (value: unknown): value is Kept => {
  const kept = value as Kept | null;
  return typeof kept?.href === 'string' && isStrings(kept.rules?.hide) && isStrings(kept.rules?.pictures) && isStrings(kept.rules?.cover);
};

/** Without the hash: a reload, or a jump to another anchor, is the same page. */
const pageOf = (href: string): string => href.split('#')[0]!;

/** Take the rules kept for this page, if any. Always removes them, so they never stay around for the page to see. */
export function takeEarlyRules(win: Window): RuleSet | null {
  try {
    const raw = win.sessionStorage.getItem(KEY);
    if (raw === null) return null;
    win.sessionStorage.removeItem(KEY);
    const kept: unknown = JSON.parse(raw);
    return isKept(kept) && pageOf(kept.href) === pageOf(win.location.href) ? kept.rules : null;
  } catch {
    return null; // storage blocked, or a bad value
  }
}

/** Keep `rules` for the next load of this page. Too big or blocked storage: skipped (the page then loads as before). */
export function keepEarlyRules(win: Window, rules: RuleSet): void {
  try {
    win.sessionStorage.setItem(KEY, JSON.stringify({ href: win.location.href, rules } satisfies Kept));
  } catch {
    // Quota or blocked storage.
  }
}

/** Remove rules kept for a load that did not happen (the page came back from the back/forward cache instead). */
export function dropEarlyRules(win: Window): void {
  try {
    win.sessionStorage.removeItem(KEY);
  } catch {
    // Blocked storage.
  }
}
