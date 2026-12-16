import type { Changes, Edit } from '../shared/types';

/** Short human-readable list of what an edit changes, e.g. "text, 2 attributes, style". */
export function summarizeChanges(changes: Changes): string {
  if (changes.removed) return 'removed';
  const parts: string[] = [];
  if (changes.text !== undefined) parts.push('text');
  const attrs = Object.keys(changes.attrs ?? {}).length;
  if (attrs) parts.push(attrs === 1 ? '1 attribute' : `${attrs} attributes`);
  const styles = Object.keys(changes.style ?? {}).length;
  if (styles) parts.push(styles === 1 ? '1 style' : `${styles} styles`);
  if (changes.blockClick !== undefined) parts.push(changes.blockClick ? 'click disabled' : 'click enabled');
  return parts.join(', ') || 'no changes';
}

/** Where an edit applies, e.g. "whole site" or "/page?x=1 only". */
export function describeScope(edit: Pick<Edit, 'scope' | 'path' | 'search'>): string {
  if (edit.scope === 'site') return 'whole site';
  return edit.scope === 'path' ? `${edit.path} only` : `${edit.path}${edit.search} only`;
}
