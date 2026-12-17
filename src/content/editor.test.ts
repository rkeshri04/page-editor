// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Changes } from '../shared/types';
import { openEditor, type Editor } from './editor';
import { createUi, type Ui } from './ui';

let ui: Ui;
let editor: Editor;
let target: HTMLElement;
const handlers = { onSave: vi.fn<(c: Changes) => Promise<void>>(), onCancel: vi.fn(), onRetarget: vi.fn() };

const q = <T extends Element>(selector: string) => ui.root.querySelector<T>(selector)!;
const type = (input: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const button = (label: string) => Array.from(ui.root.querySelectorAll('button')).find((b) => b.textContent === label)!;

const checkbox = (label: string) =>
  Array.from(ui.root.querySelectorAll('label')).find((l) => l.textContent === label)!.querySelector('input')!;

beforeEach(() => {
  document.body.innerHTML = '<h1 id="t" class="a" style="color: red">Hello</h1>';
  target = document.getElementById('t')!;
  ui = createUi(document);
  handlers.onSave.mockReset().mockResolvedValue(undefined);
  editor = openEditor(ui, target, handlers);
});

afterEach(() => {
  editor.destroy();
  ui.destroy();
});

describe('editor', () => {
  it('starts with Save disabled', () => {
    expect(button('Save').disabled).toBe(true);
  });

  it('previews text live and saves only the diff', () => {
    type(q<HTMLTextAreaElement>('textarea'), 'Bye');
    expect(target.textContent).toBe('Bye');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ text: 'Bye' });
  });

  it('edits and removes attributes and inline styles', () => {
    const classRow = ui.root.querySelectorAll('.row')[1]!; // attribute rows: id, class
    type(classRow.querySelectorAll('input')[1]!, 'b');
    const styleRows = ui.root.querySelectorAll('.row');
    styleRows[styleRows.length - 1]!.querySelector<HTMLButtonElement>('button')!.click(); // drop color: red
    expect(target.getAttribute('class')).toBe('b');
    expect(target.style.color).toBe('');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ attrs: { class: 'b' }, style: { color: null } });
  });

  it('adds a new style row', () => {
    adds()[1]!.click(); // second "+ Add" is the styles list
    const rows = ui.root.querySelectorAll('.row');
    const last = rows[rows.length - 1]!.querySelectorAll('input');
    type(last[0]!, 'Background-Color');
    type(last[1]!, 'blue');
    expect(target.style.backgroundColor).toBe('blue');
  });

  it('ignores invalid attribute names without throwing', () => {
    adds()[0]!.click();
    const rows = ui.root.querySelectorAll('.row');
    const inputs = rows[2]!.querySelectorAll('input'); // the new attribute row follows id and class
    expect(() => type(inputs[0]!, 'bad name')).not.toThrow();
    expect(target.attributes).toHaveLength(3); // id, class, style
  });

  it('revert restores the element exactly', () => {
    type(q<HTMLTextAreaElement>('textarea'), 'Bye');
    type(ui.root.querySelectorAll('.row')[0]!.querySelectorAll('input')[1]!, 'zzz');
    editor.revert();
    expect(target.outerHTML).toBe('<h1 id="t" class="a" style="color: red">Hello</h1>');
  });

  it('remove hides while previewing, saves removed, and revert unhides', () => {
    const remove = checkbox('Remove this element');
    remove.checked = true;
    remove.dispatchEvent(new Event('change'));
    expect(target.style.visibility).toBe('hidden');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ removed: true });
    editor.revert();
    expect(target.outerHTML).toBe('<h1 id="t" class="a" style="color: red">Hello</h1>');
  });

  it('disable click previews, saves blockClick, and revert restores the link', () => {
    document.body.innerHTML = '<a id="l" href="/x">go</a>';
    editor.destroy();
    target = document.getElementById('l')!;
    editor = openEditor(ui, target, handlers);
    const box = checkbox('Disable click / link');
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    expect(target.getAttribute('href')).toBe('javascript:void(0)');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ blockClick: true });
    editor.revert();
    expect(target.outerHTML).toBe('<a id="l" href="/x">go</a>');
  });

  it('shows an error and stays open when saving fails', async () => {
    handlers.onSave.mockRejectedValue(new Error('boom'));
    type(q<HTMLTextAreaElement>('textarea'), 'Bye');
    button('Save').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(q('.error').textContent).toContain('boom');
    expect(button('Save').disabled).toBe(false);
  });

  it('hides the text field for elements with children', () => {
    editor.destroy();
    document.body.innerHTML = '<div id="t"><span>x</span></div>';
    editor = openEditor(ui, document.getElementById('t')!, handlers);
    expect(q<HTMLElement>('textarea').parentElement!.hidden).toBe(true);
  });

  it('retargets to the parent and child', () => {
    button('↑ Parent').click();
    expect(handlers.onRetarget).toHaveBeenCalledWith(document.body);
    expect(button('↓ Child').disabled).toBe(true);
  });
});

function adds() {
  return Array.from(ui.root.querySelectorAll('button')).filter((b) => b.textContent === '+ Add');
}

describe('image source', () => {
  it('drops srcset and sizes when src changes, since srcset would override it', () => {
    editor.destroy();
    document.body.innerHTML = '<img id="i" src="a.png" srcset="a2.png 2x" sizes="100vw">';
    const img = document.getElementById('i')!;
    editor = openEditor(ui, img, handlers);
    const srcRow = Array.from(ui.root.querySelectorAll('.row')).find((r) => r.querySelector<HTMLInputElement>('input')!.value === 'src')!;
    type(srcRow.querySelectorAll('input')[1]!, 'b.png');
    expect(img.getAttribute('src')).toBe('b.png');
    expect(img.hasAttribute('srcset')).toBe(false);
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ attrs: { src: 'b.png', srcset: null, sizes: null } });
  });
});
