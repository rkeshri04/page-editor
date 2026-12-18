// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blockedMessage, watchBlockedImage } from './csp';

const violation = (blockedURI: string, effectiveDirective = 'img-src') =>
  document.dispatchEvent(Object.assign(new Event('securitypolicyviolation'), { blockedURI, effectiveDirective, violatedDirective: effectiveDirective }));

afterEach(() => vi.useRealTimers());

describe('watchBlockedImage', () => {
  it('fires when an image from our address is refused (a refused cross-origin link is reported by its origin)', () => {
    const blocked = vi.fn();
    watchBlockedImage(document, 'https://lh3.googleusercontent.com/a/photo.png', blocked);
    violation('https://lh3.googleusercontent.com');
    expect(blocked).toHaveBeenCalledOnce();
  });

  it('fires for a refused upload (data: is reported as "data")', () => {
    const blocked = vi.fn();
    watchBlockedImage(document, 'data:image/png;base64,AAAA', blocked);
    violation('data');
    expect(blocked).toHaveBeenCalledOnce();
  });

  it('ignores other addresses and other directives', () => {
    const blocked = vi.fn();
    const stop = watchBlockedImage(document, 'https://a.com/x.png', blocked);
    violation('https://b.com');
    violation('https://a.com/x.png', 'script-src');
    violation('inline');
    violation('data');
    expect(blocked).not.toHaveBeenCalled();
    stop();
  });

  it('stops after it is cancelled or after a few seconds', () => {
    vi.useFakeTimers();
    const blocked = vi.fn();
    watchBlockedImage(document, 'https://a.com/x.png', blocked)();
    violation('https://a.com');
    watchBlockedImage(document, 'https://a.com/x.png', blocked);
    vi.advanceTimersByTime(6000);
    violation('https://a.com');
    expect(blocked).not.toHaveBeenCalled();
  });
});

describe('blockedMessage', () => {
  it('tells uploads and links apart', () => {
    expect(blockedMessage('https://a.com/x.png')).toContain('Try uploading a file instead');
    expect(blockedMessage('data:image/png;base64,AA')).toContain('uploaded images');
  });
});
