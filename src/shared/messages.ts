import { api } from './browser';
import type { EditPatch } from './storage';
import type { Edit } from './types';

/** Every message in the extension. Add a variant here, then handle it in its receiver. */
export type Message =
  | { type: 'ping'; from: Sender }
  | { type: 'content-ping' }
  | { type: 'page-active' }
  | { type: 'start-pick' }
  | { type: 'start-edit'; selector: string; fallbacks: string[] }
  | { type: 'edits-status' }
  | { type: 'edits-for-url'; url: string }
  | { type: 'edits-list'; origin: string }
  | { type: 'edit-add'; edit: Edit }
  | { type: 'edit-update'; origin: string; id: string; patch: EditPatch }
  | { type: 'edit-remove'; origin: string; id: string }
  | { type: 'edits-clear'; origin?: string }
  | { type: 'edits-all' }
  | { type: 'edits-import'; edits: Edit[] };

export type Sender = 'popup' | 'content';

/** Response for each message type, keyed by `type`. */
export interface Responses {
  ping: { type: 'pong'; from: 'background'; echo: Sender };
  /** Content script → background: this tab can be edited, so show the colored toolbar icon. */
  'page-active': { ok: true };
  'content-ping': { type: 'pong'; from: 'content'; url: string };
  /** Popup → content script: begin pick mode on the page. */
  'start-pick': { ok: true };
  /** Popup → content script: open the editor on a saved edit's element. `ok: false` when it is not on the page. */
  'start-edit': { ok: boolean };
  /** Popup → content script: which edits this page loaded and which of them found their element. `searching` while the page is still being watched. */
  'edits-status': { loaded: string[]; matched: string[]; searching: boolean };
  /** Enabled edits that apply on the page (content script). */
  'edits-for-url': Edit[];
  /** All edits saved for an origin (popup). */
  'edits-list': Edit[];
  'edit-add': { ok: true };
  'edit-update': Edit | null;
  'edit-remove': { ok: true };
  /** Clears one origin, or everything when `origin` is omitted. */
  'edits-clear': { ok: true };
  /** Every saved edit on every site (export). */
  'edits-all': Edit[];
  /** Merge edits in; ones whose id already exists are skipped. */
  'edits-import': { added: number; skipped: number };
}

export type Response<M extends Message> = Responses[M['type']];

/** Send to the background worker (from popup or content script). */
export function sendToBackground<M extends Message>(message: M): Promise<Response<M>> {
  return api.runtime.sendMessage(message) as Promise<Response<M>>;
}

/** Send to the content script of a tab. */
export function sendToTab<M extends Message>(tabId: number, message: M): Promise<Response<M>> {
  return api.tabs.sendMessage(tabId, message) as Promise<Response<M>>;
}

type Reply = Responses[Message['type']];

/**
 * Register a handler. Return a response (or a promise of one), or undefined to ignore the message.
 * Uses sendResponse + `return true`, the one pattern that works in both Chrome and Firefox.
 */
export function onMessage(handler: (message: Message, sender: chrome.runtime.MessageSender) => Reply | Promise<Reply> | undefined): void {
  api.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
    const response = handler(message, sender);
    if (response === undefined) return false;
    void Promise.resolve(response).then(sendResponse);
    return true;
  });
}
