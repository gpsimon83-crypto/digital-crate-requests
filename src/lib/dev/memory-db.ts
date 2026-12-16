/**
 * Development-only, in-memory stand-in for Supabase, so whole flows (portal,
 * office, payments by test invoice) can be previewed locally with test data
 * and no real database. Never active in production: see devMemoryDb().
 *
 * Supports the PostgREST builder calls this app uses: select (with embedded
 * relations by *_id), insert, update, upsert, delete, eq/neq/gt/gte/lt/lte,
 * in, is, not, or, ilike/like, contains, order, limit, range, single,
 * maybeSingle, count/head, plus rpc() handlers and auth.admin.listUsers.
 */

// No static Node imports: this file is reachable from bundles that also build for the browser.
const randomUUID = () => globalThis.crypto.randomUUID();

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
export interface DevUser {
  id: string;
  email: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}
interface Store {
  tables: Tables;
  users: DevUser[];
}

export function devMemoryDb(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.DEV_MEMORY_DB === "1";
}

const g = globalThis as unknown as { __devMemoryDb?: Store };

/** The store, seeded once per server process from DEV_MEMORY_SEED (a JSON file: { users, tables }). */
export function devStore(): Store {
  if (g.__devMemoryDb) return g.__devMemoryDb;
  const path = process.env.DEV_MEMORY_SEED;
  const fs = path ? (process as unknown as { getBuiltinModule?: (m: string) => typeof import("fs") | undefined }).getBuiltinModule?.("fs") : undefined;
  const seed = path && fs?.existsSync(path) ? (JSON.parse(fs.readFileSync(path, "utf8")) as Partial<Store>) : {};
  g.__devMemoryDb = { tables: structuredClone(seed.tables ?? {}), users: structuredClone(seed.users ?? []) };
  return g.__devMemoryDb;
}

export function resetDevStore() {
  delete g.__devMemoryDb;
}

const singular = (t: string) => (t.endsWith("ies") ? `${t.slice(0, -3)}y` : t.endsWith("s") ? t.slice(0, -1) : t);

/* ---------------- select parsing (columns + embedded relations) ---------------- */

interface Sel {
  cols: string[] | "*";
  embeds: { alias: string; table: string; inner: boolean; sel: Sel }[];
}

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseSel(s: string): Sel {
  const parts = splitTop(s.replace(/\s+/g, " ").trim() || "*");
  const cols: string[] = [];
  let star = false;
  const embeds: Sel["embeds"] = [];
  for (const p of parts) {
    const m = p.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\s*\(([\s\S]*)\)$/);
    if (m) {
      embeds.push({ alias: m[1] ?? m[2], table: m[2], inner: m[3] === "inner", sel: parseSel(m[4]) });
    } else if (p === "*") star = true;
    else cols.push(p.split("::")[0].split(":").pop()!.trim());
  }
  return { cols: star || !cols.length ? "*" : cols, embeds };
}

function project(store: Store, table: string, row: Row, sel: Sel): Row | null {
  const out: Row = sel.cols === "*" ? { ...row } : Object.fromEntries(sel.cols.map((c) => [c, row[c] ?? null]));
  for (const e of sel.embeds) {
    const fk = `${singular(e.table)}_id`;
    const rows = store.tables[e.table] ?? [];
    if (fk in row || row[fk] !== undefined) {
      const hit = rows.find((r) => r.id === row[fk]);
      out[e.alias] = hit ? project(store, e.table, hit, e.sel) : null;
      if (e.inner && !hit) return null;
    } else {
      const back = `${singular(table)}_id`;
      const list = rows.filter((r) => r[back] === row.id).map((r) => project(store, e.table, r, e.sel)).filter(Boolean);
      out[e.alias] = list;
      if (e.inner && !list.length) return null;
    }
  }
  return out;
}

/* ---------------- filters ---------------- */

