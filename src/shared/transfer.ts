import type { Changes, Edit, PseudoPart, Scope } from './types';

/** Stored in export files; kept from the original name so older backups still import. */
const APP = 'inspect-saver';
const VERSION = 1;
const SCOPES: Scope[] = ['site', 'path', 'url'];
const PSEUDO_PARTS: PseudoPart[] = ['before', 'after'];

/** The export file body: every edit, pretty-printed so it diffs well. */
export function serializeEdits(edits: Edit[]): string {
  return JSON.stringify({ app: APP, version: VERSION, exportedAt: new Date().toISOString(), edits }, null, 2);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function str(value: unknown, what: string, fallback?: string): string {
  if (typeof value === 'string') return value;
  if (value === undefined && fallback !== undefined) return fallback;
  throw new Error(`${what} must be text`);
}

function stringMap(value: unknown, what: string): Record<string, string | null> {
  if (!isObj(value)) throw new Error(`${what} must be an object`);
  for (const v of Object.values(value)) if (typeof v !== 'string' && v !== null) throw new Error(`${what} has a bad value`);
  return { ...(value as Record<string, string | null>) };
}

/** Only `before` and `after` are kept; anything else in the object is dropped. */
function parsePseudo(value: unknown): NonNullable<Changes['pseudo']> {
  if (!isObj(value)) throw new Error('changes.pseudo must be an object');
  const out: NonNullable<Changes['pseudo']> = {};
  for (const part of PSEUDO_PARTS) if (value[part] !== undefined) out[part] = str(value[part], `changes.pseudo.${part}`);
  return out;
}

function parseChanges(value: unknown): Changes {
  if (!isObj(value)) throw new Error('changes must be an object');
  const out: Changes = {};
  if (value.text !== undefined) out.text = str(value.text, 'changes.text');
  if (value.attrs !== undefined) out.attrs = stringMap(value.attrs, 'changes.attrs');
  if (value.style !== undefined) out.style = stringMap(value.style, 'changes.style');
  if (value.image !== undefined && value.image !== null) out.image = str(value.image, 'changes.image');
  else if (value.image === null) out.image = null;
  if (value.pseudo !== undefined) out.pseudo = parsePseudo(value.pseudo);
  for (const key of ['removed', 'blockClick'] as const) {
    if (value[key] === undefined) continue;
    if (typeof value[key] !== 'boolean') throw new Error(`changes.${key} must be true or false`);
    out[key] = value[key];
  }
  return out;
}

function parseEdit(value: unknown): Edit {
  if (!isObj(value)) throw new Error('not an object');
  const origin = str(value.origin, 'origin');
  const url = new URL(origin);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('origin must be http or https');
  if (!SCOPES.includes(value.scope as Scope)) throw new Error('bad scope');
  const fallbacks = value.fallbacks ?? [];
  if (!Array.isArray(fallbacks) || fallbacks.some((f) => typeof f !== 'string')) throw new Error('fallbacks must be a list of text');
  if (typeof value.enabled !== 'boolean') throw new Error('enabled must be true or false');
  if (typeof value.createdAt !== 'number') throw new Error('createdAt must be a number');
  const id = str(value.id, 'id');
  if (!id) throw new Error('id is empty');
  const selector = str(value.selector, 'selector');
  if (!selector) throw new Error('selector is empty');
  return {
    id,
    origin: url.origin,
    scope: value.scope as Scope,
    path: str(value.path, 'path'),
    search: str(value.search, 'search', ''),
    selector,
    ...(typeof value.tag === 'string' && { tag: value.tag }),
    fallbacks: fallbacks as string[],
    changes: parseChanges(value.changes),
    enabled: value.enabled,
    createdAt: value.createdAt,
  };
}

/** Read an export file. Throws an Error with a readable message when the file is not valid; nothing is partially accepted. */
export function parseImport(text: string): Edit[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!isObj(data) || data.app !== APP) throw new Error('This is not a Page Editor export.');
  if (data.version !== VERSION) throw new Error(`Unsupported export version: ${String(data.version)}.`);
  if (!Array.isArray(data.edits)) throw new Error('The export has no edits list.');
  return data.edits.map((raw, i) => {
    try {
      return parseEdit(raw);
    } catch (err) {
      throw new Error(`Edit ${i + 1}: ${err instanceof Error ? err.message : String(err)}.`);
    }
  });
}
