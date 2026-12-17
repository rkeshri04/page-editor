import { onMessage, sendToBackground } from '../shared/messages';
import { resolveElement } from '../shared/selector';
import { startEngine, type Engine } from './engine';
import { installHideRules } from './hide-rules';
import { startPickSession, type SessionHooks } from './session';

/** What keeps the saved edits applied on this page. */
interface Live {
  engine: Engine;
  rules: { remove(): void };
  loaded: string[];
}

let live: Live | undefined;
/** Bumped to cancel a load that is still waiting for the background. */
let generation = 0;

function stop(): void {
  live?.engine.stop();
  live?.rules.remove();
  live = undefined;
}

/** (Re)load the enabled edits that match this page and keep them applied. */
async function load(): Promise<void> {
  const mine = ++generation;
  const edits = await sendToBackground({ type: 'edits-for-url', url: location.href });
  if (mine !== generation) return;
  stop();
  live = { engine: startEngine(document, edits), rules: installHideRules(document, edits), loaded: edits.map((e) => e.id) };
}

const warn = (err: unknown) => console.warn('[Inspect Saver] could not load edits', err);

// While the editor is open nothing re-applies saved edits (it would undo the preview); afterwards they load again.
const sessionHooks: SessionHooks = {
  onStart() {
    generation++;
    live?.engine.flush(); // elements that only a hide rule was holding back get hidden inline before the rule goes
    stop();
  },
  onEnd() {
    load().catch(warn);
  },
};

onMessage((message) => {
  if (message.type === 'content-ping') return { type: 'pong', from: 'content', url: location.href };
  if (message.type === 'start-pick') {
    startPickSession(document, sessionHooks);
    return { ok: true };
  }
  if (message.type === 'start-edit') {
    const element = resolveElement(document, message.selector, message.fallbacks);
    if (element) startPickSession(document, sessionHooks, { element, selector: message.selector, fallbacks: message.fallbacks });
    return { ok: element !== null };
  }
  if (message.type === 'edits-status') return { loaded: live?.loaded ?? [], matched: [...(live?.engine.matched ?? [])], searching: live?.engine.searching ?? false };
  return undefined;
});

load().catch(warn);

// Light up the toolbar icon for this tab. Again on back/forward cache restores, when this script does not re-run.
const markActive = () => void sendToBackground({ type: 'page-active' }).catch(() => undefined);
markActive();
addEventListener('pageshow', (e) => e.persisted && markActive());
