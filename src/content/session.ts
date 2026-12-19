import { splitChanges } from '../shared/changes';
import { inShadow } from '../shared/shadow';
import { generateAnchors, generateSelector, generateXPath } from '../shared/selector';
import { sendToBackground } from '../shared/messages';
import { createEdit } from '../shared/storage';
import { openEditor, type Editor } from './editor';
import { startPicker } from './picker';
import { createUi } from './ui';

let active = false;

export interface SessionHooks {
  /** A session is starting: stop anything that re-applies saved edits, so it can't fight the preview. */
  onStart(): void;
  /** The editing is over (saved or cancelled): load the saved edits again. Resolves once they are in place. */
  onEnd(): Promise<void>;
}

/** An element that already has saved edits: its stored selector is reused, since the page now shows it edited. */
export interface KnownElement {
  element: Element;
  selector: string;
  fallbacks: string[];
}

/**
 * One pick-and-edit session: pick an element (or start on `known`), edit it in the panel, save or cancel.
 * Ignored if one is already running.
 */
export function startPickSession(doc: Document, hooks: SessionHooks, known?: KnownElement): void {
  if (active) return;
  active = true;
  hooks.onStart();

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
    void hooks.onEnd();
  }

  function cancel() {
    editor?.revert();
    finish();
  }

  function edit(target: Element, saved?: KnownElement) {
    // These must be generated before any change touches the element.
    const selector = saved?.selector ?? generateSelector(target);
    // XPath can't cross a shadow boundary, so an element in a shadow root is found by its selector alone.
    const anchors = saved || inShadow(target) ? [] : generateAnchors(target);
    const absolute = inShadow(target) ? [] : [generateXPath(target)];
    editor = openEditor(ui, target, {
      onCancel: cancel,
      onRetarget(next) {
        editor?.revert();
        editor?.destroy();
        edit(next);
      },
      async onSave(changes) {
        // Hiding is saved apart from the other changes, so each can be switched off alone.
        for (const record of splitChanges(changes)) {
          // An anchor built on something this edit changes would stop matching once the edit is applied.
          const changed = new Set([...Object.keys(record.attrs ?? {}), ...(record.text !== undefined ? ['text'] : [])]);
          const fallbacks = saved?.fallbacks ?? [...anchors.filter((a) => !a.uses.some((u) => changed.has(u))).map((a) => a.xpath), ...absolute];
          await sendToBackground({ type: 'edit-add', edit: createEdit({ url: doc.location.href, selector, fallbacks, changes: record, tag: target.tagName.toLowerCase() }) });
        }
        const done = editor;
        editor = null;
        done?.destroy();
        ui.highlight(null);
        ui.toast('Saved. It will re-apply on every reload.');
        win.removeEventListener('keydown', onEscape, true);
        // Load the saved edits now, and only then drop the preview, so the page never shows the old picture in between.
        void hooks.onEnd().then(() => done?.dropPreview());
        setTimeout(() => {
          ui.destroy();
          active = false;
        }, 2600);
      },
    });
  }

  if (known) {
    win.addEventListener('keydown', onEscape, true);
    edit(known.element, known);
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
