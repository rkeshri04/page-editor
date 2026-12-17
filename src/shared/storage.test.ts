import { describe, expect, it } from 'vitest';
import { createEdit, createStore, type StorageArea } from './storage';

/** In-memory area. `data` is what would survive a browser restart. */
function memoryArea(data: Record<string, unknown> = {}): StorageArea & { data: Record<string, unknown> } {
  return {
    data,
    get: async (key) => (key in data ? { [key]: structuredClone(data[key]) } : {}),
    set: async (items) => void Object.assign(data, structuredClone(items)),
  };
}

const edit = (url: string, scope?: 'site' | 'path' | 'url') =>
  createEdit({ url, selector: 'h1', changes: { text: 'hi' }, scope });

describe('createEdit', () => {
  it('defaults to site scope, enabled, with origin/path/search from the url', () => {
    const e = edit('https://site.com/page?a=1#h');
    expect(e).toMatchObject({ origin: 'https://site.com', scope: 'site', path: '/page', search: '?a=1', enabled: true, fallbacks: [] });
    expect(e.id).toBeTruthy();
  });
});

describe('store', () => {
  it('adds and lists by origin', async () => {
    const store = createStore(memoryArea());
    const a = edit('https://a.com/');
    const b = edit('https://b.com/');
    await store.add(a);
    await store.add(b);
    expect(await store.listByOrigin('https://a.com')).toEqual([a]);
    expect(await store.listByOrigin('https://none.com')).toEqual([]);
  });

  it('drops switched-off edits of the same element when a new one is saved', async () => {
    const store = createStore(memoryArea());
    const off = { ...edit('https://a.com/'), enabled: false };
    const other = { ...createEdit({ url: 'https://a.com/', selector: 'p', changes: {} }), enabled: false };
    const on = edit('https://a.com/');
    const fresh = edit('https://a.com/');
    await Promise.all([off, other, on].map((e) => store.add(e)));
    await store.add(fresh);
    expect((await store.listByOrigin('https://a.com')).map((e) => e.id).sort()).toEqual([other.id, on.id, fresh.id].sort());
  });

  it('a new hide replaces earlier hides, and showing again leaves no record', async () => {
    const store = createStore(memoryArea());
    const hide = () => createEdit({ url: 'https://a.com/', selector: 'h1', changes: { removed: true } });
    const colour = createEdit({ url: 'https://a.com/', selector: 'h1', changes: { style: { color: 'red' } } });
    const first = hide();
    await store.add(colour);
    await store.add(first);
    await store.update(first.origin, first.id, { enabled: false });
    const second = hide();
    await store.add(second);
    expect((await store.listByOrigin('https://a.com')).map((e) => e.id)).toEqual([colour.id, second.id]);

    await store.add(createEdit({ url: 'https://a.com/', selector: 'h1', changes: { removed: false } }));
    expect((await store.listByOrigin('https://a.com')).map((e) => e.id)).toEqual([colour.id]);
    await store.remove(colour.origin, colour.id);
    await store.add(createEdit({ url: 'https://a.com/', selector: 'h1', changes: { removed: false } }));
    expect(await store.listAll()).toEqual([]);
  });

  it('lists edits for a url by scope, optionally enabled only', async () => {
    const store = createStore(memoryArea());
    const site = edit('https://s.com/page?a=1', 'site');
    const path = edit('https://s.com/page?a=1', 'path');
    const url = edit('https://s.com/page?a=1', 'url');
    await Promise.all([site, path, url].map((e) => store.add(e)));
    const ids = async (u: string, enabledOnly?: boolean) => (await store.listForUrl(u, enabledOnly)).map((e) => e.id).sort();

    expect(await ids('https://s.com/page?a=1')).toEqual([site.id, path.id, url.id].sort());
    expect(await ids('https://s.com/page?a=2')).toEqual([site.id, path.id].sort());
    expect(await ids('https://s.com/other')).toEqual([site.id]);

    await store.update(site.origin, site.id, { enabled: false });
    expect(await ids('https://s.com/other', true)).toEqual([]);
    expect(await ids('https://s.com/other')).toEqual([site.id]);
  });

  it('updates, and returns null for unknown ids', async () => {
    const store = createStore(memoryArea());
    const e = edit('https://a.com/');
    await store.add(e);
    expect(await store.update(e.origin, e.id, { scope: 'path' })).toMatchObject({ id: e.id, scope: 'path' });
    expect((await store.listByOrigin(e.origin))[0]?.scope).toBe('path');
    expect(await store.update(e.origin, 'nope', { enabled: false })).toBeNull();
  });

  it('removes one edit, and drops an empty origin', async () => {
    const area = memoryArea();
    const store = createStore(area);
    const a = edit('https://a.com/');
    const b = edit('https://a.com/x');
    await store.add(a);
    await store.add(b);
    await store.remove(a.origin, a.id);
    expect(await store.listByOrigin(a.origin)).toEqual([b]);
    await store.remove(b.origin, b.id);
    expect(area.data.edits).toEqual({});
  });

  it('clears one origin or everything', async () => {
    const store = createStore(memoryArea());
    await store.add(edit('https://a.com/'));
    await store.add(edit('https://b.com/'));
    await store.clearOrigin('https://a.com');
    expect(await store.listByOrigin('https://a.com')).toEqual([]);
    expect(await store.listByOrigin('https://b.com')).toHaveLength(1);
    await store.clearAll();
    expect(await store.listByOrigin('https://b.com')).toEqual([]);
  });

  it('does not lose concurrent writes', async () => {
    const store = createStore(memoryArea());
    await Promise.all(Array.from({ length: 20 }, () => store.add(edit('https://a.com/'))));
    expect(await store.listByOrigin('https://a.com')).toHaveLength(20);
  });

  it('data survives a "restart" (new store over the same storage)', async () => {
    const area = memoryArea();
    const e = edit('https://a.com/');
    await createStore(area).add(e);
    expect(await createStore(area).listByOrigin(e.origin)).toEqual([e]);
  });
});
