/** How widely a saved edit applies. */
export type Scope = 'site' | 'path' | 'url';

/** The parts of an element that draw their own picture: `::before` and `::after`. */
export type PseudoPart = 'before' | 'after';

/** The changes an edit makes to one element. Every field is optional. `null` means "remove". */
export interface Changes {
  text?: string;
  attrs?: Record<string, string | null>;
  style?: Record<string, string | null>;
  /** Hide the element (`display: none !important`, it stays in the page). `false` shows it again. */
  removed?: boolean;
  /** Show this picture in place of the element's own (an `<img>` source, an inline SVG, a background). `null` restores the original. */
  image?: string | null;
  /** Show a picture in place of what a pseudo-element draws (an icon-font glyph or a background). A part that is not listed is left alone. Edits saved before this existed have none. */
  pseudo?: Partial<Record<PseudoPart, string>>;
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
  /** Hidden by an edit. */
  removed: boolean;
  blockClick: boolean;
  /** The picture an edit put in place of the original, or null. */
  image: string | null;
}
