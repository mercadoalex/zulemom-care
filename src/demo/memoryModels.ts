/**
 * In-memory implementation of the Amplify Data `client.models` API used by this app:
 * get, list, create, update, delete and secondary-index queries (listXByY, listXByYAndZ and custom
 * query fields such as doseEventsByStatus), with the filter operators the code uses.
 *
 * Shared by the logic tests (scripts/fake-data-client.ts) and demo mode (src/demo). No browser or Node
 * APIs besides `crypto.randomUUID`. It does NOT emulate AppSync authorization rules.
 */
export type Row = { id: string; createdAt: string; updatedAt: string; [field: string]: unknown };
export type Tables = { [model: string]: Row[] };
type Cond = { [field: string]: unknown };
type Result<T> = { data: T; errors?: { message: string }[]; nextToken?: string | null };

const cmp = (a: unknown, b: unknown) => ((a as string) < (b as string) ? -1 : (a as string) > (b as string) ? 1 : 0);
const clone = <T>(x: T): T => (x == null ? x : (JSON.parse(JSON.stringify(x)) as T));

function matches(row: Row, cond: Cond | undefined): boolean {
  if (!cond) return true;
  return Object.entries(cond).every(([field, op]) => {
    if (field === 'and') return (op as Cond[]).every((c) => matches(row, c));
    if (field === 'or') return (op as Cond[]).some((c) => matches(row, c));
    if (field === 'not') return !matches(row, op as Cond);
    const v = row[field];
    return Object.entries(op as Cond).every(([k, x]) => {
      switch (k) {
        case 'eq': return v === x;
        case 'ne': return v !== x;
        case 'lt': return v != null && cmp(v, x) < 0;
        case 'le': return v != null && cmp(v, x) <= 0;
        case 'gt': return v != null && cmp(v, x) > 0;
        case 'ge': return v != null && cmp(v, x) >= 0;
        case 'between': return v != null && cmp(v, (x as unknown[])[0]) >= 0 && cmp(v, (x as unknown[])[1]) <= 0;
        case 'beginsWith': return typeof v === 'string' && v.startsWith(x as string);
        case 'contains': return Array.isArray(v) ? v.includes(x) : typeof v === 'string' && v.includes(x as string);
        case 'attributeExists': return (v !== undefined) === x;
        default: throw new Error(`Filter operator not supported by the in-memory client: ${k}`);
      }
    });
  });
}

export function createMemoryModels(options: { initial?: Tables; onChange?: (tables: Tables) => void } = {}) {
  const tables = new Map<string, Map<string, Row>>();
  for (const [name, rows] of Object.entries(options.initial ?? {})) tables.set(name, new Map(rows.map((r) => [r.id, r])));
  const table = (m: string) => {
    if (!tables.has(m)) tables.set(m, new Map());
    return tables.get(m)!;
  };
  const snapshot = (): Tables => Object.fromEntries([...tables].map(([name, t]) => [name, [...t.values()]]));
  const changed = () => options.onChange?.(snapshot());
  const ok = <T>(data: T): Result<T> => ({ data: clone(data), errors: undefined, nextToken: null });

  const model = (name: string) =>
    new Proxy(
      {},
      {
        get: (_t, method: string) => async (arg?: Cond, opts?: { filter?: Cond }) => {
          const t = table(name);
          switch (method) {
            case 'get':
              return ok(t.get(arg!.id as string) ?? null);
            case 'create': {
              const now = new Date().toISOString();
              const row = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...clone(arg) } as Row;
              t.set(row.id, row);
              changed();
              return ok(row);
            }
            case 'update': {
              const row = t.get(arg!.id as string);
              if (!row) return { data: null, errors: [{ message: 'Not found' }] };
              Object.assign(row, clone(arg), { updatedAt: new Date().toISOString() });
              changed();
              return ok(row);
            }
            case 'delete': {
              const row = t.get(arg!.id as string) ?? null;
              t.delete(arg!.id as string);
              changed();
              return ok(row);
            }
            case 'list':
              return ok([...t.values()].filter((r) => matches(r, (arg as { filter?: Cond } | undefined)?.filter)));
            default: {
              // Index query: { partitionKey: value, sortKey?: { between|lt|ge|... } } plus options.filter.
              const key = Object.entries(arg ?? {});
              const isCond = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
              const rows = [...t.values()].filter((r) => key.every(([k, v]) => (isCond(v) ? matches(r, { [k]: v }) : r[k] === v)));
              const sortKey = key.find(([, v]) => isCond(v))?.[0];
              if (sortKey) rows.sort((a, b) => cmp(a[sortKey], b[sortKey]));
              return ok(rows.filter((r) => matches(r, opts?.filter)));
            }
          }
        },
      },
    );

  return {
    /** Same shape as `client.models` (cast it to the typed client where it is used). */
    models: new Proxy({}, { get: (_t, name: string) => model(name) }),
    /** Live rows of a model, for tests and seeding. */
    rows: (name: string) => [...table(name).values()],
    seed: (name: string, row: Omit<Row, 'id' | 'createdAt' | 'updatedAt'> & Partial<Row>): Row => {
      const now = new Date().toISOString();
      const full = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...row } as Row;
      table(name).set(full.id, full);
      changed();
      return full;
    },
    snapshot,
  };
}