const get = (r: Row, col: string): unknown => {
  const [c, key] = col.split(/->>?/);
  const v = r[c.trim()];
  if (!key) return v ?? null;
  return v && typeof v === "object" ? ((v as Row)[key.trim()] ?? null) : null;
};
const cmp = (a: unknown, b: unknown) => {
  if (a == null || b == null) return NaN;
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && typeof a !== "string") return na - nb;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
};
const like = (v: unknown, pat: string, ci: boolean) => {
  if (v == null) return false;
  const re = new RegExp(`^${pat.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".")}$`, ci ? "i" : "");
  return re.test(String(v));
};
function opTest(op: string, v: unknown, arg: string): boolean {
  switch (op) {
    case "eq":
      return v != null && String(v) === arg;
    case "neq":
      return v == null || String(v) !== arg;
    case "gt":
      return cmp(v, arg) > 0;
    case "gte":
      return cmp(v, arg) >= 0;
    case "lt":
      return cmp(v, arg) < 0;
    case "lte":
      return cmp(v, arg) <= 0;
    case "is":
      return arg === "null" ? v == null : arg === "true" ? v === true : arg === "false" ? v === false : false;
    case "in":
      return arg.replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, "")).includes(String(v));
    case "ilike":
      return like(v, arg, true);
    case "like":
      return like(v, arg, false);
    default:
      return true;
  }
}
function orExpr(expr: string): (r: Row) => boolean {
  const parts = splitTop(expr);
  const tests = parts.map((p) => {
    const and = p.match(/^and\((.*)\)$/);
    if (and) {
      const subs = splitTop(and[1]).map((x) => orExpr(x));
      return (r: Row) => subs.every((f) => f(r));
    }
    const m = p.match(/^(.+?)\.(not\.)?(eq|neq|gt|gte|lt|lte|is|in|ilike|like)\.(.*)$/);
    if (!m) return () => true;
    return (r: Row) => {
      const res = opTest(m[3], get(r, m[1]), m[4]);
      return m[2] ? !res : res;
    };
  });
  return (r) => tests.some((t) => t(r));
}

/* ---------------- builder ---------------- */

type Result = { data: unknown; error: { message: string; code?: string } | null; count?: number | null; status?: number };

