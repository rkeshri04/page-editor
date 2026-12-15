import { api } from './browser';

/** Every message in the extension. Add a variant here, then handle it in its receiver. */
export type Message =
  | { type: 'ping'; from: Sender }
  | { type: 'content-ping' };

export type Sender = 'popup' | 'content';

/** Response for each message type, keyed by `type`. */
export interface Responses {
  ping: { type: 'pong'; from: 'background'; echo: Sender };
  'content-ping': { type: 'pong'; from: 'content'; url: string };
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

/**
 * Register a handler. Return a response synchronously, or undefined to ignore the message.
 * Uses sendResponse + `return true`, the one pattern that works in both Chrome and Firefox.
 */
export function onMessage(handler: (message: Message) => Responses[Message['type']] | undefined): void {
  api.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
    const response = handler(message);
    if (response === undefined) return false;
    sendResponse(response);
    return true;
  });
}
