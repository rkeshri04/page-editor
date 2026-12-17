/** The page-side UI shell: one Shadow DOM host (closed, style-isolated) holding the pick shield, highlight box and panel. */

export interface Ui {
  host: HTMLElement;
  root: ShadowRoot;
  /** Full-screen layer that swallows pointer events so page elements never see them. Hidden by default. */
  shield: HTMLElement;
  /** Outline an element (or hide the outline with null). Follows scroll and resize. */
  highlight(el: Element | null): void;
  /** Show a short message in the corner. */
  toast(text: string): void;
  destroy(): void;
}

const HOST_STYLE = [
  'all: initial', 'display: block', 'position: fixed', 'inset: 0', 'z-index: 2147483647', 'pointer-events: none',
].map((rule) => `${rule} !important`).join(';');

export const CSS = `
  [hidden] { display: none !important; }
  * { box-sizing: border-box; }
  .shield { position: fixed; inset: 0; pointer-events: auto; cursor: crosshair; }
  .box { position: fixed; border: 2px solid #2563eb; background: rgba(37, 99, 235, 0.15); pointer-events: none; }
  .tag { position: absolute; left: -2px; bottom: 100%; margin-bottom: 2px; padding: 2px 6px; white-space: nowrap;
    font: 11px/1.3 ui-monospace, Menlo, monospace; color: #fff; background: #2563eb; border-radius: 3px; }
  .box.inside .tag { bottom: auto; top: 0; margin: 0; }
  .toast { position: fixed; right: 16px; bottom: 16px; padding: 8px 12px; border-radius: 6px; pointer-events: none;
    font: 13px system-ui, sans-serif; color: #fff; background: #111827; }
  .panel { position: fixed; top: 16px; right: 16px; width: 320px; max-height: calc(100vh - 32px); overflow: auto;
    pointer-events: auto; font: 13px/1.4 system-ui, sans-serif; color: #111827; background: #fff;
    border: 1px solid #d1d5db; border-radius: 8px; box-shadow: 0 8px 28px rgba(0, 0, 0, 0.25); }
  .head { display: flex; align-items: center; gap: 8px; padding: 8px 10px; cursor: move; user-select: none;
    background: #f3f4f6; border-bottom: 1px solid #e5e7eb; border-radius: 8px 8px 0 0; }
  .head b { flex: 1; font-size: 13px; }
  .body { padding: 10px; display: flex; flex-direction: column; gap: 10px; }
  .target { font: 12px ui-monospace, Menlo, monospace; word-break: break-all; color: #374151; }
  h4 { margin: 0 0 4px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #6b7280; }
  .row { display: flex; gap: 4px; margin-bottom: 4px; }
  input, textarea { font: 12px ui-monospace, Menlo, monospace; color: #111827; background: #fff; min-width: 0;
    border: 1px solid #d1d5db; border-radius: 4px; padding: 4px 6px; }
  input[type=text] { flex: 1; }
  textarea { width: 100%; min-height: 56px; resize: vertical; }
  input:disabled, textarea:disabled { background: #f3f4f6; color: #9ca3af; }
  button { font: 12px system-ui, sans-serif; color: #111827; background: #fff; cursor: pointer;
    border: 1px solid #d1d5db; border-radius: 4px; padding: 4px 8px; }
  button:hover:not(:disabled) { background: #f3f4f6; }
  button:disabled { color: #9ca3af; cursor: default; }
  button.primary { color: #fff; background: #2563eb; border-color: #2563eb; }
  button.primary:hover:not(:disabled) { background: #1d4ed8; }
  button.primary:disabled { background: #93c5fd; border-color: #93c5fd; color: #fff; }
  .row.media { align-items: center; }
  .picks { display: flex; flex-wrap: wrap; gap: 4px; }
  .thumb { width: 36px; height: 36px; flex: none; object-fit: contain; border: 1px solid #d1d5db; border-radius: 4px; background: #f3f4f6; }
  .muted { color: #6b7280; font-size: 12px; }
  .error { color: #b91c1c; font-size: 12px; }
  label.remove { display: flex; gap: 6px; align-items: center; }
  .foot { display: flex; justify-content: flex-end; gap: 6px; }
`;

/** `tag#id.class` for labels. */
export function describe(el: Element): string {
  const classes = Array.from(el.classList).slice(0, 2).map((c) => `.${c}`).join('');
  const text = el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + classes;
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

export function createUi(doc: Document): Ui {
  const win = doc.defaultView!;
  const host = doc.createElement('div');
  host.setAttribute('style', HOST_STYLE);
  const root = host.attachShadow({ mode: 'closed' });

  const style = doc.createElement('style');
  style.textContent = CSS;
  const shield = doc.createElement('div');
  shield.className = 'shield';
  shield.hidden = true;
  const box = doc.createElement('div');
  box.className = 'box';
  box.hidden = true;
  const tag = doc.createElement('div');
  tag.className = 'tag';
  box.append(tag);
  root.append(style, shield, box);
  doc.documentElement.append(host);

  let target: Element | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  const draw = () => {
    if (!target) {
      box.hidden = true;
      return;
    }
    const r = target.getBoundingClientRect();
    if (!r.width && !r.height) {
      box.hidden = true; // a hidden element has no place to outline
      return;
    }
    box.style.left = `${r.left}px`;
    box.style.top = `${r.top}px`;
    box.style.width = `${r.width}px`;
    box.style.height = `${r.height}px`;
    box.classList.toggle('inside', r.top < 24);
    tag.textContent = `${describe(target)}  ${Math.round(r.width)}×${Math.round(r.height)}`;
    box.hidden = false;
  };

  win.addEventListener('scroll', draw, true);
  win.addEventListener('resize', draw);

  return {
    host,
    root,
    shield,
    highlight(el) {
      target = el;
      draw();
    },
    toast(text) {
      const el = doc.createElement('div');
      el.className = 'toast';
      el.textContent = text;
      root.append(el);
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.remove(), 2500);
    },
    destroy() {
      clearTimeout(toastTimer);
      win.removeEventListener('scroll', draw, true);
      win.removeEventListener('resize', draw);
      host.remove();
    },
  };
}
