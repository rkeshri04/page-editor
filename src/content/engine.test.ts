// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createEdit } from '../shared/storage';
import type { Changes } from '../shared/types';
import { startEngine, type Engine } from './engine';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fast = { minGapMs: 5 };
let engine: Engine | undefined;

function edit(selector: string, changes: Changes) {
  return createEdit({ url: 'https://site.com/', selector, changes });
}

afterEach(() => {
  engine?.stop();
  engine = undefined;
  document.body.innerHTML = '';
});

describe('apply engine', () => {
  it('applies to elements already on the page', () => {
    document.body.innerHTML = '<h1 id="t">old</h1>';
    engine = startEngine(document, [edit('#t', { text: 'new' })], fast);
    expect(document.getElementById('t')!.textContent).toBe('new');
  });

  it('applies to elements rendered later', async () => {
    engine = startEngine(document, [edit('#late', { text: 'new', style: { color: 'red' } })], fast);
    document.body.innerHTML = '<p id="late">old</p>';
    await sleep(20);
    const el = document.getElementById('late')!;
    expect(el.textContent).toBe('new');
    expect(el.style.color).toBe('red');
  });

  it('re-applies after a framework overwrites the element', async () => {
    document.body.innerHTML = '<h1 id="t">old</h1>';
    engine = startEngine(document, [edit('#t', { text: 'new' })], fast);
    document.getElementById('t')!.textContent = 'framework';
    await sleep(20);
    expect(document.getElementById('t')!.textContent).toBe('new');
    document.body.innerHTML = '<h1 id="t">rerendered</h1>';
    await sleep(20);
    expect(document.getElementById('t')!.textContent).toBe('new');
  });

  it('skips selectors that match nothing, without errors', () => {
    document.body.innerHTML = '<p>x</p>';
    const edits = [edit('#missing', { text: 'a' }), edit('[[bad', { text: 'b' }), edit('p', { text: 'ok' })];
    expect(() => (engine = startEngine(document, edits, fast))).not.toThrow();
    expect(document.querySelector('p')!.textContent).toBe('ok');
  });

  it('settles: its own changes do not cause an endless loop', async () => {
    document.body.innerHTML = '<h1 id="t">old</h1>';
    let mutations = 0;
    const counter = new MutationObserver((records) => (mutations += records.length));
    counter.observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
    engine = startEngine(document, [edit('#t', { text: 'new', style: { color: 'red' } })], fast);
    await sleep(60);
    counter.disconnect();
    expect(mutations).toBeLessThan(5);
  });

  it('stops watching after the timeout', async () => {
    document.body.innerHTML = '<h1 id="t">old</h1>';
    engine = startEngine(document, [edit('#t', { text: 'new' })], { ...fast, timeoutMs: 20 });
    await sleep(40);
    document.getElementById('t')!.textContent = 'framework';
    await sleep(20);
    expect(document.getElementById('t')!.textContent).toBe('framework');
  });

  it('does nothing without edits', () => {
    document.body.innerHTML = '<h1 id="t">old</h1>';
    engine = startEngine(document, [], fast);
    expect(document.getElementById('t')!.textContent).toBe('old');
  });
});

describe('engine status', () => {
  it('reports which edits found their element, including removed ones', () => {
    document.body.innerHTML = '<h1 id="t">old</h1><p id="gone">x</p>';
    const hit = edit('#t', { text: 'new' });
    const removed = edit('#gone', { removed: true });
    const miss = edit('#nope', { text: 'x' });
    engine = startEngine(document, [hit, removed, miss], fast);
    expect([...engine.matched].sort()).toEqual([hit.id, removed.id].sort());
    expect(engine.running).toBe(true);
    engine.stop();
    expect(engine.running).toBe(false);
  });

  it('removes a position-selected element once, not the one that shifts into its place', async () => {
    document.body.innerHTML = '<ul><li>a</li><li>b</li><li>c</li></ul>';
    engine = startEngine(document, [edit('li:nth-of-type(2)', { removed: true })], fast);
    document.body.append(document.createElement('div'));
    await sleep(30);
    expect(Array.from(document.querySelectorAll('li'), (li) => li.textContent)).toEqual(['a', 'c']);
  });
});
