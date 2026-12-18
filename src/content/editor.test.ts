// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apply } from '../shared/diff';
import { stubPseudoStyles } from '../test-helpers';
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
  stubPseudoStyles({});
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

  it('hide keeps the element in the page while previewing, saves removed, and revert shows it again', () => {
    const remove = checkbox('Hide this element');
    remove.checked = true;
    remove.dispatchEvent(new Event('change'));
    expect(target.isConnected).toBe(true);
    expect(target.style.display).toBe('none');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ removed: true });
    editor.revert();
    expect(target.style.display).toBe('');
    expect(target.style.color).toBe('red');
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

describe('hide', () => {
  it('is saved together with the other changes, and those stay editable while hidden', () => {
    const remove = checkbox('Hide this element');
    remove.checked = true;
    remove.dispatchEvent(new Event('change'));
    type(q<HTMLTextAreaElement>('textarea'), 'Bye');
    expect(target.textContent).toBe('Bye');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ text: 'Bye', removed: true });
  });

  it('opens ticked for an element that is already hidden, and unticking saves a show', () => {
    editor.destroy();
    document.body.innerHTML = '<p id="p">x</p>';
    const p = document.getElementById('p')!;
    apply(p, { removed: true });
    editor = openEditor(ui, p, handlers);
    const box = checkbox('Hide this element');
    expect(box.checked).toBe(true);
    expect(button('Save').disabled).toBe(true);
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    expect(p.style.display).toBe('');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ removed: false });
  });
});

describe('picture field', () => {
  const open = (html: string, selector?: string) => {
    editor.destroy();
    document.body.innerHTML = html;
    const el = selector ? document.querySelector(selector)! : document.body.firstElementChild!;
    editor = openEditor(ui, el, handlers);
    return el;
  };
  const field = () => ui.root.querySelector<HTMLInputElement>('.media input')!;
  const commit = (value: string) => {
    field().value = value;
    field().dispatchEvent(new Event('change', { bubbles: true }));
  };

  it('replaces an img and saves one image change', () => {
    const img = open('<img id="i" src="a.png" srcset="a2.png 2x" sizes="100vw">');
    expect(field().value).toBe('a.png');
    expect(button('Save').disabled).toBe(true);
    commit('b.png');
    expect(img.getAttribute('src')).toBe('b.png');
    expect(img.hasAttribute('srcset')).toBe(false);
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ image: 'b.png' });
    editor.revert();
    expect(img.getAttribute('src')).toBe('a.png');
    expect(img.getAttribute('srcset')).toBe('a2.png 2x');
  });

  it('replaces an inline svg, whose drawing has no address', () => {
    const svg = open('<svg viewBox="0 0 10 10"><path d="M0 0"/></svg>');
    expect(field().value).toBe('');
    commit('logo.png');
    expect(svg.firstElementChild!.localName).toBe('image');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ image: 'logo.png' });
    editor.revert();
    expect(svg.firstElementChild!.localName).toBe('path');
  });

  it('replaces a video poster, an svg image, a picture and a CSS background', () => {
    expect(open('<video poster="p.png"></video>').getAttribute('poster')).toBe('p.png');
    commit('q.png');
    expect(document.querySelector('video')!.getAttribute('poster')).toBe('q.png');

    open('<svg><image href="a.svg"></image></svg>', 'image');
    commit('b.svg');
    expect(document.querySelector('image')!.getAttribute('href')).toBe('b.svg');

    open('<picture><source srcset="a.webp"><img src="a.png"></picture>', 'source');
    commit('b.webp');
    expect(document.querySelector('img')!.getAttribute('src')).toBe('b.webp');

    const div = open('<div style="background-image: url(a.png); color: red"></div>') as HTMLElement;
    expect(field().value).toContain('a.png');
    commit('b.png');
    expect(div.style.backgroundImage).toContain('b.png');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenLastCalledWith({ image: 'b.png' });
  });

  it('shows no field for elements without a picture', () => {
    expect(ui.root.querySelector('.media')).toBeNull();
  });

  it('offers the pictures inside an element that has none itself', () => {
    open('<a href="/"><svg id="s"><path d="M0 0"/></svg></a>');
    expect(ui.root.querySelector('.media')).toBeNull();
    button('svg#s').click();
    expect(handlers.onRetarget).toHaveBeenCalledWith(document.getElementById('s'));
  });

  it('turns an uploaded image into a data URL, and rejects other files', async () => {
    const img = open('<img src="a.png">');
    const input = ui.root.querySelector<HTMLInputElement>('input[type=file]')!;
    const pick = (file: File) => {
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      return new Promise((r) => setTimeout(r, 20));
    };
    await pick(new File(['x'], 'bad.txt', { type: 'text/plain' }));
    expect(q('.error').textContent).toContain('not an image');
    expect(img.getAttribute('src')).toBe('a.png');

    await pick(new File(['abc'], 'pic.png', { type: 'image/png' }));
    expect(img.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(field().value).toBe('Uploaded: pic.png');
  });
});

