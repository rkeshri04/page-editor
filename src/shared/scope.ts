import type { Edit } from './types';

function normalizePath(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/** Does this edit apply on the given page URL? Hash fragments are ignored. */
export function matchesScope(edit: Pick<Edit, 'origin' | 'scope' | 'path' | 'search'>, pageUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return false;
  }
  if (url.origin !== edit.origin) return false;
  if (edit.scope === 'site') return true;
  if (normalizePath(url.pathname) !== normalizePath(edit.path)) return false;
  return edit.scope === 'path' || url.search === edit.search;
}
