/**
 * Shadow DOM support. An element inside shadow roots is addressed by one CSS selector per root, joined with
 * `SHADOW_SEP` ("host >>> inner"): CSS selectors, `querySelector` and `elementsFromPoint` all stop at a shadow boundary.
 */

export const SHADOW_SEP = ' >>> ';

export function isShadowRoot(node: Node): node is ShadowRoot {
  return node.nodeType === 11 && 'host' in node;
}

const HTML_NS = 'http://www.w3.org/1999/xhtml';

type DomApi = { dom?: { openOrClosedShadowRoot?(el: Element): ShadowRoot | null } };

/**
 * The element's shadow root, closed ones included (extensions may read them: `openOrClosedShadowRoot` on Firefox, `dom` on
 * Chrome). Read from the globals, not the `api` shim, so modules that import this still load where there is no extension API.
 */
export function shadowRootOf(el: Element): ShadowRoot | null {
  const g = globalThis as { browser?: DomApi; chrome?: DomApi };
  const firefox = (el as { openOrClosedShadowRoot?: ShadowRoot | null }).openOrClosedShadowRoot;
  if (firefox) return firefox;
  // Chrome's call throws for anything but an HTML element (an SVG icon, say), and only HTML elements can host a root anyway.
  const chrome = el.namespaceURI === HTML_NS ? (g.browser ?? g.chrome)?.dom : undefined;
  try {
    return chrome?.openOrClosedShadowRoot?.(el) ?? el.shadowRoot;
  } catch {
    return el.shadowRoot;
  }
}

/** The shadow hosts around `el`, outermost first. Empty for an element in the main document. */
export function hostsOf(el: Element): Element[] {
  const hosts: Element[] = [];
  let root = el.getRootNode();
  while (isShadowRoot(root)) {
    hosts.unshift(root.host);
    root = root.host.getRootNode();
  }
  return hosts;
}

export const inShadow = (el: Element): boolean => isShadowRoot(el.getRootNode());

/** The parent, stepping from the top of a shadow root out to its host. */
export function parentOf(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return isShadowRoot(root) ? root.host : null;
}

/** The first child: what the host's shadow root draws if it has one, else its own first child. */
export function firstChildOf(el: Element): Element | null {
  return shadowRootOf(el)?.firstElementChild ?? el.firstElementChild;
}

export const isShadowPath = (selector: string): boolean => selector.includes(SHADOW_SEP);

/**
 * Find the element a (possibly shadow) selector names. `onRoot` is told about every shadow root entered on the way,
 * so a caller can watch them for changes, even when the path breaks further down.
 */
export function queryDeep(doc: Document, selector: string, onRoot?: (root: ShadowRoot) => void): Element | null {
  const parts = selector.split(SHADOW_SEP);
  let scope: ParentNode = doc;
  let found: Element | null = null;
  for (const [i, part] of parts.entries()) {
    try {
      found = scope.querySelector(part);
    } catch {
      return null;
    }
    if (!found) return null;
    if (i === parts.length - 1) return found;
    const root = shadowRootOf(found);
    if (!root) return null;
    onRoot?.(root);
    scope = root;
  }
  return found;
}

/** The topmost element at a point, going down into shadow roots (`elementsFromPoint` stops at the outermost host). */
export function deepElementFromPoint(doc: Document, x: number, y: number, skip?: Element): Element | null {
  let el = doc.elementsFromPoint(x, y).find((c) => c !== skip) ?? null;
  for (;;) {
    const root = el && shadowRootOf(el);
    // The list can include elements from outside this root (even the extension's own overlay), so keep only its own.
    const inner = root?.elementsFromPoint(x, y).find((c) => c.getRootNode() === root);
    if (!inner) return el;
    el = inner;
  }
}
