// Executes the original convex/*.ts registered functions with a Supabase-backed ctx.
import { getFunctionName } from "convex/server";
import { createDatabase, tableOfId, type Indexes, type Store, type Value } from "./database.ts";

export type Kind = "query" | "mutation" | "action";
type Registered = {
  isQuery?: boolean;
  isMutation?: boolean;
  isAction?: boolean;
  isPublic?: boolean;
  exportArgs: () => string;
  _handler: (ctx: unknown, args: Record<string, Value>) => unknown;
};
export type Registry = Map<string, Registered>;

export type Identity = {
  subject: string;
  tokenIdentifier: string;
  [claim: string]: unknown;
} | null;
export type Deps<S extends Store = Store> = {
  store: S;
  indexes: Indexes;
  identity: Identity;
  /** Runs fn atomically; the Postgres store retries serialization failures. */
  transaction: <T>(fn: (store: S) => Promise<T>) => Promise<T>;
  /** ctx.storage bound to the store (and transaction) of the running function. */
  storage?: (store: S) => unknown;
  /** Optional read cache for listed queries; see createVersionedQueryCache. */
  queryCache?: (
    path: string,
    args: Record<string, Value>,
    store: S,
    load: () => Promise<unknown>,
  ) => Promise<unknown>;
};

export function buildRegistry(modules: Record<string, Record<string, unknown>>): Registry {
  const registry: Registry = new Map();
  for (const [module, exports] of Object.entries(modules)) {
    for (const [name, value] of Object.entries(exports)) {
      const fn = value as Registered;
      if (fn && typeof fn === "function" && "_handler" in fn) registry.set(`${module}:${name}`, fn);
    }
  }
  return registry;
}

const kindOf = (fn: Registered): Kind =>
  fn.isQuery ? "query" : fn.isMutation ? "mutation" : "action";

// ---------------------------------------------------------------------------
// Argument validation against the exported validator JSON.

type ValidatorJson = { type: string; [key: string]: unknown };
function valid(schema: ValidatorJson, value: unknown): boolean {
  switch (schema.type) {
    case "any":
      return true;
    case "null":
      return value === null;
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number";
    case "boolean":
      return typeof value === "boolean";
    case "id":
      return typeof value === "string" && tableOfId(value) === schema.tableName;
    case "literal":
      return value === schema.value;
    case "array":
      return (
        Array.isArray(value) && value.every((item) => valid(schema.value as ValidatorJson, item))
      );
    case "union":
      return (schema.value as ValidatorJson[]).some((option) => valid(option, value));
    case "record":
      return (
        !!value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        Object.entries(value).every(
          ([k, v]) =>
            valid(schema.keys as ValidatorJson, k) &&
            valid((schema.values as { fieldType: ValidatorJson }).fieldType, v),
        )
      );
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      const fields = schema.value as Record<
        string,
        { fieldType: ValidatorJson; optional: boolean }
      >;
      const record = value as Record<string, unknown>;
      if (Object.keys(record).some((k) => !(k in fields) && record[k] !== undefined)) return false;
      return Object.entries(fields).every(([k, f]) =>
        record[k] === undefined ? f.optional : valid(f.fieldType, record[k]),
      );
    }
    default:
      return false; // int64 and bytes are absent from this data set; reject rather than guess.
  }
}

// ---------------------------------------------------------------------------

export async function invoke<S extends Store>(
  registry: Registry,
  deps: Deps<S>,
  kind: Kind,
  path: string,
  args: Record<string, Value>,
  internal = false,
): Promise<unknown> {
  const fn = registry.get(path.replace(/\.js:/, ":"));
  if (!fn || kindOf(fn) !== kind || (!internal && !fn.isPublic)) {
    throw new Error(`Function ${path} not found`);
  }
  if (!valid(JSON.parse(fn.exportArgs()) as ValidatorJson, args ?? {})) {
    throw new Error(`ArgumentValidationError: invalid argument for ${path}`);
  }

  const auth = { getUserIdentity: async () => deps.identity };
  const call =
    (k: Kind) =>
    (ref: unknown, callArgs: Record<string, Value> = {}) =>
      invoke(registry, deps, k, getFunctionName(ref as never), callArgs, true);

  if (kind === "query") {
    const { query, get, normalizeId, system } = createDatabase(deps.store, deps.indexes);
    const ctx = {
      db: { query, get, normalizeId, system },
      auth,
      storage: deps.storage?.(deps.store),
      runQuery: call("query"),
    };
    const load = () => fn._handler(ctx, args ?? {}) as Promise<unknown>;
    return deps.queryCache ? deps.queryCache(path, args ?? {}, deps.store, load) : load();
  }
  if (kind === "mutation") {
    // Nested internal mutations share the caller's transaction (deps.store is already bound).
    const run = (store: S) => {
      // No read cache inside a transaction: it cannot see the transaction's own writes.
      const inner = {
        ...deps,
        store,
        queryCache: undefined,
        transaction: <T>(f: (s: S) => Promise<T>) => f(store),
      };
      const db = createDatabase(store, deps.indexes);
      // Durable outbox in the same transaction; a separate processor runs due jobs.
      const schedule = (scheduledTime: number, ref: unknown, a: Record<string, Value> = {}) =>
        db.insert("_scheduled_functions", {
          name: getFunctionName(ref as never),
          args: [a],
          scheduledTime,
          state: { kind: "pending" },
        });
      const ctx = {
        db,
        auth,
        storage: deps.storage?.(store),
        scheduler: {
          runAfter: (delayMs: number, ref: unknown, a?: Record<string, Value>) =>
            schedule(Date.now() + delayMs, ref, a),
          runAt: (at: number | Date, ref: unknown, a?: Record<string, Value>) =>
            schedule(Number(at), ref, a),
          cancel: (id: string) => db.patch(id, { state: { kind: "canceled" } }),
        },
        runQuery: (ref: unknown, a: Record<string, Value> = {}) =>
          invoke(registry, inner, "query", getFunctionName(ref as never), a, true),
        runMutation: (ref: unknown, a: Record<string, Value> = {}) =>
          invoke(registry, inner, "mutation", getFunctionName(ref as never), a, true),
      };
      return fn._handler(ctx, args ?? {}) as Promise<unknown>;
    };
    return deps.transaction(run);
  }
  const ctx = {
    auth,
    storage: deps.storage?.(deps.store),
    runQuery: call("query"),
    runMutation: call("mutation"),
    runAction: call("action"),
  };
  return fn._handler(ctx, args ?? {});
}