function builder(store: Store, table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let mode: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  let payload: Row | Row[] | null = null;
  let sel: Sel | null = null;
  let returning = false;
  let countMode = false;
  let head = false;
  const orderBy: { col: string; asc: boolean; nullsFirst?: boolean }[] = [];
  let lim: number | null = null;
  let from = 0;
  let single: "single" | "maybe" | null = null;
  let onConflict: string[] = ["id"];
  let ignoreDup = false;
  const rows = () => (store.tables[table] ??= []);

  const run = (): Result => {
    const now = new Date().toISOString();
    let affected: Row[] = [];
    if (mode === "insert" || mode === "upsert") {
      const list = (Array.isArray(payload) ? payload : [payload!]).map((p) => ({ ...p }));
      for (const p of list) {
        const existing = mode === "upsert" ? rows().find((r) => onConflict.every((c) => r[c] != null && String(r[c]) === String(p[c]))) : undefined;
        if (existing) {
          if (!ignoreDup) Object.assign(existing, p, { updated_at: p.updated_at ?? now });
          affected.push(existing);
          continue;
        }
        // Unique keys this app relies on (payment intents, webhook ledger, invoice numbers).
        const uniq: Record<string, string[][]> = { payments: [["stripe_payment_intent_id"]], webhook_events: [["provider", "event_id"]], event_invoices: [["event_id", "invoice_number"]], event_plans: [["event_id"]], client_invoices: [["event_id"], ["number"]] };
        for (const cols of uniq[table] ?? []) {
          if (cols.every((c) => p[c] != null) && rows().some((r) => cols.every((c) => String(r[c]) === String(p[c])))) {
            return { data: null, error: { message: `duplicate key value violates unique constraint (${cols.join(", ")})`, code: "23505" } };
          }
        }
        // Column defaults from the migrations that these flows rely on.
        const DEFAULTS: Record<string, Row> = {
          event_meetings: { status: "scheduled" },
          contracts: { status: "draft" },
          payments: { status: "succeeded" },
          event_plans: { state: "draft", answers: {}, addon_ids: [] },
          notifications: { read_at: null },
          event_invoices: { provider: "quickbooks", paid_cents: 0, purpose: "invoice" },
          client_invoices: { revision: 1, status: "draft", lines: [], includes: [], total_cents: 0, deposit_cents: 0, balance_rule: null, contract_id: null, issued_at: null }
        };
        const row: Row = { id: p.id ?? (table === "event_plans" || table === "client_invoices" ? undefined : randomUUID()), created_at: now, updated_at: now, ...(DEFAULTS[table] ?? {}), ...p };
        if (row.id === undefined) delete row.id;
        rows().push(row);
        affected.push(row);
      }
    } else {
      const hit = rows().filter((r) => filters.every((f) => f(r)));
      if (mode === "update") for (const r of hit) Object.assign(r, payload);
      if (mode === "delete") store.tables[table] = rows().filter((r) => !hit.includes(r));
      affected = hit;
    }
    if (mode !== "select" && !returning) return { data: null, error: null, count: countMode ? affected.length : null, status: 200 };
    let out = [...affected];
    for (const o of [...orderBy].reverse()) {
      out.sort((a, b) => {
        const va = get(a, o.col);
        const vb = get(b, o.col);
        if (va == null && vb == null) return 0;
        if (va == null) return o.nullsFirst ? -1 : 1;
        if (vb == null) return o.nullsFirst ? 1 : -1;
        const c = cmp(va, vb);
        return o.asc ? c : -c;
      });
    }
    const total = out.length;
    if (from) out = out.slice(from);
    if (lim != null) out = out.slice(0, lim);
    const s = sel ?? parseSel("*");
    const projected = out.map((r) => project(store, table, r, s)).filter((r): r is Row => !!r);
    if (head) return { data: null, error: null, count: total };
    if (single) {
      if (projected.length > 1 && single === "single") return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
      if (!projected.length && single === "single") return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
      return { data: structuredClone(projected[0] ?? null), error: null };
    }
    return { data: structuredClone(projected), error: null, count: countMode ? total : null };
  };

  const self: Record<string, unknown> = {
    select(cols = "*", opts?: { count?: string; head?: boolean }) {
      sel = parseSel(cols);
      if (mode !== "select") returning = true;
      if (opts?.count) countMode = true;
      if (opts?.head) head = true;
      return self;
    },
    insert(p: Row | Row[]) {
      mode = "insert";
      payload = p;
      return self;
    },
    upsert(p: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
      mode = "upsert";
      payload = p;
      if (opts?.onConflict) onConflict = opts.onConflict.split(",").map((s) => s.trim());
      ignoreDup = !!opts?.ignoreDuplicates;
      return self;
    },
    update(p: Row) {
      mode = "update";
      payload = p;
      return self;
    },
    delete() {
      mode = "delete";
      return self;
    },
    eq: (c: string, v: unknown) => (filters.push((r) => { const x = get(r, c); return x != null && String(x) === String(v); }), self),
    neq: (c: string, v: unknown) => (filters.push((r) => { const x = get(r, c); return x == null || String(x) !== String(v); }), self),
    gt: (c: string, v: unknown) => (filters.push((r) => cmp(get(r, c), v) > 0), self),
    gte: (c: string, v: unknown) => (filters.push((r) => cmp(get(r, c), v) >= 0), self),
    lt: (c: string, v: unknown) => (filters.push((r) => cmp(get(r, c), v) < 0), self),
    lte: (c: string, v: unknown) => (filters.push((r) => cmp(get(r, c), v) <= 0), self),
    in: (c: string, v: unknown[]) => (filters.push((r) => v.map(String).includes(String(get(r, c)))), self),
    is: (c: string, v: unknown) => (filters.push((r) => (v === null ? get(r, c) == null : get(r, c) === v)), self),
    not: (c: string, op: string, v: unknown) => (filters.push((r) => !opTest(op, get(r, c), op === "in" ? String(v) : v === null ? "null" : String(v))), self),
    or: (expr: string) => (filters.push(orExpr(expr)), self),
    ilike: (c: string, p: string) => (filters.push((r) => like(get(r, c), p, true)), self),
    like: (c: string, p: string) => (filters.push((r) => like(get(r, c), p, false)), self),
    contains: (c: string, v: unknown) =>
      (filters.push((r) => {
        const x = get(r, c);
        if (Array.isArray(v)) return Array.isArray(x) && v.every((i) => (x as unknown[]).includes(i));
        return !!x && typeof x === "object" && Object.entries(v as Row).every(([k, val]) => (x as Row)[k] === val);
      }),
      self),
    filter: (c: string, op: string, v: unknown) => (filters.push((r) => opTest(op, get(r, c), String(v))), self),
    match: (o: Row) => (filters.push((r) => Object.entries(o).every(([k, v]) => String(r[k]) === String(v))), self),
    order: (col: string, o?: { ascending?: boolean; nullsFirst?: boolean }) => (orderBy.push({ col, asc: o?.ascending !== false, nullsFirst: o?.nullsFirst }), self),
    limit: (n: number) => ((lim = n), self),
    range: (a: number, b: number) => ((from = a), (lim = b - a + 1), self),
    single: () => ((single = "single"), self),
    maybeSingle: () => ((single = "maybe"), self),
    returns: () => self,
    abortSignal: () => self,
    throwOnError: () => self,
    then(res: (v: Result) => unknown, rej?: (e: unknown) => unknown) {
      try {
        return Promise.resolve(run()).then(res, rej);
      } catch (e) {
        return Promise.reject(e).then(res, rej);
      }
    }
  };
  // Unknown builder methods: chain, so an unusual call never crashes a preview.
  return new Proxy(self, { get: (t, k: string) => (k in t ? t[k] : () => t) });
}

