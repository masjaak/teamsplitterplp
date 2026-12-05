// Convex `ctx.db` semantics over a document store (Postgres in the Edge runtime,
// memory in tests). Keeps the original convex/*.ts handlers unchanged.
import { TABLE_NUMBERS } from "./tables.ts";

export type Value =
  null | boolean | number | string | Value[] | { [key: string]: Value } | undefined;
export type Doc = { _id: string; _creationTime: number; [field: string]: Value };
export type IndexDef = { indexDescriptor: string; fields: string[] };
export type Indexes = Record<string, IndexDef[]>;

export type FilterPredicate =
  | { op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte"; field: string; value: Value }
  | { op: "and" | "or"; args: FilterPredicate[] }
  | { op: "not"; arg: FilterPredicate };

/** Storage contract. `eq` lists index-prefix equalities; undefined means "field missing". */
export interface Store {
  get(table: string | null, id: string): Promise<Doc | null>;
  scan(
    table: string,
    eq: Array<[string, Value]>,
    filters?: FilterPredicate[],
  ): Promise<Doc[]>;
  /** Optional pushdown for index order + limit; results are re-checked and re-sorted exactly in JS. */
  scanOrdered?(
    table: string,
    eq: Array<[string, Value]>,
    bounds: Array<[string, { op: "gt" | "gte" | "lt" | "lte"; value: Value }]>,
    orderFields: string[],
    direction: "asc" | "desc",
    limit: number,
    options?: {
      filters?: FilterPredicate[];
      after?: Doc;
    },
  ): Promise<Doc[]>;
  count?(
    table: string,
    eq: Array<[string, Value]>,
    bounds: Array<[string, { op: "gt" | "gte" | "lt" | "lte"; value: Value }]>,
    filters?: FilterPredicate[],
  ): Promise<number>;
  insert(table: string, doc: Doc): Promise<void>;
  replace(table: string, doc: Doc): Promise<void>;
  delete(table: string, id: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// IDs: base32(varint(tableNumber) + 16 random bytes + 2-byte footer), as Convex.

const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const TABLE_BY_NUMBER = new Map(Object.entries(TABLE_NUMBERS).map(([name, n]) => [n, name]));

export function tableOfId(id: string): string | null {
  if (!/^[0-9a-hjkmnp-tv-z]{31,37}$/.test(id)) return null;
  let n = 0n;
  for (const c of id) n = n * 32n + BigInt(ALPHABET.indexOf(c));
  const bytes: number[] = [];
  const length = Math.floor((id.length * 5) / 8);
  for (let i = 0; i < length; i++) {
    bytes.unshift(Number(n & 0xffn));
    n >>= 8n;
  }
  let table = 0;
  for (let i = 0, shift = 0; i < bytes.length; i++, shift += 7) {
    table |= (bytes[i] & 0x7f) << shift;
    if (!(bytes[i] & 0x80)) break;
  }
  return TABLE_BY_NUMBER.get(table) ?? null;
}

export function newId(table: string): string {
  const number = TABLE_NUMBERS[table];
  if (number === undefined) throw new Error(`Unknown table ${table}`);
  const bytes: number[] = [];
  for (let v = number; ; v >>= 7) {
    if (v < 0x80) {
      bytes.push(v);
      break;
    }
    bytes.push((v & 0x7f) | 0x80);
  }
  bytes.push(...crypto.getRandomValues(new Uint8Array(18)));
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  const chars = Math.ceil((bytes.length * 8) / 5);
  n <<= BigInt(chars * 5 - bytes.length * 8);
  let out = "";
  for (let i = 0; i < chars; i++) {
    out = ALPHABET[Number(n & 31n)] + out;
    n >>= 5n;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Convex value ordering: undefined < null < number < boolean < string < array < object.

function rank(v: Value): number {
  if (v === undefined) return 0;
  if (v === null) return 1;
  if (typeof v === "number") return 3;
  if (typeof v === "boolean") return 4;
  if (typeof v === "string") return 5;
  return Array.isArray(v) ? 7 : 8;
}

const utf8 = new TextEncoder();
export function compareValues(a: Value, b: Value): number {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (typeof a === "number" && typeof b === "number") return a === b ? 0 : a < b ? -1 : 1;
  if (typeof a === "boolean") return Number(a) - Number(b);
  if (typeof a === "string" && typeof b === "string") {
    const x = utf8.encode(a);
    const y = utf8.encode(b);
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
    return x.length - y.length;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = compareValues(a[i], b[i]);
      if (c) return c;
    }
    return a.length - b.length;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    return compareValues(JSON.stringify(a), JSON.stringify(b));
  }
  return 0;
}

function field(doc: Doc, path: string): Value {
  let cur: Value = doc;
  for (const part of path.split(".")) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

// ---------------------------------------------------------------------------
// Index ranges and filter expressions.

type Bound = { op: "gt" | "gte" | "lt" | "lte"; value: Value };
class IndexRange {
  eqs: Array<[string, Value]> = [];
  bounds: Array<[string, Bound]> = [];
  eq(f: string, value: Value) {
    this.eqs.push([f, value]);
    return this;
  }
  gt(f: string, value: Value) {
    this.bounds.push([f, { op: "gt", value }]);
    return this;
  }
  gte(f: string, value: Value) {
    this.bounds.push([f, { op: "gte", value }]);
    return this;
  }
  lt(f: string, value: Value) {
    this.bounds.push([f, { op: "lt", value }]);
    return this;
  }
  lte(f: string, value: Value) {
    this.bounds.push([f, { op: "lte", value }]);
    return this;
  }
}

type Expr = (doc: Doc) => Value;
type AstNode =
  | { kind: "field"; path: string }
  | { kind: "lit"; value: Value }
  | FilterPredicate;

const exprAst = new WeakMap<Expr, AstNode>();
const tagExpr = (expr: Expr, ast: AstNode): Expr => {
  exprAst.set(expr, ast);
  return expr;
};
const toAst = (x: unknown): AstNode | null =>
  typeof x === "function"
    ? (exprAst.get(x as Expr) ?? null)
    : { kind: "lit", value: x as Value };

const FLIP_OP = { eq: "eq", neq: "neq", lt: "gt", lte: "gte", gt: "lt", gte: "lte" } as const;
const cmpAst = (
  op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte",
  a: unknown,
  b: unknown,
): AstNode | null => {
  const la = toAst(a);
  const lb = toAst(b);
  if (!la || !lb) return null;
  if ("kind" in la && la.kind === "field" && "kind" in lb && lb.kind === "lit")
    return { op, field: la.path, value: lb.value };
  if ("kind" in la && la.kind === "lit" && "kind" in lb && lb.kind === "field")
    return { op: FLIP_OP[op], field: lb.path, value: la.value };
  return null;
};
const isPred = (n: AstNode | null): n is FilterPredicate =>
  !!n && "op" in n;

const lift = (x: unknown): Expr => (typeof x === "function" ? (x as Expr) : () => x as Value);
const filterBuilder = {
  field: (path: string): Expr => tagExpr((doc) => field(doc, path), { kind: "field", path }),
  eq: (a: unknown, b: unknown): Expr => {
    const fn: Expr = (d) => compareValues(lift(a)(d), lift(b)(d)) === 0;
    const ast = cmpAst("eq", a, b);
    return ast ? tagExpr(fn, ast) : fn;
  },
  neq: (a: unknown, b: unknown): Expr => {
    const fn: Expr = (d) => compareValues(lift(a)(d), lift(b)(d)) !== 0;
    const ast = cmpAst("neq", a, b);
    return ast ? tagExpr(fn, ast) : fn;
  },
  lt: (a: unknown, b: unknown): Expr => {
    const fn: Expr = (d) => compareValues(lift(a)(d), lift(b)(d)) < 0;
    const ast = cmpAst("lt", a, b);
    return ast ? tagExpr(fn, ast) : fn;
  },
  lte: (a: unknown, b: unknown): Expr => {
    const fn: Expr = (d) => compareValues(lift(a)(d), lift(b)(d)) <= 0;
    const ast = cmpAst("lte", a, b);
    return ast ? tagExpr(fn, ast) : fn;
  },
  gt: (a: unknown, b: unknown): Expr => {
    const fn: Expr = (d) => compareValues(lift(a)(d), lift(b)(d)) > 0;
    const ast = cmpAst("gt", a, b);
    return ast ? tagExpr(fn, ast) : fn;
  },
  gte: (a: unknown, b: unknown): Expr => {
    const fn: Expr = (d) => compareValues(lift(a)(d), lift(b)(d)) >= 0;
    const ast = cmpAst("gte", a, b);
    return ast ? tagExpr(fn, ast) : fn;
  },
  and: (...xs: unknown[]): Expr => {
    const fn: Expr = (d) => xs.every((x) => lift(x)(d) === true);
    const args = xs.map(toAst);
    return args.every(isPred) ? tagExpr(fn, { op: "and", args }) : fn;
  },
  or: (...xs: unknown[]): Expr => {
    const fn: Expr = (d) => xs.some((x) => lift(x)(d) === true);
    const args = xs.map(toAst);
    return args.every(isPred) ? tagExpr(fn, { op: "or", args }) : fn;
  },
  not: (x: unknown): Expr => {
    const fn: Expr = (d) => lift(x)(d) !== true;
    const arg = toAst(x);
    return isPred(arg) ? tagExpr(fn, { op: "not", arg }) : fn;
  },
  add:
    (a: unknown, b: unknown): Expr =>
    (d) =>
      (lift(a)(d) as number) + (lift(b)(d) as number),
  sub:
    (a: unknown, b: unknown): Expr =>
    (d) =>
      (lift(a)(d) as number) - (lift(b)(d) as number),
  mul:
    (a: unknown, b: unknown): Expr =>
    (d) =>
      (lift(a)(d) as number) * (lift(b)(d) as number),
  div:
    (a: unknown, b: unknown): Expr =>
    (d) =>
      (lift(a)(d) as number) / (lift(b)(d) as number),
  mod:
    (a: unknown, b: unknown): Expr =>
    (d) =>
      (lift(a)(d) as number) % (lift(b)(d) as number),
  neg:
    (a: unknown): Expr =>
    (d) =>
      -(lift(a)(d) as number),
};
type FilterBuilder = typeof filterBuilder;

class Query implements AsyncIterable<Doc> {
  private index: IndexDef | null = null;
  private range = new IndexRange();
  private direction: "asc" | "desc" = "asc";
  private filters: Expr[] = [];
  private search: { field: string; text: string; filters: Array<[string, Value]> } | null = null;

  constructor(
    private store: Store,
    private table: string,
    private indexes: IndexDef[],
  ) {}

  withIndex(name: string, build?: (q: IndexRange) => IndexRange) {
    const index = this.indexes.find((i) => i.indexDescriptor === name);
    if (!index) throw new Error(`Index ${this.table}.${name} not found`);
    this.index = index;
    if (build) this.range = build(new IndexRange());
    return this;
  }
  withSearchIndex(_name: string, build: (q: SearchBuilder) => SearchBuilder) {
    const q = build(new SearchBuilder());
    this.search = { field: q.searchField, text: q.text, filters: q.eqs };
    return this;
  }
  fullTableScan() {
    return this;
  }
  order(direction: "asc" | "desc") {
    this.direction = direction;
    return this;
  }
  filter(build: (q: FilterBuilder) => unknown) {
    this.filters.push(lift(build(filterBuilder)));
    return this;
  }

  private compiledFilters(): FilterPredicate[] | null {
    if (this.filters.length === 0) return [];
    const preds: FilterPredicate[] = [];
    for (const expr of this.filters) {
      const ast = exprAst.get(expr);
      if (!isPred(ast ?? null)) return null;
      preds.push(ast as FilterPredicate);
    }
    return preds;
  }

  private async run(limit?: number, after?: Doc): Promise<Doc[]> {
    if (this.search) return this.runSearch(this.search);
    const fields = [...(this.index?.fields ?? []), "_creationTime"];
    const compiled = this.compiledFilters();
    // shortcut: SQL picks the top-n by jsonb ordering, which matches Convex ordering when an index field
    // holds one JSON type (true for this schema); the subset is still filtered and sorted exactly below.
    const pushdown = limit !== undefined && !!this.store.scanOrdered && compiled !== null;
    let docs = pushdown
      ? await this.store.scanOrdered!(
          this.table,
          this.range.eqs,
          this.range.bounds,
          fields,
          this.direction,
          limit,
          { filters: compiled, after },
        )
      : await this.store.scan(this.table, this.range.eqs, compiled ?? undefined);
    docs = docs.filter((doc) => {
      for (const [f, v] of this.range.eqs) if (compareValues(field(doc, f), v) !== 0) return false;
      for (const [f, b] of this.range.bounds) {
        const c = compareValues(field(doc, f), b.value);
        if (b.op === "gt" ? c <= 0 : b.op === "gte" ? c < 0 : b.op === "lt" ? c >= 0 : c > 0)
          return false;
      }
      return this.filters.every((expr) => expr(doc) === true);
    });
    const cmp = (a: Doc, b: Doc) => {
      for (const f of fields) {
        const c = compareValues(field(a, f), field(b, f));
        if (c) return c;
      }
      return compareValues(a._id, b._id);
    };
    docs.sort(cmp);
    if (this.direction === "desc") docs.reverse();
    if (after) {
      docs = docs.filter((d) => (this.direction === "desc" ? cmp(d, after) < 0 : cmp(d, after) > 0));
    }
    return docs;
  }

  private async runSearch(search: {
    field: string;
    text: string;
    filters: Array<[string, Value]>;
  }) {
    const terms = search.text.toLowerCase().split(/\s+/).filter(Boolean);
    const docs = await this.store.scan(this.table, search.filters);
    // shortcut: substring term match ranked by hit count, not BM25; fine for the single member search index.
    return docs
      .map((doc) => {
        const text = String(field(doc, search.field) ?? "").toLowerCase();
        return { doc, hits: terms.filter((t) => text.includes(t)).length };
      })
      .filter((x) => x.hits > 0 && this.filters.every((expr) => expr(x.doc) === true))
      .sort((a, b) => b.hits - a.hits)
      .map((x) => x.doc);
  }

  collect() {
    return this.run();
  }
  async take(n: number) {
    return (await this.run(n)).slice(0, n);
  }
  async first() {
    return (await this.run(1))[0] ?? null;
  }
  async unique() {
    const docs = await this.run(2);
    if (docs.length > 1)
      throw new Error(`unique() query on ${this.table} returned more than one document`);
    return docs[0] ?? null;
  }
  async count(): Promise<number> {
    const compiled = this.compiledFilters();
    if (this.store.count && !this.search && compiled !== null) {
      return this.store.count(this.table, this.range.eqs, this.range.bounds, compiled);
    }
    return (await this.run()).length;
  }
  async paginate(options: { numItems: number; cursor: string | null }) {
    if (options.numItems <= 0) return { page: [], isDone: true, continueCursor: "" };
    const compiled = this.compiledFilters();
    if (this.store.scanOrdered && !this.search && compiled !== null) {
      const cursorDoc = options.cursor ? await this.store.get(this.table, options.cursor) : null;
      if (!options.cursor || cursorDoc) {
        const docs = await this.run(options.numItems + 1, cursorDoc ?? undefined);
        const page = docs.slice(0, options.numItems);
        const isDone = docs.length <= options.numItems;
        return { page, isDone, continueCursor: isDone ? "" : (page.at(-1)?._id ?? "") };
      }
    }
    const docs = await this.run();
    const start = options.cursor ? docs.findIndex((d) => d._id === options.cursor) + 1 : 0;
    const page = docs.slice(start, start + options.numItems);
    const isDone = start + options.numItems >= docs.length;
    return { page, isDone, continueCursor: isDone ? "" : (page.at(-1)?._id ?? "") };
  }
  async *[Symbol.asyncIterator]() {
    for (const doc of await this.run()) yield doc;
  }
}

class SearchBuilder {
  searchField = "";
  text = "";
  eqs: Array<[string, Value]> = [];
  search(f: string, text: string) {
    this.searchField = f;
    this.text = text;
    return this;
  }
  eq(f: string, value: Value) {
    this.eqs.push([f, value]);
    return this;
  }
}

// ---------------------------------------------------------------------------

function withoutUndefined(value: Record<string, Value>) {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
}

export function createDatabase(store: Store, indexes: Indexes, now: () => number = Date.now) {
  const requireTable = (id: string) => {
    const table = tableOfId(id) ?? (store instanceof MemoryStore ? store.tableOf(id) : null);
    if (!table) throw new Error(`Invalid document id ${id}`);
    return table;
  };
  const db = {
    query: (table: string) => new Query(store, table, indexes[table] ?? []),
    get: (id: string) => store.get(tableOfId(id), id),
    normalizeId: (table: string, id: string) => {
      const owner = tableOfId(id) ?? (store instanceof MemoryStore ? store.tableOf(id) : null);
      return owner === table ? id : null;
    },
    async insert(table: string, value: Record<string, Value>) {
      if ("_id" in value || "_creationTime" in value)
        throw new Error("System fields cannot be inserted");
      const doc = { ...withoutUndefined(value), _id: newId(table), _creationTime: now() } as Doc;
      await store.insert(table, doc);
      return doc._id;
    },
    async patch(id: string, value: Record<string, Value>) {
      const table = requireTable(id);
      const current = await store.get(table, id);
      if (!current) throw new Error(`Document ${id} does not exist`);
      for (const key of ["_id", "_creationTime"])
        if (key in value && value[key] !== current[key])
          throw new Error(`${key} cannot be patched`);
      await store.replace(table, withoutUndefined({ ...current, ...value }) as Doc);
    },
    async replace(id: string, value: Record<string, Value>) {
      const table = requireTable(id);
      const current = await store.get(table, id);
      if (!current) throw new Error(`Document ${id} does not exist`);
      await store.replace(table, {
        ...withoutUndefined(value),
        _id: id,
        _creationTime: current._creationTime,
      } as Doc);
    },
    async delete(id: string) {
      const table = requireTable(id);
      if (!(await store.get(table, id))) throw new Error(`Document ${id} does not exist`);
      await store.delete(table, id);
    },
  };
  return {
    ...db,
    system: {
      get: (tableOrId: string, id?: string) =>
        id === undefined ? db.get(tableOrId) : store.get(tableOrId, id),
      query: (t: string) => db.query(t),
    },
  };
}

export class MemoryStore implements Store {
  private tables = new Map<string, Map<string, Doc>>();
  load(table: string, doc: Doc) {
    if (!this.tables.has(table)) this.tables.set(table, new Map());
    this.tables.get(table)!.set(doc._id, structuredClone(doc));
  }
  tableOf(id: string) {
    for (const [name, docs] of this.tables) if (docs.has(id)) return name;
    return null;
  }
  async get(table: string | null, id: string) {
    const owner = table ?? this.tableOf(id);
    const doc = owner ? this.tables.get(owner)?.get(id) : undefined;
    return doc ? structuredClone(doc) : null;
  }
  async scan(table: string) {
    return [...(this.tables.get(table)?.values() ?? [])].map((d) => structuredClone(d));
  }
  async insert(table: string, doc: Doc) {
    this.load(table, doc);
  }
  async replace(table: string, doc: Doc) {
    this.load(table, doc);
  }
  async delete(table: string, id: string) {
    this.tables.get(table)?.delete(id);
  }
}
