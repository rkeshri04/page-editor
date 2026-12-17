import type { Edit } from '../shared/types';

/** CSS selectors of the elements the edits end up hiding (the last word on each element wins). */
export function hiddenSelectors(edits: Edit[]): string[] {
  const state = new Map<string, boolean>();
  for (const { selector, changes } of edits) if (changes.removed !== undefined) state.set(selector, changes.removed);
  return Array.from(state).filter(([, hidden]) => hidden).map(([selector]) => selector);
}

interface Sheet {
  rules: CSSStyleSheet;
  remove(): void;
}

/** A stylesheet of our own. Adopted when possible (page CSP and DOM scripts can't touch it), else a `<style>`. */
function createSheet(doc: Document): Sheet | null {
  try {
    const rules = new (doc.defaultView as Window & typeof globalThis).CSSStyleSheet();
    doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, rules];
    return { rules, remove: () => (doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== rules)) };
  } catch {
    const style = doc.createElement('style');
    doc.documentElement.append(style);
    if (!style.sheet) {
      style.remove(); // blocked by the page's policy
      return null;
    }
    return { rules: style.sheet, remove: () => style.remove() };
  }
}

/**
 * Hide the elements before they are ever drawn, with a stylesheet rule per selector. The engine hides them inline too
 * (that also covers elements found by XPath), but a rule can't be undone by the page rewriting `style`, and it has
 * no flash of the original while edits load. Returns a handle to take the rules away again.
 */
export function installHideRules(doc: Document, edits: Edit[]): { remove(): void } {
  const selectors = hiddenSelectors(edits);
  const sheet = selectors.length ? createSheet(doc) : null;
  if (!sheet) return { remove() {} };
  for (const selector of selectors) {
    try {
      sheet.rules.insertRule(`${selector} { display: none !important; }`, sheet.rules.cssRules.length);
    } catch {
      // A selector the browser rejects: the engine still hides it by element.
    }
  }
  return { remove: sheet.remove };
}
