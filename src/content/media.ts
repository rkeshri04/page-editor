/** Finding the picture an element shows, so the editor can offer to replace it (see `shared/image.ts` for how). */
import { cssImage, pseudoPicture, type PseudoPicture } from '../shared/image';
import type { PseudoPart } from '../shared/types';

/** Uploads are stored inside the edit, so keep them small. */
export const MAX_UPLOAD_BYTES = 1024 * 1024;

const SVG_NS = 'http://www.w3.org/2000/svg';
/** How many descendants `findPictures` looks at. */
const SCAN_LIMIT = 300;

export interface MediaSource {
  /** Shown above the field. */
  label: string;
  /** The address the picture has now. Empty when it has none to show (an inline SVG drawing). */
  current: string;
}

export interface PseudoSource extends MediaSource {
  part: PseudoPart;
}

const PARTS: PseudoPart[] = ['before', 'after'];
const KIND_LABELS: Record<PseudoPicture['kind'], string> = { glyph: 'icon glyph', background: 'background image', mask: 'mask image' };

/** One address out of a `srcset` ("a.png 1x, b.png 2x"). */
const firstCandidate = (srcset: string): string => srcset.trim().split(/\s*,\s+|\s+/)[0] ?? '';

/** The picture an element shows, or null when it shows none we can replace. */
export function detectMedia(el: Element): MediaSource | null {
  const attr = (name: string) => el.getAttribute(name) ?? '';
  switch (el.localName) {
    case 'img':
      return { label: 'Image', current: (el as HTMLImageElement).currentSrc || attr('src') };
    case 'video':
      return { label: 'Poster image', current: attr('poster') };
    case 'image':
      return { label: 'Image', current: attr('href') || attr('xlink:href') };
    case 'source':
      return el.parentElement?.localName === 'picture' ? { label: 'Image', current: firstCandidate(attr('srcset')) } : null;
    case 'input':
      if (attr('type').toLowerCase() === 'image') return { label: 'Image', current: attr('src') };
      break;
    case 'svg':
      if (el.namespaceURI === SVG_NS) return { label: 'Inline SVG drawing', current: '' };
  }
  const css = cssImage(el);
  return css ? { label: 'Background image', current: css.url } : null;
}

/** The pictures drawn by an element's `::before` and `::after` (icon-font glyphs, backgrounds), one entry per part that draws one. */
export function detectPseudoMedia(el: Element): PseudoSource[] {
  return PARTS.flatMap((part) => {
    const picture = pseudoPicture(el, part);
    return picture ? [{ part, label: `${part === 'before' ? 'Before' : 'After'}: ${KIND_LABELS[picture.kind]}`, current: picture.url }] : [];
  });
}

/** Elements around `el` that show a picture: the SVG it sits inside, and the pictures within it. */
export function findPictures(el: Element, limit = 6): Element[] {
  const found: Element[] = [];
  const svg = el.closest('svg');
  if (svg && svg !== el) found.push(svg);
  for (const [i, candidate] of Array.from(el.querySelectorAll('*')).entries()) {
    if (i >= SCAN_LIMIT || found.length >= limit) break;
    const insideSvg = candidate.closest('svg');
    if (candidate.localName === 'source' || (insideSvg && insideSvg !== candidate && candidate.localName !== 'image')) continue;
    if (detectMedia(candidate) || detectPseudoMedia(candidate).length) found.push(candidate);
  }
  return found;
}

/** Read an image file as a `data:` URL. Rejects anything that isn't an image or is too large. */
export function readImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) return Promise.reject(new Error('That file is not an image.'));
  if (file.size > MAX_UPLOAD_BYTES) return Promise.reject(new Error('That image is over 1 MB. Use a link instead.'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(file);
  });
}
