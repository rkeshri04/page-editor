import { apply, diff, snapshot } from '../shared/diff';
import { pictureAttributes } from '../shared/image';
import { firstChildOf, inShadow, parentOf } from '../shared/shadow';
import type { Changes, ElementState, PseudoPart } from '../shared/types';
import { blockedMessage, watchBlockedImage } from './csp';
import { detectMedia, detectPseudoMedia, findPictures, readImageFile, type MediaSource } from './media';
import { createPreview } from './rules';
import { describe, type Ui } from './ui';

export interface EditorHandlers {
  /** Persist the changes. A rejection is shown in the panel and the panel stays open. */
  onSave(changes: Changes): Promise<void>;
  onCancel(): void;
  /** The user asked to edit the parent or a child instead. */
  onRetarget(el: Element): void;
}

export interface Editor {
  /** Undo every previewed change on the page. */
  revert(): void;
  /** Remove the panel (does not touch the page, the preview stays). */
  destroy(): void;
  /** Take away the preview rule of pseudo-element pictures, once the saved rules show the same. */
  dropPreview(): void;
}

/** Elements with no text content to edit. */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const ATTR_NAME = /^[^\s"'<>/=]+$/;
const STYLE_NAME = /^(--[\w-]+|[a-z][a-z-]*)$/;

type Props = Record<string, string>;


/** Create an element, assign DOM properties, append children. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

/** An editable list of name/value rows. */
function pairList(title: string, initial: Props, options: { keepEmpty: boolean; normalize(name: string): string | null }, onChange: () => void) {
  const rows = el('div');
  const add = (name = '', value = '') => {
    const nameInput = el('input', { type: 'text', value: name, placeholder: 'name' });
    const valueInput = el('input', { type: 'text', value, placeholder: 'value' });
    const remove = el('button', { type: 'button', textContent: '×', title: 'Remove' });
    const row = el('div', { className: 'row' }, nameInput, valueInput, remove);
    remove.addEventListener('click', () => {
      row.remove();
      onChange();
    });
    row.addEventListener('input', onChange);
    rows.append(row);
    return nameInput;
  };
  for (const [name, value] of Object.entries(initial)) add(name, value);

  const addButton = el('button', { type: 'button', textContent: '+ Add' });
  addButton.addEventListener('click', () => add().focus());
  const section = el('div', {}, el('h4', { textContent: title }), rows, addButton);

  return {
    section,
    read(): Props {
      const out: Props = {};
      for (const row of Array.from(rows.children)) {
        const [nameInput, valueInput] = Array.from(row.querySelectorAll('input'));
        const name = options.normalize(nameInput!.value.trim());
        const value = options.keepEmpty ? valueInput!.value : valueInput!.value.trim();
        if (name && (options.keepEmpty || value)) out[name] = value;
      }
      return out;
    },
  };
}

/**
 * The picture field: a thumbnail, an address box and an upload button. `onChange` runs after the address is
 * committed (Enter, leaving the box, or a finished upload). `value()` is the new address, or null when unchanged.
 * If the site's security policy refuses the new address, the field says so.
 */
function mediaField(source: MediaSource, doc: Document, onChange: () => void) {
  const thumb = el('img', { className: 'thumb', hidden: true, alt: '' });
  thumb.addEventListener('load', () => (thumb.hidden = false));
  thumb.addEventListener('error', () => (thumb.hidden = true));
  const showThumb = (url: string) => {
    thumb.hidden = true;
    if (url) thumb.src = url;
  };
  showThumb(source.current);

  const input = el('input', { type: 'text', value: source.current, placeholder: 'Link to a new image' });
  const upload = el('button', { type: 'button', textContent: 'Upload image…' });
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
  const error = el('div', { className: 'error', hidden: true });
  let current = source.current;
  let stopWatching = () => {};

  function set(next: string, shown = next) {
    stopWatching();
    error.hidden = true;
    if (next && next !== source.current) {
      stopWatching = watchBlockedImage(doc, next, () => {
        error.textContent = blockedMessage(next);
        error.hidden = false;
      });
    }
    current = next;
    input.value = shown;
    showThumb(next);
    onChange();
  }

  input.addEventListener('change', () => set(input.value.trim()));
  upload.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const picked = file.files?.[0];
    file.value = '';
    if (!picked) return;
    try {
      set(await readImageFile(picked), `Uploaded: ${picked.name}`);
    } catch (err) {
      error.textContent = err instanceof Error ? err.message : String(err);
      error.hidden = false;
    }
  });

  const section = el('div', {}, el('h4', { textContent: source.label }), el('div', { className: 'row media' }, thumb, input), upload, file, error);
  return {
    section,
    value: () => (current && current !== source.current ? current : null),
  };
}

