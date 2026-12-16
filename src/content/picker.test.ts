// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startPicker } from './picker';
import { createUi, type Ui } from './ui';

let ui: Ui;
let stop: () => void;
const onPick = vi.fn();
const onCancel = vi.fn();
let hit: Element[] = [];

const mouse = (type: string, target: EventTarget = document.body) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 5, clientY: 5 });
  target.dispatchEvent(e);
  return e;
};
const key = (k: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

beforeEach(() => {
  document.body.innerHTML = '<main><a id="link" href="#x"><span id="in">hi</span></a></main>';
  document.elementsFromPoint = () => hit;
  ui = createUi(document);
  onPick.mockReset();
  onCancel.mockReset();
  stop = startPicker(ui, document, { onPick, onCancel });
});

afterEach(() => {
  stop();
  ui.destroy();
});

describe('picker', () => {
  it('shows the shield and skips our own host when finding the element under the cursor', () => {
    expect(ui.shield.hidden).toBe(false);
    hit = [ui.host, document.getElementById('in')!, document.getElementById('link')!];
    mouse('mousemove');
    mouse('click');
    expect(onPick).toHaveBeenCalledWith(document.getElementById('in'));
    expect(ui.shield.hidden).toBe(true);
  });

  it('blocks clicks from reaching the page', () => {
    const pageHandler = vi.fn();
    document.addEventListener('click', pageHandler);
    hit = [document.getElementById('link')!];
    mouse('mousemove');
    const e = mouse('click', document.getElementById('link')!);
    expect(e.defaultPrevented).toBe(true);
    expect(pageHandler).not.toHaveBeenCalled();
    document.removeEventListener('click', pageHandler);
  });

  it('arrow keys walk to the parent and back down, Enter picks', () => {
    hit = [document.getElementById('in')!];
    mouse('mousemove');
    key('ArrowUp');
    key('ArrowDown');
    key('Enter');
    expect(onPick).toHaveBeenCalledWith(document.getElementById('in'));
  });

  it('ArrowUp then Enter picks the parent', () => {
    hit = [document.getElementById('in')!];
    mouse('mousemove');
    key('ArrowUp');
    key('Enter');
    expect(onPick).toHaveBeenCalledWith(document.getElementById('link'));
  });

  it('Escape cancels and stops blocking', () => {
    key('Escape');
    expect(onCancel).toHaveBeenCalled();
    expect(mouse('click').defaultPrevented).toBe(false);
  });
});
