/** How widely a saved edit applies. */
export type Scope = 'site' | 'path' | 'url';

/** The changes an edit makes to one element. Every field is optional. `null` means "remove". */
export interface Changes {
  text?: string;
  attrs?: Record<string, string | null>;
  style?: Record<string, string | null>;
  removed?: boolean;
  /** Make the element ignore clicks (and hide its link target). `false` undoes it. */
  blockClick?: boolean;
}

/** One saved "inspect element". */
export interface Edit {
  id: string;
  origin: string;
  scope: Scope;
  /** Pathname, used by `path` and `url` scope. */
  path: string;
  /** Query string (with leading `?` or empty), used by `url` scope. */
  search: string;
  selector: string;
  /** Lowercase tag name of the element when it was saved (for display). Absent on older edits. */
  tag?: string;
  /** XPath expressions tried when `selector` finds nothing. */
  fallbacks: string[];
  changes: Changes;
  enabled: boolean;
  createdAt: number;
}

/** What `diff` compares: a snapshot of an element's editable state. */
export interface ElementState {
  /** Text of a leaf element, or null when the element has children (not tracked). */
  text: string | null;
  attrs: Record<string, string>;
  style: Record<string, string>;
  removed: boolean;
  blockClick: boolean;
}
