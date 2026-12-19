import { deepElementFromPoint, firstChildOf, parentOf } from '../shared/shadow';
import type { Ui } from './ui';

export interface PickerHandlers {
  onPick(el: Element): void;
  onCancel(): void;
}

/** Events the page must never see while picking (clicks would follow links, press buttons, and so on). */
const BLOCKED = ['click', 'dblclick', 'auxclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'contextmenu', 'touchstart', 'touchend', 'dragstart'];

const swallow = (e: Event) => {
  e.preventDefault();
  e.stopImmediatePropagation();
};

/**
 * Pick mode. A full-screen shield catches the pointer, so page elements get no events at all;
 * the element underneath is found with `elementsFromPoint`. Click or Enter picks, ArrowUp/ArrowDown
 * walk to the parent/child (through shadow roots too), Esc cancels. Returns a function that ends pick mode (the highlight stays).
 */
export function startPicker(ui: Ui, doc: Document, handlers: PickerHandlers): () => void {
  const win = doc.defaultView!;
  let hovered: Element | null = null;
  let current: Element | null = null;
  /** Elements we climbed out of, so ArrowDown goes back down the same way. */
  const trail: Element[] = [];

  const select = (el: Element | null) => {
    current = el;
    ui.highlight(el);
  };

  const onMove = (e: MouseEvent) => {
    const el = deepElementFromPoint(doc, e.clientX, e.clientY, ui.host);
    if (el === hovered) return;
    hovered = el;
    trail.length = 0;
    select(el);
  };

  const onBlocked = (e: Event) => {
    swallow(e);
    if (e.type === 'click' && current) {
      stop();
      handlers.onPick(current);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      swallow(e);
      stop();
      handlers.onCancel();
    } else if (e.key === 'Enter' && current) {
      swallow(e);
      const picked = current;
      stop();
      handlers.onPick(picked);
    } else if (e.key === 'ArrowUp' && current && parentOf(current)) {
      swallow(e);
      trail.push(current);
      select(parentOf(current));
    } else if (e.key === 'ArrowDown' && current) {
      swallow(e);
      const child = trail.pop() ?? firstChildOf(current);
      if (child) select(child);
    }
  };

  function stop() {
    win.removeEventListener('mousemove', onMove, true);
    win.removeEventListener('keydown', onKey, true);
    for (const type of BLOCKED) win.removeEventListener(type, onBlocked, true);
    ui.shield.hidden = true;
  }

  ui.shield.hidden = false;
  win.addEventListener('mousemove', onMove, true);
  win.addEventListener('keydown', onKey, true);
  for (const type of BLOCKED) win.addEventListener(type, onBlocked, true);
  return stop;
}
