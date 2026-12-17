import { apply, diff, snapshot } from '../shared/diff';
import type { Changes, ElementState } from '../shared/types';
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
  /** Remove the panel (does not touch the page). */
  destroy(): void;
}

/** Elements with no text content to edit. */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const SRC_TAGS = new Set(['img', 'source']);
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
    setDisabled(disabled: boolean) {
      for (const control of Array.from(section.querySelectorAll('input, button'))) (control as HTMLButtonElement).disabled = disabled;
    },
  };
}

/**
 * The editor panel. Edits preview live on the page; `revert` undoes them. Save passes the diff against
 * the element's state when the panel opened. "Remove" hides the element while previewing and wins over other fields.
 */
export function openEditor(ui: Ui, target: Element, handlers: EditorHandlers): Editor {
  const baseline = snapshot(target);
  const style = (target as HTMLElement).style;
  const canEditText = baseline.text !== null && !VOID.has(target.tagName.toLowerCase());
  /** The `style` attribute as it was before the removal preview hid the element. */
  let styleBeforeHide: { attr: string | null } | null = null;

  const textarea = el('textarea', { value: baseline.text ?? '' });
  const attrs = pairList('Attributes', baseline.attrs, { keepEmpty: true, normalize: (n) => (n !== 'style' && ATTR_NAME.test(n) ? n : null) }, update);
  const styles = pairList('Inline styles', baseline.style, { keepEmpty: false, normalize: (n) => (STYLE_NAME.test(n.toLowerCase()) ? (n.startsWith('--') ? n : n.toLowerCase()) : null) }, update);
  const lockBox = el('input', { type: 'checkbox', checked: baseline.blockClick });
  const removeBox = el('input', { type: 'checkbox' });
  const error = el('div', { className: 'error', hidden: true });
  const hint = el('div', { className: 'muted', textContent: 'Applies to the whole site. No changes yet.' });
  const save = el('button', { type: 'button', className: 'primary', textContent: 'Save', disabled: true });
  const cancel = el('button', { type: 'button', textContent: 'Cancel' });
  const parent = el('button', { type: 'button', textContent: '↑ Parent', disabled: !target.parentElement });
  const child = el('button', { type: 'button', textContent: '↓ Child', disabled: !target.firstElementChild });

  const textSection = el('div', {}, el('h4', { textContent: 'Text' }), textarea);
  textSection.hidden = !canEditText;

  const head = el('div', { className: 'head' }, el('b', { textContent: 'Inspect Saver' }), parent, child);
  const body = el('div', { className: 'body' },
    el('div', { className: 'target', textContent: describe(target) }),
    textSection, attrs.section, styles.section,
    el('label', { className: 'remove', title: 'Clicking does nothing. Links show javascript:void(0) on hover. Looks stay the same.' }, lockBox, 'Disable click / link'),
    el('label', { className: 'remove' }, removeBox, 'Remove this element'),
    error, hint,
    el('div', { className: 'foot' }, cancel, save),
  );
  const panel = el('div', { className: 'panel' }, head, body);

  /** The state the form describes, applied on top of what the element currently is. */
  function readForm(current: ElementState): ElementState {
    const formAttrs = attrs.read();
    // A `srcset` overrides `src`, so a new image address only shows once the old `srcset` is gone.
    if (SRC_TAGS.has(target.tagName.toLowerCase()) && formAttrs.src !== baseline.attrs.src && formAttrs.srcset === baseline.attrs.srcset) {
      delete formAttrs.srcset;
      delete formAttrs.sizes;
    }
    return { text: canEditText ? textarea.value : current.text, attrs: formAttrs, style: styles.read(), removed: false, blockClick: lockBox.checked };
  }

  /** The changes made so far, or null when nothing differs from the start. */
  function changes(): Changes | null {
    if (removeBox.checked) return { removed: true };
    const result = diff(baseline, snapshot(target));
    return Object.keys(result).length ? result : null;
  }

  function update() {
    if (!removeBox.checked) {
      try {
        apply(target, diff(snapshot(target), readForm(snapshot(target))));
      } catch {
        // A half-typed attribute name can be invalid; the next keystroke fixes it.
      }
    }
    const has = changes() !== null;
    save.disabled = !has;
    hint.textContent = has ? 'Applies to the whole site.' : 'Applies to the whole site. No changes yet.';
    ui.highlight(target);
  }

  const setHidden = (hidden: boolean) => {
    if (hidden && !styleBeforeHide) {
      styleBeforeHide = { attr: target.getAttribute('style') };
      style.setProperty('visibility', 'hidden', 'important');
    } else if (!hidden && styleBeforeHide) {
      if (styleBeforeHide.attr === null) target.removeAttribute('style');
      else target.setAttribute('style', styleBeforeHide.attr);
      styleBeforeHide = null;
    }
  };

  removeBox.addEventListener('change', () => {
    setHidden(removeBox.checked);
    textarea.disabled = lockBox.disabled = removeBox.checked;
    attrs.setDisabled(removeBox.checked);
    styles.setDisabled(removeBox.checked);
    update();
  });
  textarea.addEventListener('input', update);
  lockBox.addEventListener('change', update);
  parent.addEventListener('click', () => target.parentElement && handlers.onRetarget(target.parentElement));
  child.addEventListener('click', () => target.firstElementChild && handlers.onRetarget(target.firstElementChild));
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
      setHidden(false);
      apply(target, diff(snapshot(target), baseline));
    },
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
