import { api } from '../shared/browser';
import { onMessage, sendToBackground } from '../shared/messages';
import { resolveElement } from '../shared/selector';
import { createStore } from '../shared/storage';
import { startEngine, type Engine } from './engine';
import { dropEarlyRules, keepEarlyRules, takeEarlyRules } from './early';
import { buildRules, installRules, isEmptyRuleSet, type RuleSet, type Rules } from './rules';
import { startPickSession, type SessionHooks } from './session';

/** What keeps the saved edits applied on this page. */
interface Live {
  engine: Engine;
  rules: Rules;
  /** Their text, kept for the next reload (see `early.ts`). */
  ruleSet: RuleSet;
  loaded: string[];
}

let live: Live | undefined;
/** The rules left in place while the editor is open (pictures on pseudo-elements). */
let held: Rules | undefined;
/** Rules from before a reload, installed at once until the saved edits are read. */
const kept = takeEarlyRules(window);
let early: Rules | undefined = kept ? installRules(document, kept) : undefined;
/** Reads only: saved edits are read straight from storage (no wait for the background to wake), writes go through the background. */
const store = createStore(api.storage.local);
/** Bumped to cancel a load that is still waiting for storage. */
let generation = 0;

function stop(): void {
  live?.engine.stop();
  live?.rules.remove();
  held?.remove();
  early?.remove();
  live = held = early = undefined;
}

/** (Re)load the enabled edits that match this page and keep them applied. */
async function load(): Promise<void> {
  const mine = ++generation;
  const edits = await store.listForUrl(location.href, true);
  if (mine !== generation) return;
  const ruleSet = buildRules(document, edits);
  const rules = installRules(document, ruleSet); // before `stop` takes the early rules away, so there is no gap
  stop();
  live = { engine: startEngine(document, edits), rules, ruleSet, loaded: edits.map((e) => e.id) };
}

const warn = (err: unknown) => console.warn('[Inspect Saver] could not load edits', err);

// While the editor is open nothing re-applies saved edits (it would undo the preview); afterwards they load again.
// Saved pictures stay in view meanwhile: element pictures are swapped on the element, pseudo-element ones keep their rule.
const sessionHooks: SessionHooks = {
  onStart() {
    generation++;
    early?.remove();
    early = undefined;
    live?.engine.flush(); // elements that only a hide rule was holding back get hidden inline before the rule goes
    live?.engine.stop();
    live?.rules.keepPicturesOnly();
    held = live?.rules;
    live = undefined;
  },
  onEnd: () => load().catch(warn),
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
addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  markActive();
  dropEarlyRules(window); // kept on `pagehide`, but this page came back instead of loading again
});
// Leave this page's rules for its next load (a reload), so they apply before the first paint. Not while editing.
addEventListener('pagehide', () => live && !isEmptyRuleSet(live.ruleSet) && keepEarlyRules(window, live.ruleSet));
