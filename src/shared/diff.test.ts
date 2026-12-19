// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { apply, diff, snapshot } from './diff';

function make(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

/** Edit `a` into the target, then check apply(diff(a, b)) turns a fresh copy of `a` into `b`. */
function roundTrip(html: string, mutate: (el: HTMLElement) => void) {
  const a = make(html);
  const before = snapshot(a);
  mutate(a);
  const after = snapshot(a);
  const changes = diff(before, after);

  const fresh = make(html);
  apply(fresh, changes);
  return { changes, fresh, after };
}

const HTML = '<a id="x" class="old" href="/a" style="color: red; font-size: 12px">hello</a>';

describe('own markers', () => {
  it('snapshot leaves out attributes the extension sets', () => {
    const el = document.createElement('img');
    el.setAttribute('data-page-editor-applied', '');
    el.setAttribute('data-page-editor-preview', '');
    el.setAttribute('alt', 'x');
    expect(snapshot(el).attrs).toEqual({ alt: 'x' });
  });
});

describe('diff + apply', () => {
  it('text', () => {
    const { changes, fresh } = roundTrip(HTML, (el) => (el.textContent = 'bye'));
    expect(changes).toEqual({ text: 'bye' });
    expect(fresh.textContent).toBe('bye');
  });

  it('attributes: change, add and remove', () => {
    const { changes, fresh, after } = roundTrip(HTML, (el) => {
      el.setAttribute('class', 'new');
      el.setAttribute('title', 't');
      el.removeAttribute('href');
    });
    expect(changes.attrs).toEqual({ class: 'new', title: 't', href: null });
    expect(snapshot(fresh)).toEqual(after);
  });

  it('style: change, add and remove', () => {
    const { changes, fresh, after } = roundTrip(HTML, (el) => {
      el.style.color = 'blue';
      el.style.removeProperty("font-size");
      el.style.opacity = '0.5';
    });
    expect(changes.style).toEqual({ color: 'blue', "font-size": null, opacity: '0.5' });
    expect(snapshot(fresh)).toEqual(after);
  });

  it('hiding keeps the element in the page, and snapshot does not report the hiding as a style', () => {
    const a = make(HTML);
    const before = snapshot(a);
    apply(a, { removed: true });
    expect(a.isConnected).toBe(true);
    expect(a.style.getPropertyValue('display')).toBe('none');
    expect(a.style.getPropertyPriority('display')).toBe('important');
    const after = snapshot(a);
    expect(after.style).toEqual(before.style);
    expect(diff(before, after)).toEqual({ removed: true });
    apply(a, { removed: false });
    expect(diff(before, snapshot(a))).toEqual({});
  });

  it('hiding does not stop the other changes from applying', () => {
    const a = make(HTML);
    apply(a, { removed: true, text: 'bye', style: { color: 'blue' } });
    expect(a.textContent).toBe('bye');
    expect(a.style.color).toBe('blue');
    apply(a, { removed: false });
    expect(a.style.color).toBe('blue');
    expect(a.style.display).toBe('');
  });

  it('no changes gives an empty diff', () => {
    expect(roundTrip(HTML, () => undefined).changes).toEqual({});
  });

  it('tracks the own text of an element with children and leaves the children alone', () => {
    const el = make('<div>a<b>b</b></div>');
    expect(snapshot(el).text).toBe('a');
    expect(diff(snapshot(el), { ...snapshot(el), text: null })).toEqual({});
    apply(el, { text: 'x' });
    expect(el.innerHTML).toBe('x<b>b</b>');
  });

  it('has no text for an element with children but no text of its own', () => {
    expect(snapshot(make('<div><b>b</b></div>')).text).toBeNull();
  });

  it('apply is idempotent', () => {
    const { changes, fresh } = roundTrip(HTML, (el) => {
      el.textContent = 'x';
      el.style.color = 'blue';
    });
    const once = fresh.outerHTML;
    apply(fresh, changes);
    expect(fresh.outerHTML).toBe(once);
  });
});

describe('form fields', () => {
  it('sets the live value of an input, not just its default attribute', () => {
    const input = make('<input value="a">') as HTMLInputElement;
    input.value = 'typed by the user';
    apply(input, { attrs: { value: 'saved' } });
    expect(input.value).toBe('saved');
    apply(input, { attrs: { value: null } });
    expect(input.value).toBe('');
  });

  it('sets the live value of a textarea when its text changes', () => {
    const area = make('<textarea>a</textarea>') as HTMLTextAreaElement;
    area.value = 'typed';
    apply(area, { text: 'saved' });
    expect(area.value).toBe('saved');
  });
});
