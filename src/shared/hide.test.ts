// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { hide, hiddenDisplay, isHidden, setHiddenDisplay, unhide } from './hide';

function make(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

describe('hide', () => {
  it('hides with display none !important and restores the exact markup', () => {
    const el = make('<p id="p">x</p>');
    hide(el);
    expect(isHidden(el)).toBe(true);
    expect(el.getAttribute('style')).toContain('display: none !important');
    unhide(el);
    expect(el.outerHTML).toBe('<p id="p">x</p>');
    expect(isHidden(el)).toBe(false);
  });

  it('remembers and restores an inline display, with its priority', () => {
    const el = make('<p style="display: flex !important; color: red">x</p>');
    hide(el);
    expect(hiddenDisplay(el)).toBe('flex');
    unhide(el);
    expect(el.style.display).toBe('flex');
    expect(el.style.getPropertyPriority('display')).toBe('important');
    expect(el.style.color).toBe('red');
  });

  it('hides again after the page sets display, and treats that as the display to restore', () => {
    const el = make('<p>x</p>');
    hide(el);
    el.style.display = 'block'; // a script
    hide(el);
    expect(el.style.getPropertyValue('display')).toBe('none');
    expect(el.style.getPropertyPriority('display')).toBe('important');
    unhide(el);
    expect(el.style.display).toBe('block');
  });

  it('is idempotent', () => {
    const el = make('<p>x</p>');
    hide(el);
    const once = el.outerHTML;
    hide(el);
    expect(el.outerHTML).toBe(once);
  });

  it('lets an edit change the display to restore while hidden', () => {
    const el = make('<p>x</p>');
    hide(el);
    setHiddenDisplay(el, 'grid');
    expect(el.style.getPropertyValue('display')).toBe('none');
    unhide(el);
    expect(el.style.display).toBe('grid');
  });
});
