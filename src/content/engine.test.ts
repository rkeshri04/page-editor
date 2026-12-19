// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { APPLIED_ATTR } from '../shared/marker';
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

  it('keeps watching after it settles, but passes are far apart', async () => {
    document.body.innerHTML = '<h1 id="t">old</h1>';
    engine = startEngine(document, [edit('#t', { text: 'new' })], { ...fast, settleMs: 20, slowGapMs: 60 });
    await sleep(40);
    expect(engine.searching).toBe(false);
    document.getElementById('t')!.textContent = 'framework'; // a lazy loader, long after load
    await sleep(100);
    expect(document.getElementById('t')!.textContent).toBe('new');
  });

  it('does nothing without edits', () => {
    document.body.innerHTML = '<h1 id="t">old</h1>';
    engine = startEngine(document, [], fast);
    expect(document.getElementById('t')!.textContent).toBe('old');
  });
});

describe('engine status', () => {
  it('reports which edits found their element', () => {
    document.body.innerHTML = '<h1 id="t">old</h1><p id="gone">x</p>';
    const hit = edit('#t', { text: 'new' });
    const hidden = edit('#gone', { removed: true });
    const miss = edit('#nope', { text: 'x' });
    engine = startEngine(document, [hit, hidden, miss], fast);
    expect([...engine.matched].sort()).toEqual([hit.id, hidden.id].sort());
    expect(engine.searching).toBe(true);
    engine.stop();
    expect(engine.searching).toBe(false);
  });

  it('hides an element and keeps it hidden when the page rewrites its style', async () => {
    document.body.innerHTML = '<ul><li>a</li><li>b</li><li>c</li></ul>';
    engine = startEngine(document, [edit('li:nth-of-type(2)', { removed: true })], fast);
    const li = document.querySelectorAll('li')[1] as HTMLElement;
    expect(li.style.display).toBe('none');
    li.setAttribute('style', 'display: block');
    await sleep(30);
    expect(li.style.display).toBe('none');
    expect(Array.from(document.querySelectorAll('li'), (l) => (l as HTMLElement).style.display)).toEqual(['', 'none', '']);
  });

  it('flush applies right away', () => {
    document.body.innerHTML = '<h1 id="t">old</h1>';
    engine = startEngine(document, [edit('#t', { text: 'new' })], fast);
    document.getElementById('t')!.textContent = 'changed';
    engine.flush();
    expect(document.getElementById('t')!.textContent).toBe('new');
  });
});

describe('applied marker', () => {
  it('marks an element once its picture is swapped, not for other edits', () => {
    document.body.innerHTML = '<img id="a" src="a.png"><p id="b">x</p>';
    engine = startEngine(document, [edit('#a', { image: 'b.png' }), edit('#b', { text: 'y' })], fast);
    expect(document.getElementById('a')!.hasAttribute(APPLIED_ATTR)).toBe(true);
    expect(document.getElementById('b')!.hasAttribute(APPLIED_ATTR)).toBe(false);
  });

  it('marks an element that renders later', async () => {
    engine = startEngine(document, [edit('#late', { image: 'b.png' })], fast);
    document.body.innerHTML = '<img id="late" src="a.png">';
    await sleep(30);
    expect(document.getElementById('late')!.hasAttribute(APPLIED_ATTR)).toBe(true);
  });
});

describe('page undoing an edit', () => {
  it('re-applies before the next paint, even right after a pass', async () => {
    document.body.innerHTML = '<img id="a" src="theirs.png">';
    engine = startEngine(document, [edit('#a', { image: 'ours.png' })], { minGapMs: 60_000 });
    const img = document.getElementById('a')!;
    expect(img.getAttribute('src')).toBe('ours.png');
    img.setAttribute('src', 'theirs.png'); // a framework re-render
    await Promise.resolve(); // observer callbacks run as a microtask, before rendering
    expect(img.getAttribute('src')).toBe('ours.png');
  });

  it('re-applies at once when the page replaces the element', async () => {
    document.body.innerHTML = '<div id="box"><img class="pic" src="theirs.png"></div>';
    engine = startEngine(document, [edit('.pic', { image: 'ours.png' })], { minGapMs: 60_000 });
    document.getElementById('box')!.innerHTML = '<img class="pic" src="theirs.png">';
    await Promise.resolve();
    expect(document.querySelector('.pic')!.getAttribute('src')).toBe('ours.png');
  });

  it('gives a page that keeps fighting only a few immediate fixes, then the normal gaps', async () => {
    document.body.innerHTML = '<p id="a">theirs</p>';
    engine = startEngine(document, [edit('#a', { text: 'ours' })], { minGapMs: 60_000, urgentPerSecond: 3 });
    const p = document.getElementById('a')!;
    for (let i = 0; i < 3; i++) {
      p.textContent = 'theirs';
      await Promise.resolve();
      expect(p.textContent).toBe('ours');
    }
    p.textContent = 'theirs';
    await Promise.resolve();
    expect(p.textContent).toBe('theirs');
  });

  it('ignores changes to elements it never edited', async () => {
    document.body.innerHTML = '<p id="a">x</p><p id="b">y</p>';
    engine = startEngine(document, [edit('#a', { text: 'ours' })], { minGapMs: 60_000 });
    document.getElementById('a')!.textContent = 'theirs';
    document.getElementById('b')!.textContent = 'z';
    await Promise.resolve();
    expect(document.getElementById('a')!.textContent).toBe('ours');
  });
});

describe('apply engine in shadow roots', () => {
  const host = () => {
    const el = document.createElement('my-card');
    document.body.append(el);
    return el;
  };

  it('applies to an element inside a shadow root', () => {
    host().attachShadow({ mode: 'open' }).innerHTML = '<h2 class="t">old</h2>';
    engine = startEngine(document, [edit('my-card >>> .t', { text: 'new' })], fast);
    expect(document.querySelector('my-card')!.shadowRoot!.querySelector('.t')!.textContent).toBe('new');
    expect([...engine.matched]).toHaveLength(1);
  });

  it('finds it when the root is attached later, and again after it re-renders', async () => {
    const el = host();
    engine = startEngine(document, [edit('my-card >>> .t', { text: 'new' })], { ...fast, settleMs: 5_000 });
    expect(engine.matched.size).toBe(0);
    const root = el.attachShadow({ mode: 'open' });
    root.innerHTML = '<h2 class="t">old</h2>';
    await sleep(400);
    expect(root.querySelector('.t')!.textContent).toBe('new');
    root.innerHTML = '<h2 class="t">old again</h2>';
    await sleep(50);
    expect(root.querySelector('.t')!.textContent).toBe('new');
  });
});
