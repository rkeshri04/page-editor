import { onMessage, sendToBackground } from '../shared/messages';

onMessage((message) => {
  if (message.type === 'content-ping') return { type: 'pong', from: 'content', url: location.href };
  return undefined;
});

// Round trip content -> background, logged to the page console.
sendToBackground({ type: 'ping', from: 'content' }).then(
  (res) => console.log('[Inspect Saver] content script loaded; background replied', res),
  (err) => console.warn('[Inspect Saver] background unreachable', err),
);
