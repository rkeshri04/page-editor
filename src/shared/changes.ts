import type { Changes } from './types';

/** A record that only hides or shows an element. */
export const isHideOnly = (changes: Changes): boolean => changes.removed !== undefined && Object.keys(changes).length === 1;

/**
 * Split what one save changed into separate records: the hide state alone, and everything else.
 * Kept apart, each can be switched on and off on its own (hide an element but keep its other edits, or the reverse).
 */
export function splitChanges(changes: Changes): Changes[] {
  const { removed, ...rest } = changes;
  return [...(removed !== undefined ? [{ removed }] : []), ...(Object.keys(rest).length ? [rest] : [])];
}
