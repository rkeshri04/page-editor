// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getText, setText } from './text';

const make = (html: string) => {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
};

describe('editable text', () => {
  it('owns all the text of a leaf', () => {
    const el = make('<p>hello</p>');
    expect(getText(el)).toBe('hello');
    setText(el, 'bye');
    expect(el.textContent).toBe('bye');
  });

  it('edits the first real text node of a mixed element and keeps the children', () => {
    const el = make('<h1>\n  <b>x</b> Title <i>y</i> more</h1>');
    expect(getText(el)).toBe(' Title ');
    setText(el, 'New');
    expect(el.innerHTML).toBe('\n  <b>x</b>New<i>y</i> more');
  });

  it('keeps writing to the same node after it is cleared', () => {
    const el = make('<div>one<b>b</b>two</div>');
    setText(el, '');
    setText(el, 'again');
    expect(el.innerHTML).toBe('again<b>b</b>two');
  });

  it('has none for children only, or a shadow host', () => {
    expect(getText(make('<div><b>x</b></div>'))).toBeNull();
    const host = make('<my-card></my-card>');
    host.attachShadow({ mode: 'open' }).innerHTML = 'drawn';
    expect(getText(host)).toBeNull();
  });
});
