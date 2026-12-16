import { onMessage, sendToBackground } from '../shared/messages';
import { startEngine } from './engine';
import { startPickSession } from './session';

onMessage((message) => {
  if (message.type === 'content-ping') return { type: 'pong', from: 'content', url: location.href };
  if (message.type === 'start-pick') {
    startPickSession(document);
    return { ok: true };
  }
  return undefined;
});

// Load the enabled edits that match this page and keep them applied.
sendToBackground({ type: 'edits-for-url', url: location.href }).then(
  (edits) => startEngine(document, edits),
  (err) => console.warn('[Inspect Saver] could not load edits', err),
);
