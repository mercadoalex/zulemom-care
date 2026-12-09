/**
 * Cliente de Data EN MEMORIA que imita lo que usan las Lambdas (get, list, create, update, delete,
 * consultas por índice y filtros). NO emula AppSync ni sus reglas de autorización: sirve para probar
 * la lógica de las funciones sin AWS. Ver docs/LOCALSTACK.md.
 */
import { randomUUID } from 'node:crypto';

type Row = Record<string, unknown>;
type Cond = Record<string, unknown>;

const cmp = (a: unknown, b: unknown) => ((a as string) < (b as string) ? -1 : (a as string) > (b as string) ? 1 : 0);

function matches(row: Row, cond: Cond | undefined): boolean {
  if (!cond) return true;
  return Object.entries(cond).every(([field, op]) => {
    if (field === 'and' || field === 'or' || field === 'not') return true; // no usados por las Lambdas
    const v = row[field];
    const o = op as Record<string, unknown>;
    return Object.entries(o).every(([k, x]) => {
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
        default: throw new Error(`Operador de filtro no soportado por el fake: ${k}`);
      }
    });
  });
}

export function createFakeClient() {
  const tables = new Map<string, Map<string, Row>>();
  const table = (m: string) => {
    if (!tables.has(m)) tables.set(m, new Map());
    return tables.get(m)!;
  };
  const ok = <T>(data: T) => ({ data, errors: undefined as undefined, nextToken: null as string | null });

  const model = (name: string) =>
    new Proxy({}, {
      get: (_t, method: string) => async (arg?: Row, opts?: { filter?: Cond }) => {
        const t = table(name);
        if (method === 'get') return ok(t.get(arg!.id as string) ?? null);
        if (method === 'create') {
          const now = new Date().toISOString();
          const row = { id: randomUUID(), createdAt: now, updatedAt: now, ...arg };
          t.set(row.id as string, row);
          return ok(row);
        }
        if (method === 'update') {
          const row = t.get(arg!.id as string);
          if (!row) return { data: null, errors: [{ message: 'No existe' }] };
          Object.assign(row, arg, { updatedAt: new Date().toISOString() });
          return ok(row);
        }
        if (method === 'delete') {
          const row = t.get(arg!.id as string) ?? null;
          t.delete(arg!.id as string);
          return ok(row);
        }
        if (method === 'list') return ok([...t.values()].filter((r) => matches(r, (arg as { filter?: Cond } | undefined)?.filter)));
        // Consulta por índice: listXByY, listXByYAndZ o un queryField propio (p. ej. doseEventsByStatus).
        // arg = { clave: valor, claveDeOrden?: { between|lt|ge... } }
        const key = Object.entries(arg ?? {});
        const rows = [...t.values()].filter((r) =>
          key.every(([k, v]) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? matches(r, { [k]: v as Cond }) : r[k] === v)),
        );
        const sortKey = key.find(([, v]) => typeof v === 'object' && v !== null && !Array.isArray(v))?.[0];
        if (sortKey) rows.sort((a, b) => cmp(a[sortKey], b[sortKey]));
        return ok(rows.filter((r) => matches(r, opts?.filter)));
      },
    });

  const models = new Proxy({}, { get: (_t, name: string) => model(name) });
  return {
    client: { models } as never,
    /** Acceso directo a los registros, para sembrar datos y comprobar resultados. */
    rows: (name: string) => [...table(name).values()],
    seed: (name: string, row: Row) => {
      const full = { id: randomUUID(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...row };
      table(name).set(full.id as string, full);
      return full;
    },
  };
}
