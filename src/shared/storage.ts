import { isHideOnly } from './changes';
import { matchesScope } from './scope';
import type { Changes, Edit, Scope } from './types';

/** The part of `storage.local` we use. Injected so tests can use an in-memory area. */
export interface StorageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const KEY = 'edits';

type Db = Record<string, Edit[]>;
export type EditPatch = Partial<Omit<Edit, 'id' | 'origin'>>;

export interface NewEditInput {
  url: string;
  selector: string;
  fallbacks?: string[];
  tag?: string;
  changes: Changes;
  scope?: Scope;
}

/** `randomUUID` only exists in secure contexts, and content scripts on http pages are not one. */
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Build a new edit from a page URL. Default scope is the whole site. */
export function createEdit(input: NewEditInput): Edit {
  const url = new URL(input.url);
  return {
    id: newId(),
    origin: url.origin,
    scope: input.scope ?? 'site',
    path: url.pathname,
    search: url.search,
    selector: input.selector,
    ...(input.tag && { tag: input.tag }),
    fallbacks: input.fallbacks ?? [],
    changes: input.changes,
    enabled: true,
    createdAt: Date.now(),
  };
}

/** Edit storage, grouped by origin. Writes are queued so concurrent updates never lose data. */
export function createStore(area: StorageArea) {
  let queue: Promise<unknown> = Promise.resolve();

  const read = async (): Promise<Db> => ((await area.get(KEY))[KEY] as Db | undefined) ?? {};

  /** Run a read-modify-write one at a time. */
  const mutate = <T>(fn: (db: Db) => T): Promise<T> => {
    const run = queue.then(async () => {
      const db = await read();
      const result = fn(db);
      await area.set({ [KEY]: db });
      return result;
    });
    queue = run.catch(() => undefined);
    return run;
  };

  return {
    /**
     * Save an edit. It replaces what it supersedes for the same element, so the element keeps one clear state:
     *  - the hide state is one yes/no, so a new hide-or-show replaces every earlier one (showing needs no record at all);
     *  - other changes replace only the ones switched off. That edit was made on the page as it looks without them,
     *    so keeping them would bring them back mixed in when the element is switched on.
     */
    add: (edit: Edit) =>
      mutate((db) => {
        const hideKind = isHideOnly(edit.changes);
        const kept = (db[edit.origin] ?? []).filter(
          (e) => e.selector !== edit.selector || isHideOnly(e.changes) !== hideKind || (!hideKind && e.enabled),
        );
        const next = hideKind && edit.changes.removed === false ? kept : [...kept, edit];
        if (next.length) db[edit.origin] = next;
        else delete db[edit.origin];
      }),

    async listByOrigin(origin: string): Promise<Edit[]> {
      return (await read())[origin] ?? [];
    },

    async listAll(): Promise<Edit[]> {
      return Object.values(await read()).flat();
    },

    /** Add edits, skipping any whose id is already saved. */
    importEdits: (edits: Edit[]) =>
      mutate((db) => {
        const known = new Set(Object.values(db).flatMap((list) => list.map((e) => e.id)));
        let added = 0;
        for (const edit of edits) {
          if (known.has(edit.id)) continue;
          known.add(edit.id);
          (db[edit.origin] ??= []).push(edit);
          added++;
        }
        return { added, skipped: edits.length - added };
      }),

    /** Edits that apply on `url`. Pass `enabledOnly` to skip disabled ones. */
    async listForUrl(url: string, enabledOnly = false): Promise<Edit[]> {
      let origin: string;
      try {
        origin = new URL(url).origin;
      } catch {
        return [];
      }
      return ((await read())[origin] ?? []).filter((e) => (!enabledOnly || e.enabled) && matchesScope(e, url));
    },

    update: (origin: string, id: string, patch: EditPatch) =>
      mutate((db): Edit | null => {
        const index = db[origin]?.findIndex((e) => e.id === id) ?? -1;
        if (index < 0) return null;
        const updated = { ...db[origin]![index]!, ...patch };
        db[origin]![index] = updated;
        return updated;
      }),

    remove: (origin: string, id: string) =>
      mutate((db) => {
        const list = db[origin]?.filter((e) => e.id !== id);
        if (!list) return;
        if (list.length) db[origin] = list;
        else delete db[origin];
      }),

    clearOrigin: (origin: string) =>
      mutate((db) => {
        delete db[origin];
      }),

    clearAll: () =>
      mutate((db) => {
        for (const origin of Object.keys(db)) delete db[origin];
      }),
  };
}

export type EditStore = ReturnType<typeof createStore>;
