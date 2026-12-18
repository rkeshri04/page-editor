import { describe, expect, it } from 'vitest';
import { createEdit, createStore, type StorageArea } from './storage';
import { parseImport, serializeEdits } from './transfer';

const make = (url: string, over: Partial<Parameters<typeof createEdit>[0]> = {}) =>
  createEdit({ url, selector: 'h1', changes: { text: 'hi', attrs: { class: null }, style: { color: 'red' }, blockClick: true, image: 'a.png' }, tag: 'h1', fallbacks: ['//h1'], ...over });

function memoryArea(): StorageArea {
  const data: Record<string, unknown> = {};
  return {
    get: async (key) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (items) => void Object.assign(data, structuredClone(items)),
  };
}

describe('export / import', () => {
  it('round-trips every field', () => {
    const edits = [make('https://a.com/x?y=1', { scope: 'url' }), { ...make('http://b.com/'), enabled: false }];
    expect(parseImport(serializeEdits(edits))).toEqual(edits);
  });

  it('export, clear, import restores everything', async () => {
    const store = createStore(memoryArea());
    for (const e of [make('https://a.com/'), make('https://a.com/p'), make('https://b.com/')]) await store.add(e);
    const before = await store.listAll();
    const file = serializeEdits(before);

    await store.clearAll();
    expect(await store.listAll()).toEqual([]);
    expect(await store.importEdits(parseImport(file))).toEqual({ added: 3, skipped: 0 });
    expect((await store.listAll()).map((e) => e.id).sort()).toEqual(before.map((e) => e.id).sort());
    expect(await store.listByOrigin('https://a.com')).toHaveLength(2);
  });

  it('skips edits that already exist, so importing twice is safe', async () => {
    const store = createStore(memoryArea());
    const edits = [make('https://a.com/')];
    await store.importEdits(edits);
    expect(await store.importEdits(edits)).toEqual({ added: 0, skipped: 1 });
    expect(await store.listAll()).toHaveLength(1);
  });

  it('rejects bad files with a readable message', () => {
    expect(() => parseImport('nope')).toThrow('not valid JSON');
    expect(() => parseImport('{"app":"other"}')).toThrow('not an Inspect Saver export');
    expect(() => parseImport('{"app":"inspect-saver","version":9,"edits":[]}')).toThrow('Unsupported');
    expect(() => parseImport('{"app":"inspect-saver","version":1}')).toThrow('no edits list');
    const bad = JSON.parse(serializeEdits([make('https://a.com/')]));
    bad.edits[0].scope = 'galaxy';
    expect(() => parseImport(JSON.stringify(bad))).toThrow('Edit 1: bad scope');
    bad.edits[0].scope = 'site';
    bad.edits[0].origin = 'javascript:alert(1)';
    expect(() => parseImport(JSON.stringify(bad))).toThrow('Edit 1');
    bad.edits[0].origin = 'https://a.com';
    bad.edits[0].changes.attrs = { a: 5 };
    expect(() => parseImport(JSON.stringify(bad))).toThrow('changes.attrs has a bad value');
  });

  it('keeps an image reset (null)', () => {
    const e = make('https://a.com/', { changes: { image: null } });
    expect(parseImport(serializeEdits([e]))[0]!.changes).toEqual({ image: null });
  });

  it('round-trips a picture on ::before / ::after, and drops unknown parts', () => {
    const e = make('https://a.com/', { changes: { pseudo: { before: 'a.png', after: 'b.png' } } });
    expect(parseImport(serializeEdits([e]))[0]!.changes).toEqual({ pseudo: { before: 'a.png', after: 'b.png' } });
    const file = JSON.parse(serializeEdits([e]));
    file.edits[0].changes.pseudo.marker = 'x.png';
    expect(parseImport(JSON.stringify(file))[0]!.changes.pseudo).toEqual({ before: 'a.png', after: 'b.png' });
    file.edits[0].changes.pseudo.before = 5;
    expect(() => parseImport(JSON.stringify(file))).toThrow('changes.pseudo.before must be text');
  });

  it('still reads edits saved before pictures on pseudo-elements existed', () => {
    const e = make('https://a.com/', { changes: { image: 'a.png' } });
    expect(parseImport(serializeEdits([e]))[0]!.changes).toEqual({ image: 'a.png' });
  });

  it('drops unknown fields', () => {
    const file = JSON.parse(serializeEdits([make('https://a.com/')]));
    file.edits[0].evil = 'x';
    expect(parseImport(JSON.stringify(file))[0]).not.toHaveProperty('evil');
  });
});
