import { api } from '../shared/browser';
import { sendToBackground, sendToTab } from '../shared/messages';
import type { Edit, Scope } from '../shared/types';
import { describeScope, summarizeChanges } from './summary';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $('status');
const pick = $<HTMLButtonElement>('pick');
const list = $<HTMLUListElement>('list');
const empty = $('empty');
const clearSite = $<HTMLButtonElement>('clear-site');
const clearAll = $<HTMLButtonElement>('clear-all');

let tabId: number | undefined;
let origin: string | undefined;

pick.addEventListener('click', async () => {
  if (tabId === undefined) return;
  try {
    await sendToTab(tabId, { type: 'start-pick' });
    window.close();
  } catch {
    status.textContent = 'Cannot pick on this page. Try reloading it.';
  }
});

/** Find the active tab and its origin by asking its content script. */
async function connectToPage(): Promise<void> {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return;
  try {
    const { url } = await sendToTab(tab.id, { type: 'content-ping' });
    tabId = tab.id;
    origin = new URL(url).origin;
    pick.disabled = false;
  } catch {
    status.textContent = 'Not available on this page. Try reloading it.';
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const SCOPES: [Scope, string][] = [
  ['site', 'Whole site'],
  ['path', 'This path'],
  ['url', 'Exact URL'],
];

function renderEdit(edit: Edit): HTMLLIElement {
  const li = el('li', edit.enabled ? '' : 'off');
  li.append(el('div', 'sel', edit.selector));
  li.append(
    el('div', 'meta', `${summarizeChanges(edit.changes)} · ${describeScope(edit)} · ${new Date(edit.createdAt).toLocaleString()}`),
  );

  const row = el('div', 'row');
  const toggleLabel = el('label');
  const toggle = el('input');
  toggle.type = 'checkbox';
  toggle.checked = edit.enabled;
  toggle.addEventListener('change', () => change({ enabled: toggle.checked }));
  toggleLabel.append(toggle, 'On');

  const scope = el('select', 'grow');
  for (const [value, label] of SCOPES) scope.append(new Option(label, value, false, value === edit.scope));
  scope.addEventListener('change', () => change({ scope: scope.value as Scope }));

  const remove = el('button', 'danger', 'Delete');
  remove.addEventListener('click', async () => {
    await sendToBackground({ type: 'edit-remove', origin: edit.origin, id: edit.id });
    await refresh();
  });

  row.append(toggleLabel, scope, remove);
  li.append(row);

  async function change(patch: { enabled?: boolean; scope?: Scope }): Promise<void> {
    await sendToBackground({ type: 'edit-update', origin: edit.origin, id: edit.id, patch });
    await refresh();
  }
  return li;
}

async function refresh(): Promise<void> {
  if (!origin) return;
  $('origin').textContent = origin;
  const edits = [...(await sendToBackground({ type: 'edits-list', origin }))].sort((a, b) => b.createdAt - a.createdAt);
  list.replaceChildren(...edits.map(renderEdit));
  empty.hidden = edits.length > 0;
  clearSite.hidden = edits.length === 0;
  clearAll.hidden = false;
}

/** Two-step button: the first click asks to confirm, the second runs the action. */
function confirmable(button: HTMLButtonElement, label: string, action: () => Promise<void>): void {
  let timer: number | undefined;
  const reset = () => {
    button.textContent = label;
    delete button.dataset.armed;
  };
  reset();
  button.addEventListener('click', async () => {
    if (button.dataset.armed) {
      clearTimeout(timer);
      reset();
      await action();
      return;
    }
    button.dataset.armed = '1';
    button.textContent = 'Click again to confirm';
    timer = window.setTimeout(reset, 3000);
  });
}

confirmable(clearSite, 'Clear all for this site', async () => {
  if (origin) await sendToBackground({ type: 'edits-clear', origin });
  await refresh();
});
confirmable(clearAll, 'Clear all sites', async () => {
  await sendToBackground({ type: 'edits-clear' });
  await refresh();
});

connectToPage()
  .then(refresh)
  .catch((err) => (status.textContent = `error: ${String(err)}`));
