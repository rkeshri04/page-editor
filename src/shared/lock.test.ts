// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { apply, diff, snapshot } from './diff';

function make(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

describe('blockClick', () => {
  it('swaps the href for javascript:void(0) but snapshot still reports it', () => {
    const a = make('<a href="/x" class="c">go</a>');
    const before = snapshot(a);
    apply(a, { blockClick: true });
    expect(a.getAttribute('href')).toBe('javascript:void(0)');
    const after = snapshot(a);
    expect(after.blockClick).toBe(true);
    expect(after.attrs).toEqual(before.attrs);
    expect(diff(before, after)).toEqual({ blockClick: true });
  });

  it('stops the click from reaching the page, including from children', () => {
    document.body.innerHTML = '<button id="b"><span id="s">x</span></button>';
    const page = vi.fn();
    document.getElementById('b')!.addEventListener('click', page);
    apply(document.getElementById('b')!, { blockClick: true });
    document.getElementById('s')!.click();
    expect(page).not.toHaveBeenCalled();
  });

  it('leaves other elements clickable', () => {
    document.body.innerHTML = '<button id="a">a</button><button id="b">b</button>';
    const page = vi.fn();
    document.getElementById('b')!.addEventListener('click', page);
    apply(document.getElementById('a')!, { blockClick: true });
    document.getElementById('b')!.click();
    expect(page).toHaveBeenCalledOnce();
  });

  it('is stable when applied again with an href change, and undoes cleanly', () => {
    const a = make('<a href="/x" style="margin: 1px">go</a>');
    const changes = { blockClick: true, attrs: { href: '/y' } };
    apply(a, changes);
    apply(a, changes);
    expect(a.getAttribute('href')).toBe('javascript:void(0)');
    expect(snapshot(a).attrs.href).toBe('/y');
    apply(a, { blockClick: false });
    expect(a.getAttribute('href')).toBe('/y');
    expect(a.getAttribute('style')).toBe('margin: 1px');
  });

  it('undoing restores the original after a preview', () => {
    const a = make('<a href="/x">go</a>');
    const before = snapshot(a);
    apply(a, { blockClick: true });
    apply(a, diff(snapshot(a), before));
    expect(a.getAttribute('href')).toBe('/x');
    expect(snapshot(a).blockClick).toBe(false);
  });
});
