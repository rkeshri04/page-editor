/** Telling the user when the site's Content-Security-Policy refuses the picture they chose. */

/** How long after choosing a picture a refusal still counts as ours. */
const WATCH_MS = 5000;

/** Browsers report a refused `data:` / `blob:` address by its scheme alone, and a cross-origin one by its origin. */
function isRefusalOf(blocked: string, address: string, base: string): boolean {
  if (!blocked) return false;
  const scheme = /^(data|blob):/i.exec(address)?.[1]?.toLowerCase();
  if (scheme) return blocked === scheme || blocked === address;
  try {
    const url = new URL(address, base).href;
    return url === blocked || (blocked.includes('://') && url.startsWith(blocked));
  } catch {
    return false;
  }
}

/** What to tell the user when `address` was refused. */
export const blockedMessage = (address: string): string =>
  /^data:/i.test(address)
    ? "This site's security policy blocks uploaded images. Try a link to an image instead."
    : "This site's security policy blocks images from that address. Try uploading a file instead.";

/**
 * Call `onBlocked` if the page's policy refuses `address` as an image (`img-src`), within a few seconds from now.
 * Other violations (scripts, styles, other addresses) are ignored. Returns a function that stops watching.
 */
export function watchBlockedImage(doc: Document, address: string, onBlocked: () => void): () => void {
  const listener = (event: Event) => {
    const { effectiveDirective, violatedDirective, blockedURI } = event as SecurityPolicyViolationEvent;
    if ((effectiveDirective || violatedDirective).startsWith('img-src') && isRefusalOf(blockedURI, address, doc.baseURI)) {
      stop();
      onBlocked();
    }
  };
  const timer = setTimeout(() => stop(), WATCH_MS);
  function stop() {
    clearTimeout(timer);
    doc.removeEventListener('securitypolicyviolation', listener);
  }
  doc.addEventListener('securitypolicyviolation', listener);
  return stop;
}