/* ---------------- rpc ---------------- */

const RPC: Record<string, (store: Store, args: Row) => unknown> = {
  /** Same rule as migration 0078's confirm_event_guarded: no double-booking the assigned DJ. */
  confirm_event_guarded(store, a) {
    const events = store.tables.events ?? [];
    const e = events.find((x) => x.id === a.p_event_id);
    if (!e) return [{ result: "not_found", conflict_event_id: null }];
    if (e.status === "confirmed" || e.status === "live") return [{ result: "already", conflict_event_id: null }];
    if (e.dj_id && e.starts_at && !a.p_allow_overlap) {
      const end = (x: Row) => Date.parse(String(x.ends_at ?? "")) || Date.parse(String(x.starts_at)) + 5 * 3600_000;
      const c = events.find((o) => o.dj_id === e.dj_id && o.id !== e.id && (o.status === "confirmed" || o.status === "live") && o.starts_at && (!o.is_test || e.is_test) && Date.parse(String(o.starts_at)) < end(e) && end(o) > Date.parse(String(e.starts_at)));
      if (c) return [{ result: "conflict", conflict_event_id: c.id }];
    }
    e.status = "confirmed";
    e.event_status = "confirmed";
    return [{ result: "confirmed", conflict_event_id: null }];
  }
};

/* ---------------- clients ---------------- */

export function memoryAdminClient() {
  const store = devStore();
  return {
    from: (t: string) => builder(store, t),
    rpc: async (name: string, args: Row = {}) => {
      const fn = RPC[name];
      if (!fn) return { data: null, error: { message: `rpc ${name} not available in the local preview`, code: "PGRST202" } };
      return { data: fn(store, args), error: null };
    },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "#" }, error: null }), upload: async () => ({ data: null, error: { message: "Uploads are off in the local preview" } }) }) },
    auth: {
      admin: {
        listUsers: async () => ({ data: { users: store.users }, error: null }),
        getUserById: async (id: string) => ({ data: { user: store.users.find((u) => u.id === id) ?? null }, error: null })
      },
      getUser: async () => ({ data: { user: null }, error: null })
    }
  };
}

/** The signed-in preview user, by the dev_user cookie (set by the preview, never in production). */
export function memoryUserClient(cookieUserId: string | undefined) {
  const store = devStore();
  const user = store.users.find((u) => u.id === cookieUserId) ?? null;
  return {
    ...memoryAdminClient(),
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      getSession: async () => ({ data: { session: user ? { user } : null }, error: null }),
      mfa: { getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null }) },
      signOut: async () => ({ error: null })
    }
  };
}
