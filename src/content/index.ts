import { onMessage, sendToBackground } from '../shared/messages';
import { resolveElement } from '../shared/selector';
import { startEngine, type Engine } from './engine';
import { startPickSession } from './session';

let engine: Engine | undefined;
let loaded: string[] = [];

onMessage((message) => {
  if (message.type === 'content-ping') return { type: 'pong', from: 'content', url: location.href };
  if (message.type === 'start-pick') {
    startPickSession(document);
    return { ok: true };
  }
  if (message.type === 'start-edit') {
    const target = resolveElement(document, message.selector, message.fallbacks);
    if (target) startPickSession(document, target);
    return { ok: target !== null };
  }
  if (message.type === 'edits-status') return { loaded, matched: [...(engine?.matched ?? [])], searching: engine?.running ?? false };
  return undefined;
});

// Load the enabled edits that match this page and keep them applied.
sendToBackground({ type: 'edits-for-url', url: location.href }).then(
  (edits) => {
    loaded = edits.map((e) => e.id);
    engine = startEngine(document, edits);
  },
  (err) => console.warn('[Inspect Saver] could not load edits', err),
);