/** Shown under picture fields. The site may briefly see the picture on reload (see `early.ts`), so keep it non-private. */
const PICTURE_NOTE = 'Tip: avoid uploading private photos. This site may be able to see the picture.';

/** Buttons that move the editor to a picture next to the picked element. */
function pictureLinks(candidates: Element[], onPick: (el: Element) => void): HTMLElement {
  const buttons = candidates.map((candidate) => {
    const button = el('button', { type: 'button', textContent: describe(candidate) });
    button.addEventListener('click', () => onPick(candidate));
    return button;
  });
  return el('div', {}, el('h4', { textContent: 'Pictures here' }), el('div', { className: 'picks' }, ...buttons));
}

/**
 * The editor panel. Edits preview live on the page; `revert` undoes them. Save passes the diff against
 * the element's state when the panel opened. Hiding is a change like the others (the element stays in the page).
 */
export function openEditor(ui: Ui, target: Element, handlers: EditorHandlers): Editor {
  const baseline = snapshot(target);
  const canEditText = baseline.text !== null && !VOID.has(target.tagName.toLowerCase());

  const media = detectMedia(target);
  const doc = target.ownerDocument;
  const mediaInput = media && mediaField(media, doc, update);
  // Pictures on ::before / ::after are drawn by a rule in the page's own stylesheet, which can't reach into a shadow root.
  const pseudoInputs = (inShadow(target) ? [] : detectPseudoMedia(target)).map((source) => ({ part: source.part, field: mediaField(source, doc, update) }));
  const preview = createPreview(doc, target);
  const nearby = media || pseudoInputs.length ? [] : findPictures(target);
  const textarea = el('textarea', { value: baseline.text ?? '' });
  // The picture field owns the attributes that hold the picture (`src`, `srcset`...); editing both ways would conflict.
  const owned = new Set(media ? pictureAttributes(target) : []);
  const listed = Object.fromEntries(Object.entries(baseline.attrs).filter(([name]) => !owned.has(name)));
  const attrs = pairList('Attributes', listed, { keepEmpty: true, normalize: (n) => (n !== 'style' && !owned.has(n) && ATTR_NAME.test(n) ? n : null) }, update);
  const styles = pairList('Inline styles', baseline.style, { keepEmpty: false, normalize: (n) => (STYLE_NAME.test(n.toLowerCase()) ? (n.startsWith('--') ? n : n.toLowerCase()) : null) }, update);
  const lockBox = el('input', { type: 'checkbox', checked: baseline.blockClick });
  const removeBox = el('input', { type: 'checkbox', checked: baseline.removed });
  const error = el('div', { className: 'error', hidden: true });
  const hint = el('div', { className: 'muted', textContent: 'Applies to the whole site. No changes yet.' });
  const save = el('button', { type: 'button', className: 'primary', textContent: 'Save', disabled: true });
  const cancel = el('button', { type: 'button', textContent: 'Cancel' });
  const parent = el('button', { type: 'button', textContent: '↑ Parent', disabled: !parentOf(target) });
  const child = el('button', { type: 'button', textContent: '↓ Child', disabled: !firstChildOf(target) });

  const textSection = el('div', {}, el('h4', { textContent: 'Text' }), textarea);
  textSection.hidden = !canEditText;

  const head = el('div', { className: 'head' }, el('b', { textContent: 'Page Editor' }), parent, child);
  const body = el('div', { className: 'body' },
    el('div', { className: 'target', textContent: describe(target) }),
    ...(mediaInput ? [mediaInput.section] : nearby.length ? [pictureLinks(nearby, handlers.onRetarget)] : []), ...pseudoInputs.map(({ field }) => field.section),
    ...(mediaInput || pseudoInputs.length ? [el('div', { className: 'muted note', textContent: PICTURE_NOTE })] : []), textSection, attrs.section, styles.section,
    el('label', { className: 'remove', title: 'Clicking does nothing. Links show javascript:void(0) on hover. Looks stay the same.' }, lockBox, 'Disable click / link'),
    el('label', { className: 'remove', title: 'The element stays in the page but is not shown. Switch it back on from the popup.' }, removeBox, 'Hide this element'),
    error, hint,
    el('div', { className: 'foot' }, cancel, save),
  );
  const panel = el('div', { className: 'panel' }, head, body);

  /** The state the form describes, applied on top of what the element currently is. */
  function readForm(current: ElementState): ElementState {
    return {
      text: canEditText ? textarea.value : current.text,
      attrs: { ...attrs.read(), ...Object.fromEntries(Object.entries(current.attrs).filter(([name]) => owned.has(name))) },
      style: styles.read(),
      removed: removeBox.checked,
      blockClick: lockBox.checked,
      image: mediaInput?.value() ?? current.image,
    };
  }

  /** The new pictures chosen for `::before` / `::after`. */
  function pseudoValues(): Partial<Record<PseudoPart, string>> {
    const out: Partial<Record<PseudoPart, string>> = {};
    for (const { part, field } of pseudoInputs) {
      const value = field.value();
      if (value) out[part] = value;
    }
    return out;
  }

  /** The changes made so far, or null when nothing differs from the start. */
  function changes(): Changes | null {
    const result = diff(baseline, snapshot(target));
    const pseudo = pseudoValues();
    if (Object.keys(pseudo).length) result.pseudo = pseudo;
    return Object.keys(result).length ? result : null;
  }

  function update() {
    try {
      apply(target, diff(snapshot(target), readForm(snapshot(target))));
    } catch {
      // A half-typed attribute name can be invalid; the next keystroke fixes it.
    }
    preview.show(pseudoValues());
    const has = changes() !== null;
    save.disabled = !has;
    hint.textContent = has ? 'Applies to the whole site.' : 'Applies to the whole site. No changes yet.';
    ui.highlight(target);
  }

  removeBox.addEventListener('change', update);
  textarea.addEventListener('input', update);
  lockBox.addEventListener('change', update);
  parent.addEventListener('click', () => {
    const up = parentOf(target);
    if (up) handlers.onRetarget(up);
  });
  child.addEventListener('click', () => {
    const down = firstChildOf(target);
    if (down) handlers.onRetarget(down);
  });
  cancel.addEventListener('click', handlers.onCancel);
  save.addEventListener('click', () => {
    const result = changes();
    if (!result) return;
    save.disabled = true;
    error.hidden = true;
    handlers.onSave(result).catch((err: unknown) => {
      error.textContent = `Could not save: ${err instanceof Error ? err.message : String(err)}`;
      error.hidden = false;
      save.disabled = false;
    });
  });

  // Keep typing in the panel away from the page's own key handlers.
  for (const type of ['keydown', 'keyup', 'keypress']) panel.addEventListener(type, (e) => e.stopPropagation());
  makeDraggable(panel, head);
  ui.root.append(panel);
  ui.highlight(target);

  return {
    revert() {
      apply(target, diff(snapshot(target), baseline));
      preview.clear();
    },
    dropPreview: preview.clear,
    destroy() {
      panel.remove();
    },
  };
}

function makeDraggable(panel: HTMLElement, handle: HTMLElement) {
  let offset: { x: number; y: number } | null = null;
  handle.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const rect = panel.getBoundingClientRect();
    offset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!offset) return;
    const left = Math.min(Math.max(0, e.clientX - offset.x), window.innerWidth - 60);
    const top = Math.min(Math.max(0, e.clientY - offset.y), window.innerHeight - 40);
    Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, right: 'auto' });
  });
  handle.addEventListener('pointerup', () => (offset = null));
}
