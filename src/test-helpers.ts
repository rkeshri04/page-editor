import { vi } from 'vitest';

/** The real one, captured once so stubbing again never wraps an earlier stub. */
const real = window.getComputedStyle.bind(window);

type PseudoStyle = Partial<Record<'backgroundImage' | 'maskImage' | 'content' | 'display', string>>;

/** jsdom has no pseudo-element styles. Make `getComputedStyle(el, '::before' | '::after')` return these (anything unset is empty). */
export function stubPseudoStyles(styles: Partial<Record<'::before' | '::after', PseudoStyle>>): void {
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
    if (!pseudo) return real(el);
    const style = styles[pseudo as '::before' | '::after'] ?? {};
    return { display: 'inline', backgroundImage: 'none', maskImage: 'none', content: 'none', getPropertyValue: () => '', ...style } as unknown as CSSStyleDeclaration;
  });
}
