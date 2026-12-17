import { generateAnchors, generateSelector, generateXPath } from '../shared/selector';
import { sendToBackground } from '../shared/messages';
import { createEdit } from '../shared/storage';
import { openEditor, type Editor } from './editor';
import { startPicker } from './picker';
import { createUi } from './ui';

let active = false;

/**
 * One pick-and-edit session: pick an element (or start on `initial`), edit it in the panel, save or cancel.
 * Ignored if one is already running.
 */
export function startPickSession(doc: Document, initial?: Element): void {
  if (active) return;
  active = true;

  const win = doc.defaultView!;
  const ui = createUi(doc);
  let editor: Editor | null = null;
  let stopPicker: (() => void) | null = null;

  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    cancel();
  };

  function finish() {
    stopPicker?.();
    editor?.destroy();
    win.removeEventListener('keydown', onEscape, true);
    ui.destroy();
    active = false;
  }

  function cancel() {
    editor?.revert();
    finish();
  }

  function edit(target: Element) {
    // The selector must be generated before any change touches the element.
    const selector = generateSelector(target);
    const anchors = generateAnchors(target);
    const absolute = generateXPath(target);
    editor = openEditor(ui, target, {
      onCancel: cancel,
      onRetarget(next) {
        editor?.revert();
        editor?.destroy();
        edit(next);
      },
      async onSave(changes) {
        // An anchor built on something this edit changes would stop matching once the edit is applied.
        const changed = new Set([...Object.keys(changes.attrs ?? {}), ...(changes.text !== undefined ? ['text'] : [])]);
        const fallbacks = [...anchors.filter((a) => !a.uses.some((u) => changed.has(u))).map((a) => a.xpath), absolute];
        await sendToBackground({ type: 'edit-add', edit: createEdit({ url: doc.location.href, selector, fallbacks, changes, tag: target.tagName.toLowerCase() }) });
        if (changes.removed) target.remove();
        editor?.destroy();
        editor = null;
        ui.highlight(null);
        ui.toast('Saved. It will re-apply on every reload.');
        win.removeEventListener('keydown', onEscape, true);
        setTimeout(finish, 2600);
      },
    });
  }

  if (initial) {
    win.addEventListener('keydown', onEscape, true);
    edit(initial);
    return;
  }
  stopPicker = startPicker(ui, doc, {
    onPick(target) {
      win.addEventListener('keydown', onEscape, true);
      edit(target);
    },
    onCancel: finish,
  });
}
