import { isHideOnly } from '../shared/changes';
import { matchesScope } from '../shared/scope';
import type { Changes, Edit } from '../shared/types';

/** One element's saved edits merged into a single entry for the list. */
export interface Group {
  selector: string;
  fallbacks: string[];
  /** Every edit that targets this element, oldest first. */
  edits: Edit[];
  /** The records that only hide the element, and all the others. Each kind has its own on/off switch. */
  hideEdits: Edit[];
  otherEdits: Edit[];
  /** All changes merged, newer edits overriding older ones. */
  changes: Changes;
  enabled: boolean;
  scope: Edit['scope'];
  path: string;
  search: string;
  /** Time of the newest edit. */
  updatedAt: number;
  label: string;
}

const KINDS: Record<string, string> = {
  a: 'Link', button: 'Button', img: 'Image', picture: 'Image', svg: 'Icon', video: 'Video', audio: 'Audio',
  input: 'Input', textarea: 'Input', select: 'Input', label: 'Label', form: 'Form',
  h1: 'Heading', h2: 'Heading', h3: 'Heading', h4: 'Heading', h5: 'Heading', h6: 'Heading',
  p: 'Text', span: 'Text', strong: 'Text', em: 'Text', b: 'Text', i: 'Text', small: 'Text', blockquote: 'Text',
  li: 'List item', ul: 'List', ol: 'List', table: 'Table', tr: 'Table row', td: 'Table cell', th: 'Table cell',
  div: 'Block', section: 'Section', main: 'Section', article: 'Section', aside: 'Section',
  header: 'Header', footer: 'Footer', nav: 'Navigation',
};

/** The element's tag: stored on newer edits, otherwise read from the end of the selector or XPath. */
function tagOf(edit: Pick<Edit, 'tag' | 'selector' | 'fallbacks'>): string | null {
  if (edit.tag) return edit.tag;
  const lastCompound = edit.selector.split(/\s*[>+~]\s*|\s+/).pop() ?? '';
  const fromSelector = /^[a-z][a-z0-9-]*/i.exec(lastCompound)?.[0];
  if (fromSelector) return fromSelector.toLowerCase();
  const lastStep = edit.fallbacks[0]?.split('/').pop() ?? '';
  return /^[a-z][a-z0-9-]*(\[\d+\])?$/i.test(lastStep) ? lastStep.replace(/\[\d+\]$/, '').toLowerCase() : null;
}

/** A friendly name for what the element is: "Link", "Button", "Heading", ... */
export function kindLabel(edit: Pick<Edit, 'tag' | 'selector' | 'fallbacks'>): string {
  const tag = tagOf(edit);
  return (tag && KINDS[tag]) || 'Element';
}

/** Merge a list of changes in order; later ones win. Switched-off edits don't count unless every edit is off. */
function mergeChanges(list: Changes[]): Changes {
  const merged: Changes = {};
  for (const c of list) {
    if (c.text !== undefined) merged.text = c.text;
    if (c.removed !== undefined) merged.removed = c.removed;
    if (c.image !== undefined) merged.image = c.image;
    if (c.pseudo) merged.pseudo = { ...merged.pseudo, ...c.pseudo };
    if (c.blockClick !== undefined) merged.blockClick = c.blockClick;
    if (c.attrs) merged.attrs = { ...merged.attrs, ...c.attrs };
    if (c.style) merged.style = { ...merged.style, ...c.style };
  }
  return merged;
}

/** One entry per element (same selector), newest first. */
export function groupEdits(edits: Edit[]): Group[] {
  const bySelector = new Map<string, Edit[]>();
  for (const edit of [...edits].sort((a, b) => a.createdAt - b.createdAt)) {
    const list = bySelector.get(edit.selector);
    if (list) list.push(edit);
    else bySelector.set(edit.selector, [edit]);
  }
  return Array.from(bySelector.values(), (list): Group => {
    const newest = list[list.length - 1]!;
    return {
      selector: newest.selector,
      fallbacks: newest.fallbacks,
      edits: list,
      hideEdits: list.filter((e) => isHideOnly(e.changes)),
      otherEdits: list.filter((e) => !isHideOnly(e.changes)),
      changes: mergeChanges((list.some((e) => e.enabled) ? list.filter((e) => e.enabled) : list).map((e) => e.changes)),
      enabled: list.some((e) => e.enabled),
      scope: newest.scope,
      path: newest.path,
      search: newest.search,
      updatedAt: newest.createdAt,
      label: kindLabel(list.find((e) => e.tag) ?? newest),
    };
  }).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** What changed, e.g. "Text, 2 attributes, style". Capitalised so it reads as a sentence start. */
export function summarizeChanges(changes: Changes): string {
  const parts: string[] = [];
  if (changes.removed) parts.push('hidden');
  if (changes.text !== undefined) parts.push('text');
  if (changes.image || Object.keys(changes.pseudo ?? {}).length) parts.push('image');
  const attrs = Object.keys(changes.attrs ?? {}).length;
  if (attrs) parts.push(attrs === 1 ? '1 attribute' : `${attrs} attributes`);
  const styles = Object.keys(changes.style ?? {}).length;
  if (styles) parts.push(styles === 1 ? '1 style' : `${styles} styles`);
  if (changes.blockClick !== undefined) parts.push(changes.blockClick ? 'click disabled' : 'click enabled');
  const text = parts.join(', ') || 'no changes';
  return text[0]!.toUpperCase() + text.slice(1);
}

/** Where an edit applies, e.g. "Whole site" or "/page only". */
export function describeScope(edit: Pick<Edit, 'scope' | 'path' | 'search'>): string {
  if (edit.scope === 'site') return 'Whole site';
  return edit.scope === 'path' ? `${edit.path} only` : `${edit.path}${edit.search} only`;
}

/**
 * True when the page loaded some of the group's edits (enabled, in scope) but none found their element.
 * `loaded` and `matched` are the edit ids the page reported. Edits saved or switched on after the page loaded are ignored.
 */
export function isMissing(group: Group, pageUrl: string, loaded: ReadonlySet<string>, matched: ReadonlySet<string>): boolean {
  const relevant = group.edits.filter((e) => e.enabled && loaded.has(e.id) && matchesScope(e, pageUrl));
  return relevant.length > 0 && !relevant.some((e) => matched.has(e.id));
}
