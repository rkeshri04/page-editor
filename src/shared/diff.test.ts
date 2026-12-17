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

  it('removal', () => {
    const a = make(HTML);
    const before = snapshot(a);
    const changes = diff(before, { ...before, removed: true });
    expect(changes).toEqual({ removed: true });
    apply(a, changes);
    expect(document.body.children).toHaveLength(0);
  });

  it('no changes gives an empty diff', () => {
    expect(roundTrip(HTML, () => undefined).changes).toEqual({});
  });

  it('does not track text of elements with children', () => {
    const el = make('<div>a<b>b</b></div>');
    expect(snapshot(el).text).toBeNull();
    expect(diff(snapshot(el), { ...snapshot(el), text: null })).toEqual({});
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