describe('pictures on ::before / ::after', () => {
  const rules = () => Array.from(document.styleSheets).flatMap((s) => Array.from(s.cssRules, (r) => r.cssText));

  function openOnGlyph() {
    editor.destroy();
    ui.destroy();
    document.body.innerHTML = '<span id="logo"></span>';
    target = document.getElementById('logo')!;
    stubPseudoStyles({ '::before': { content: '"\ue910"' }, '::after': { backgroundImage: 'url("arrow.svg")' } });
    ui = createUi(document);
    editor = openEditor(ui, target, handlers);
  }

  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.querySelectorAll('style').forEach((s) => s.remove());
  });

  it('lists each part as its own target, with the same link field', () => {
    openOnGlyph();
    const titles = Array.from(ui.root.querySelectorAll('h4'), (h) => h.textContent);
    expect(titles).toEqual(expect.arrayContaining(['Before: icon glyph', 'After: background image']));
  });

  it('previews a new picture with a rule, saves it under its part, and Cancel removes the preview', () => {
    openOnGlyph();
    const input = Array.from(ui.root.querySelectorAll<HTMLInputElement>('input[type=text]')).find((i) => i.placeholder === 'Link to a new image')!;
    input.value = 'https://x.com/new.png';
    input.dispatchEvent(new Event('change'));
    expect(rules().join()).toContain('new.png');
    expect(button('Save').disabled).toBe(false);
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ pseudo: { before: 'https://x.com/new.png' } });
    editor.revert();
    expect(rules()).toHaveLength(0);
    expect(target.attributes).toHaveLength(1); // only its id: the preview marker is gone
  });

  it('does not count our own marker as a hand edit', () => {
    openOnGlyph();
    const input = Array.from(ui.root.querySelectorAll<HTMLInputElement>('input[type=text]')).find((i) => i.placeholder === 'Link to a new image')!;
    input.value = 'https://x.com/new.png';
    input.dispatchEvent(new Event('change'));
    button('Save').click();
    expect(Object.keys(handlers.onSave.mock.calls[0]![0])).toEqual(['pseudo']);
  });

  it('says so when the site blocks the new address, and not for unrelated violations', () => {
    openOnGlyph();
    const input = Array.from(ui.root.querySelectorAll<HTMLInputElement>('input[type=text]')).find((i) => i.placeholder === 'Link to a new image')!;
    input.value = 'https://lh3.googleusercontent.com/a.png';
    input.dispatchEvent(new Event('change'));
    const violation = (blockedURI: string, effectiveDirective: string) =>
      document.dispatchEvent(Object.assign(new Event('securitypolicyviolation'), { blockedURI, effectiveDirective, violatedDirective: effectiveDirective }));
    const message = () => ui.root.querySelector<HTMLElement>('.error:not([hidden])')?.textContent;
    violation('https://other.com', 'img-src');
    violation('https://lh3.googleusercontent.com', 'script-src');
    expect(message()).toBeUndefined();
    violation('https://lh3.googleusercontent.com', 'img-src');
    expect(message()).toBe("This site's security policy blocks images from that address. Try uploading a file instead.");
  });
});

describe('an element whose picture is already swapped', () => {
  const rows = () => Array.from(ui.root.querySelectorAll('.row:not(.media)'), (r) => r.querySelector('input')!.value);

  beforeEach(() => {
    editor.destroy();
    ui.destroy();
    document.body.innerHTML = '<img id="i" alt="a" src="theirs.png" srcset="theirs2.png 2x">';
    target = document.getElementById('i')!;
    apply(target, { image: 'ours.png' });
    ui = createUi(document);
    editor = openEditor(ui, target, handlers);
  });

  it('leaves the picture attributes to the picture field', () => {
    expect(rows()).toEqual(['id', 'alt']);
  });

  it('saves other attribute changes without touching the picture', () => {
    const alt = Array.from(ui.root.querySelectorAll('.row:not(.media)')).find((r) => r.querySelector('input')!.value === 'alt')!;
    type(alt.querySelectorAll('input')[1]!, 'b');
    expect(target.getAttribute('src')).toBe('ours.png');
    button('Save').click();
    expect(handlers.onSave).toHaveBeenCalledWith({ attrs: { alt: 'b' } });
  });
});

describe('preview after save', () => {
  it('stays when the panel goes, until dropPreview', () => {
    editor.destroy();
    ui.destroy();
    document.body.innerHTML = '<span id="logo"></span>';
    target = document.getElementById('logo')!;
    stubPseudoStyles({ '::before': { content: '"\ue910"' } });
    ui = createUi(document);
    editor = openEditor(ui, target, handlers);
    const input = Array.from(ui.root.querySelectorAll<HTMLInputElement>('input[type=text]')).find((i) => i.placeholder === 'Link to a new image')!;
    input.value = 'https://x.com/new.png';
    input.dispatchEvent(new Event('change'));
    editor.destroy();
    expect(target.hasAttribute('data-inspect-saver-preview')).toBe(true);
    editor.dropPreview();
    expect(target.hasAttribute('data-inspect-saver-preview')).toBe(false);
    vi.restoreAllMocks();
  });
});

describe('picture note', () => {
  const note = () => ui.root.querySelector('.note')?.textContent ?? null;

  it('is not shown for an element without a picture', () => {
    expect(note()).toBeNull();
  });

  it('suggests not uploading private photos', () => {
    editor.destroy();
    ui.destroy();
    document.body.innerHTML = '<img id="i" src="a.png">';
    target = document.getElementById('i')!;
    ui = createUi(document);
    editor = openEditor(ui, target, handlers);
    expect(note()).toContain('private photos');
  });
});
