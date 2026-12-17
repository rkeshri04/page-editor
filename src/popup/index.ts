import { api } from '../shared/browser';
import { sendToBackground, sendToTab } from '../shared/messages';
import type { Scope } from '../shared/types';
import { describeScope, groupEdits, isMissing, summarizeChanges, type Group } from './summary';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = $('status');
const pick = $<HTMLButtonElement>('pick');
const list = $<HTMLUListElement>('list');
const empty = $('empty');
const clearSite = $<HTMLButtonElement>('clear-site');
const clearAll = $<HTMLButtonElement>('clear-all');

let tabId: number | undefined;
let origin: string | undefined;
let pageUrl = '';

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
    pageUrl = url;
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

const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Apply a change to every saved edit of an element, then reload the list. */
async function changeAll(group: Group, patch: { enabled?: boolean; scope?: Scope }): Promise<void> {
  await Promise.all(group.edits.map((e) => sendToBackground({ type: 'edit-update', origin: e.origin, id: e.id, patch })));
  await refresh();
}

function renderGroup(group: Group, missing: boolean): HTMLLIElement {
  const li = el('li', group.enabled ? '' : 'off');

  const title = el('div', 'title');
  title.append(el('span', 'kind', group.label), el('span', 'scope-tag', describeScope(group)));
  title.title = group.selector;
  li.append(title, el('div', 'meta', `${summarizeChanges(group.changes)} · ${DATE.format(group.updatedAt)}`));
  if (missing) li.append(el('div', 'missing', 'Target not found on this page. The site may have changed.'));

  const row = el('div', 'row');
  const toggle = el('input');
  toggle.type = 'checkbox';
  toggle.className = 'switch';
  toggle.checked = group.enabled;
  toggle.title = group.enabled ? 'On: applied on page load' : 'Off: not applied';
  toggle.addEventListener('change', () => changeAll(group, { enabled: toggle.checked }));

  const scope = el('select', 'grow');
  for (const [value, label] of SCOPES) scope.append(new Option(label, value, false, value === group.scope));
  scope.addEventListener('change', () => changeAll(group, { scope: scope.value as Scope }));

  const editButton = el('button', '', 'Edit');
  editButton.disabled = missing;
  editButton.addEventListener('click', async () => {
    if (tabId === undefined) return;
    status.textContent = '';
    try {
      const { ok } = await sendToTab(tabId, { type: 'start-edit', selector: group.selector, fallbacks: group.fallbacks });
      if (ok) window.close();
      else status.textContent = 'This element is not on the current page.';
    } catch {
      status.textContent = 'Cannot edit on this page. Try reloading it.';
    }
  });

  const remove = el('button', 'danger', 'Delete');
  remove.addEventListener('click', async () => {
    await Promise.all(group.edits.map((e) => sendToBackground({ type: 'edit-remove', origin: e.origin, id: e.id })));
    await refresh();
  });

  row.append(toggle, scope, editButton, remove);
  li.append(row);
  return li;
}

/** What the page loaded and matched, or null while it is still looking (or can't say). */
async function findStatus(): Promise<{ loaded: Set<string>; matched: Set<string> } | null> {
  if (tabId === undefined) return null;
  try {
    const { loaded, matched, searching } = await sendToTab(tabId, { type: 'edits-status' });
    return searching ? null : { loaded: new Set(loaded), matched: new Set(matched) };
  } catch {
    return null;
  }
}

async function refresh(): Promise<void> {
  if (!origin) return;
  $('origin').textContent = origin;
  const edits = await sendToBackground({ type: 'edits-list', origin });
  const groups = groupEdits(edits);
  const found = await findStatus();
  list.replaceChildren(...groups.map((g) => renderGroup(g, found !== null && isMissing(g, pageUrl, found.loaded, found.matched))));
  empty.hidden = groups.length > 0;
  clearSite.hidden = groups.length === 0;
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

$('options').addEventListener('click', () => {
  void api.runtime.openOptionsPage();
  window.close();
});

connectToPage()
  .then(refresh)
  .catch((err) => (status.textContent = `error: ${String(err)}`));
