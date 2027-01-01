// aman-sync — قلب مزامنة v8 بين جهازي Aman System (الموجة 4، الخطوتان 4-1 و4-2).
//
// ماذا تفعل؟
//   تستقبل دفعة عمليات Outbox (حتى 50 عملية) من جهاز، وتطبّقها على صف
//   workspace.data الواحد في معاملة واحدة محروسة (PATCH بحارس
//   updated_at)، وتعيد: المقبولة، والتعارضات (محسومة بقواعد §4.4)،
//   والمرفوضة، وعمليات الجهاز الآخر منذ آخر سحب، والبيانات الجديدة.
//   الخطوة 4-2: تقبل أيضاً عمليتي المستندات doc/doc-delete (§4.5) —
//   البيانات الوصفية + البصمة فقط؛ والثنائية لا تمر هنا أبداً (مخزن
//   aman-docs منفصلاً، والعميل يرفعها/ينزّلها مباشرة عبر Storage REST).
//
// العقد الكامل في README.md بجانب هذا الملف. المرجع النقي للمنطق هو
// applySyncBatch في packages/aman-core/src/sync.js — أي تغيير في
// قواعد التعارض يُجرى هناك أولاً ثم يُنقل هنا حرفياً (نفس المدخلات
// = نفس المخرجات)، وتتحقق منه الحزمة الذهبية wave4 (W4-2/W4-3).
//
// المصادقة (إحداهما تكفي):
//   1. توكن المستخدم السحابي: Authorization: Bearer <access_token>
//      (مسار التطبيق — يُتحقق منه عبر /auth/v1/user، ولا مفتاح
//      مشترك جديد في التطبيق).
//   2. هيدر x-aman-key: <AMAN_MUSE_KEY> (مسار Muse — كما في
//      aman-read) + ‏user_id في الجسم أو سر AMAN_USER_ID المثبّت.
// service_role يبقى على الخادم فقط (يُستخدم داخلياً للقراءة والكتابة
// عبر PostgREST) ولا يُعطى لأي عميل أبداً.
//
// الأسرار (تُضبط في Supabase Dashboard > Edge Functions > Secrets، ولا تُكتب هنا أبدًا):
//   AMAN_MUSE_KEY             — المفتاح المشترك مع Muse (اختياري — لمسار x-aman-key فقط)
//   SUPABASE_URL              — متوفر تلقائيًا في Edge Functions
//   SUPABASE_SERVICE_ROLE_KEY — متوفر تلقائيًا في Edge Functions
//   AMAN_USER_ID              — اختياري: تثبيت حساب واحد لمسار x-aman-key
//
// النشر خطوة مستخدم منفصلة (كما نُشرت aman-read — انظر README.md)؛
// وهذه الدالة غير منشورة حتى ينشرها المستخدم بنفسه.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-aman-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ---------- منطق المزامنة (نقل حرفي من sync.js: applySyncBatch) ----------
const META_KEYS = ["version", "updated_at_ms", "created_at_ms", "search_text", "_u"];
const ROW_IGNORED = new Set([...META_KEYS, "deleted_at", "moves", "rows", "docs"]);
const SYNC_DATA_KEYS: Record<string, { key: string; kind: string }> = {
  companies: { key: "companies", kind: "array" },
  employees: { key: "emps", kind: "array" },
  employee_moves: { key: "emps", kind: "moves" },
  entry_requests: { key: "reqs", kind: "array" },
  payroll_runs: { key: "pay", kind: "array" },
  payroll_items: { key: "pay", kind: "payitems" },
  tasks: { key: "tasks", kind: "array" },
  vehicles: { key: "cars", kind: "array" },
};
const SYNC_LOG_CAP = 400;
const SYNC_APPLIED_CAP = 500;
const SYNC_SERVER_LOG_CAP = 100;
const SYNC_REMOTE_CAP = 100;
const MAX_OPS = 50;

type Row = Record<string, unknown>;

function changedFields(base: Row | null, row: Row | null): string[] {
  const out: string[] = [];
  if (!row) return out;
  const keys = new Set([...Object.keys(base || {}), ...Object.keys(row)]);
  for (const k of keys) {
    if (META_KEYS.includes(k) || k === "deleted_at") continue;
    if (JSON.stringify((base || {})[k]) !== JSON.stringify(row[k])) out.push(k);
  }
  return out.sort();
}
const isDeleted = (r: Row | null): boolean => !!r && r.deleted_at !== null && r.deleted_at !== undefined;

function resolveConflict(base: Row | null, local: Row | null, server: Row | null) {
  const localDeleted = isDeleted(local);
  const serverDeleted = isDeleted(server);
  if (localDeleted || serverDeleted) {
    const lv = local ? (Number(local.version) || 0) : 0;
    const sv = server ? (Number(server.version) || 0) : 0;
    if (localDeleted && serverDeleted) {
      const row = lv >= sv ? local : server;
      return { outcome: "merged", row, loser: null, changedLocal: [] as string[], changedServer: [] as string[] };
    }
    if (localDeleted && lv > sv) return { outcome: "delete-wins", row: local, loser: server, changedLocal: ["deleted_at"], changedServer: changedFields(base, server) };
    if (serverDeleted && sv > lv) return { outcome: "delete-wins", row: server, loser: local, changedLocal: changedFields(base, local), changedServer: ["deleted_at"] };
    return { outcome: "delete-conflict", row: null, loser: localDeleted ? local : server, changedLocal: changedFields(base, local), changedServer: changedFields(base, server) };
  }
  const cl = changedFields(base, local);
  const cs = changedFields(base, server);
  const overlap = cl.filter((k) => cs.includes(k) && JSON.stringify((local as Row)[k]) !== JSON.stringify((server as Row)[k]));
  if (!overlap.length) {
    const merged: Row = { ...(server || {}), ...(local || {}) };
    for (const k of cs) merged[k] = (server || {})[k];
    for (const k of cl) merged[k] = (local || {})[k];
    delete merged.search_text;
    merged.version = Math.max(local ? (Number(local.version) || 0) : 0, server ? (Number(server.version) || 0) : 0) + 1;
    if ("_u" in (local || {}) || "_u" in (server || {})) {
      merged._u = Math.max(local ? (Number(local._u) || 0) : 0, server ? (Number(server._u) || 0) : 0);
    } else {
      merged.updated_at_ms = Math.max(local ? (Number(local.updated_at_ms) || 0) : 0, server ? (Number(server.updated_at_ms) || 0) : 0);
    }
    return { outcome: "merged", row: merged, loser: null, changedLocal: cl, changedServer: cs };
  }
  const lv = local ? (Number(local.version) || 0) : 0;
  const sv = server ? (Number(server.version) || 0) : 0;
  if (lv > sv) return { outcome: "local-wins", row: local, loser: server, changedLocal: cl, changedServer: cs };
  if (sv > lv) return { outcome: "server-wins", row: server, loser: local, changedLocal: cl, changedServer: cs };
  return { outcome: "review", row: null, loser: local, changedLocal: cl, changedServer: cs };
}

function parsePositionalId(rowId: unknown, marker: string) {
  const s = String(rowId ?? "");
  const i = s.lastIndexOf(marker);
  if (i < 0) return null;
  const n = Number(s.slice(i + marker.length));
  if (!Number.isInteger(n) || n < 0) return null;
  return { parent: s.slice(0, i), index: n };
}
function unionLog(serverLog: unknown, clientLog: unknown) {
  const z = new Map<string, Row>();
  for (const x of [...((serverLog as Row[]) || []), ...((clientLog as Row[]) || [])]) {
    if (!x || typeof x !== "object") continue;
    z.set(`${(x as Row).t}|${(x as Row).a}|${(x as Row).d}`, x as Row);
  }
  return [...z.values()].sort((a, b) => (Number(b.t) || 0) - (Number(a.t) || 0)).slice(0, SYNC_LOG_CAP);
}
function rowsEqualContent(a: Row | null, b: Row | null): boolean {
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (ROW_IGNORED.has(k)) continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false;
  }
  return true;
}
function locateForWrite(data: Row, table: string, rowId: string, payload: Row) {
  const m = SYNC_DATA_KEYS[table];
  if (!m) return { ok: false as const, error: `جدول غير معروف (${table})` };
  if (m.kind === "array") {
    const list = (Array.isArray(data[m.key]) ? data[m.key] : (data[m.key] = [])) as Row[];
    const index = list.findIndex((r) => r && r.id === rowId);
    return { ok: true as const, list, index, row: index >= 0 ? list[index] : null, table, rowId };
  }
  if (m.kind === "moves") {
    const pos = parsePositionalId(rowId, ":m");
    const empId = (payload && payload.employee_id) || (pos ? pos.parent : null);
    const emp = ((data.emps as Row[]) || []).find((e) => e && e.id === empId);
    if (!emp) return { ok: false as const, error: "الموظف الأب غير موجود على الخادم" };
    if (!Array.isArray(emp.moves)) emp.moves = [];
    const moves = emp.moves as Row[];
    let index = moves.findIndex((x) => x && x.id === rowId);
    if (index < 0 && pos && pos.index < moves.length) index = pos.index;
    return { ok: true as const, list: moves, index, row: index >= 0 ? moves[index] : null, table, rowId };
  }
  const pos = parsePositionalId(rowId, ":r");
  const runId = (payload && payload.run_id) || (pos ? pos.parent : null);
  const run = ((data.pay as Row[]) || []).find((b) => b && b.id === runId);
  if (!run) return { ok: false as const, error: "الكشف غير موجود على الخادم" };
  if (!Array.isArray(run.rows)) run.rows = [];
  const rows = run.rows as Row[];
  const index = pos && pos.index < rows.length ? pos.index : -1;
  return { ok: true as const, list: rows, index, row: index >= 0 ? rows[index] : null, table, rowId };
}
function storeNested(row: Row): Row {
  const out = { ...row };
  delete out.run_id;
  delete out.employee_id;
  return out;
}
function serverVersionOf(data: Row, loc: { row: Row | null; table: string; rowId: string }): number {
  if (loc.row) {
    const v = loc.row.version;
    return Number.isInteger(v) && (v as number) >= 1 ? (v as number) : 1;
  }
  const tv = (data._sync as Row).versions[`${loc.table}:${loc.rowId}`] as unknown;
  return Number.isInteger(tv) && (tv as number) >= 1 ? (tv as number) : 0;
}

function applySyncBatch(dataIn: Row, req: { device_id?: string; ops?: Row[]; log?: unknown; last_seq?: unknown }) {
  const data: Row = JSON.parse(JSON.stringify(dataIn || {}));
  const deviceId = req.device_id || "";
  const lastSeq = Number(req.last_seq) || 0;
  const sync = (data._sync && typeof data._sync === "object" ? data._sync : {}) as Row;
  sync.seq = Number.isInteger(sync.seq) ? (sync.seq as number) : 0;
  sync.applied = Array.isArray(sync.applied) ? sync.applied : [];
  sync.log = Array.isArray(sync.log) ? sync.log : [];
  sync.versions = sync.versions && typeof sync.versions === "object" ? sync.versions : {};
  data._sync = sync;
  const appliedSet = new Set<string>(sync.applied as string[]);
  const acked: string[] = [];
  const conflicts: Row[] = [];
  const rejected: Row[] = [];
  let mutated = false;
  const noteApplied = (op: Row) => {
    if (!appliedSet.has(op.op_id as string)) {
      appliedSet.add(op.op_id as string);
      (sync.applied as string[]).push(op.op_id as string);
    }
    if ((sync.applied as string[]).length > SYNC_APPLIED_CAP) {
      (sync.applied as string[]).splice(0, (sync.applied as string[]).length - SYNC_APPLIED_CAP);
    }
  };
  const noteLog = (op: Row, row: Row | null) => {
    (sync.log as Row[]).push({
      op_id: op.op_id, device_id: op.device_id, op: op.op,
      table_name: op.table_name, row_id: op.row_id,
      base_version: op.base_version, new_version: row ? (Number(row.version) || Number(op.new_version)) : op.new_version,
      payload: row ? JSON.parse(JSON.stringify(row)) : null,
      seq: (sync.seq as number) + 1,
    });
    if ((sync.log as Row[]).length > SYNC_SERVER_LOG_CAP) {
      (sync.log as Row[]).splice(0, (sync.log as Row[]).length - SYNC_SERVER_LOG_CAP);
    }
  };
  const conflictRec = (op: Row, serverVersion: number, serverPayload: Row | null, outcome: string, applied: boolean): Row => ({
    op_id: op.op_id, table_name: op.table_name, row_id: op.row_id,
    base_version: op.base_version, local_version: op.new_version,
    server_version: serverVersion, local_payload: op.payload,
    server_payload: serverPayload, outcome, applied,
  });
  const mergedLog = unionLog(data.log, req.log);
  if (JSON.stringify(mergedLog) !== JSON.stringify(data.log || [])) {
    data.log = mergedLog;
    mutated = true;
  }
  const ops = Array.isArray(req.ops) ? req.ops : [];
  for (const op of ops) {
    if (!op || typeof op !== "object" || !op.op_id || !op.table_name || !op.row_id || !SYNC_DATA_KEYS[op.table_name as string]) {
      rejected.push({ op_id: op && op.op_id ? String(op.op_id) : "", error: "عملية غير صالحة (جدول/معرّف)" });
      continue;
    }
    // عمليات المستندات (§4.5 — الخطوة 4-2): نقل حرفي من sync.js —
    // بلا قفل version؛ والبيانات الوصفية وحدها تُطبَّق هنا، والثنائية
    // تُرفع/تُنزَّل منفصلة عبر مخزن aman-docs (الغراء).
    if (op.op === "doc" || op.op === "doc-delete") {
      if (appliedSet.has(op.op_id as string)) { acked.push(op.op_id as string); continue; }
      if (op.table_name !== "employees" && op.table_name !== "vehicles") {
        rejected.push({ op_id: op.op_id, error: `جدول مالك مستند غير صالح (${op.table_name})` });
        continue;
      }
      const ownerKey = op.table_name === "employees" ? "emps" : "cars";
      const ownerList = (Array.isArray(data[ownerKey]) ? data[ownerKey] : []) as Row[];
      const owner = ownerList.find((r) => r && r.id === op.row_id) || null;
      if (op.op === "doc") {
        const meta = (op.payload || {}) as Row;
        const shaOk = typeof meta.sha256 === "string" && /^[0-9a-f]{64}$/.test(meta.sha256 as string);
        const sizeOk = Number.isInteger(meta.size) && (meta.size as number) >= 0 && (meta.size as number) <= 8000000;
        if (typeof meta.id !== "string" || !meta.id || typeof meta.name !== "string" || !meta.name || !shaOk || !sizeOk) {
          rejected.push({ op_id: op.op_id, error: "بيانات مستند غير صالحة (معرّف/اسم/بصمة/حجم)" });
          continue;
        }
        if (!owner) {
          conflicts.push(conflictRec(op, 0, null, "review", false));
          continue;
        }
        if (!Array.isArray(owner.docs)) owner.docs = [];
        const ix = (owner.docs as Row[]).findIndex((d) => d && d.id === meta.id);
        if (ix >= 0 && (owner.docs as Row[])[ix].sha256 === meta.sha256) {
          noteApplied(op);
          acked.push(op.op_id as string);
          continue;
        }
        if (ix >= 0) (owner.docs as Row[])[ix] = { ...meta };
        else (owner.docs as Row[]).push({ ...meta });
        noteApplied(op); noteLog(op, { ...meta });
        acked.push(op.op_id as string); mutated = true;
        continue;
      }
      const docId = op.payload && (op.payload as Row).doc_id ? String((op.payload as Row).doc_id) : "";
      if (!docId) {
        rejected.push({ op_id: op.op_id, error: "حذف مستند بلا doc_id" });
        continue;
      }
      if (!owner || !Array.isArray(owner.docs) || !(owner.docs as Row[]).some((d) => d && d.id === docId)) {
        noteApplied(op);
        acked.push(op.op_id as string);
        continue;
      }
      owner.docs = (owner.docs as Row[]).filter((d) => d && d.id !== docId);
      noteApplied(op); noteLog(op, { doc_id: docId, sha256: (op.payload as Row).sha256 || null });
      acked.push(op.op_id as string); mutated = true;
      continue;
    }
    if (!["insert", "update", "delete"].includes(op.op as string)) {
      rejected.push({ op_id: op.op_id, error: `عملية ${op.op} غير مدعومة` });
      continue;
    }
    const key = `${op.table_name}:${op.row_id}`;
    const loc = locateForWrite(data, op.table_name as string, op.row_id as string, (op.payload as Row) || {});
    if (!loc.ok) {
      rejected.push({ op_id: op.op_id, error: (loc as { error: string }).error });
      continue;
    }
    if (appliedSet.has(op.op_id as string)) { acked.push(op.op_id as string); continue; }
    const serverRow = loc.row;
    const serverVersion = serverVersionOf(data, loc);
    if (serverRow && serverVersion === op.new_version && rowsEqualContent(serverRow, (op.payload as Row) || {})) {
      noteApplied(op);
      acked.push(op.op_id as string);
      continue;
    }
    // احتياطي المحتوى للحذف: الصف غائب لكن إصدار حذفه يطابق إصدار
    // العملية وآخر حمولة مسجلة له مطابقة — يُؤكَّد بلا إعادة تطبيق
    // (وإلا صار كل حذف معاد إرساله بعد سقوط المعرف تعارض دمج زائفاً).
    if (!serverRow && op.op === "delete" && serverVersion === op.new_version) {
      const last = [...(sync.log as Row[])].reverse().find((e) => e.table_name === op.table_name && e.row_id === op.row_id && e.payload);
      if (last && rowsEqualContent(last.payload as Row, (op.payload as Row) || {})) {
        noteApplied(op);
        acked.push(op.op_id as string);
        continue;
      }
    }
    const base = (op.base as Row) || null;
    const local = (op.payload as Row) || {};
    const storeRow = (row: Row) => {
      const stored = SYNC_DATA_KEYS[op.table_name as string].kind === "array" ? { ...row } : storeNested(row);
      if (loc.index >= 0) loc.list[loc.index] = stored;
      else loc.list.push(stored);
      // الصف حي الآن — إدخال حذفه القديم في _sync.versions لا يخصه.
      delete ((sync.versions as Row))[key];
    };
    const removeRow = () => {
      if (loc.index >= 0) loc.list.splice(loc.index, 1);
      ((sync.versions as Row))[key] = op.new_version;
    };
    if (serverVersion === op.base_version) {
      if (op.op === "delete") {
        if (!serverRow) { noteApplied(op); acked.push(op.op_id as string); continue; }
        removeRow();
        noteApplied(op); noteLog(op, { ...local, version: op.new_version });
        acked.push(op.op_id as string); mutated = true;
        continue;
      }
      if (!(op.op === "insert" && serverRow)) {
        const next = serverRow ? { ...serverRow, ...local, version: op.new_version } : { ...local, version: op.new_version };
        delete next.deleted_at;
        storeRow(next);
        noteApplied(op); noteLog(op, next);
        acked.push(op.op_id as string); mutated = true;
        continue;
      }
    }
    let serverForConflict: Row | null = serverRow;
    if (!serverRow && Number.isInteger(((sync.versions as Row))[key] as unknown)) {
      const last = [...(sync.log as Row[])].reverse().find((e) => e.table_name === op.table_name && e.row_id === op.row_id && e.payload);
      serverForConflict = last ? (last.payload as Row) : null;
      if (!serverForConflict) {
        conflicts.push(conflictRec(op, serverVersion, null, "review", false));
        continue;
      }
    }
    if (!serverRow && !Number.isInteger(((sync.versions as Row))[key] as unknown)) {
      if (op.op === "update") {
        conflicts.push(conflictRec(op, 0, null, "review", false));
        continue;
      }
    }
    const r = resolveConflict(base, local, serverForConflict);
    if (r.outcome === "merged" || r.outcome === "local-wins") {
      // دمج «حذف من الطرفين» صفه محذوف — يُطبَّق حذفاً لا إحياءً.
      if (r.row && (r.row as Row).deleted_at !== null && (r.row as Row).deleted_at !== undefined) {
        removeRow();
        ((sync.versions as Row))[key] = (r.row as Row).version || op.new_version;
        noteApplied(op); noteLog(op, r.row as Row);
        acked.push(op.op_id as string);
        conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, true));
        mutated = true;
      } else {
        const next = { ...(r.row as Row), version: (r.row as Row).version };
        delete next.deleted_at;
        storeRow(next);
        noteApplied(op); noteLog(op, next);
        acked.push(op.op_id as string);
        conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, true));
        mutated = true;
      }
    } else if (r.outcome === "delete-wins") {
      removeRow();
      ((sync.versions as Row))[key] = (r.row as Row).version || op.new_version;
      noteApplied(op); noteLog(op, r.row as Row);
      acked.push(op.op_id as string);
      conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, true));
      mutated = true;
    } else if (r.outcome === "server-wins") {
      noteApplied(op);
      acked.push(op.op_id as string);
      conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, true));
    } else {
      conflicts.push(conflictRec(op, serverVersion, serverForConflict, r.outcome, false));
    }
  }
  if (mutated) sync.seq = (sync.seq as number) + 1;
  const remoteOps = (sync.log as Row[])
    .filter((e) => Number(e.seq) > lastSeq && e.device_id !== deviceId)
    .slice(-SYNC_REMOTE_CAP);
  const publicData: Row = JSON.parse(JSON.stringify(data));
  delete publicData._sync;
  return { data, publicData, acked, conflicts, rejected, remote_ops: remoteOps, seq: sync.seq };
}

// ---------- HTTP + Supabase ----------
async function verifyUserToken(url: string, serviceKey: string, token: string): Promise<string | null> {
  try {
    const r = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${token}` },
    });
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.id ? String(j.id) : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !serviceKey) return json({ error: "server misconfigured" }, 500);

  let body: Row;
  try {
    body = await req.json();
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!body || typeof body !== "object") return json({ error: "invalid body" }, 400);
  const ops = (body as Row).ops;
  if (!Array.isArray(ops)) return json({ error: "ops must be an array" }, 400);
  if (ops.length > MAX_OPS) return json({ error: "batch too large (max 50)" }, 400);

  // المصادقة: توكن المستخدم أولاً، ثم x-aman-key لمسار Muse.
  let userId: string | null = null;
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (token) {
    userId = await verifyUserToken(url, serviceKey, token);
    if (!userId) return json({ error: "unauthorized" }, 401);
  } else {
    const expected = Deno.env.get("AMAN_MUSE_KEY") || "";
    const provided = req.headers.get("x-aman-key") || "";
    if (!expected || provided !== expected) return json({ error: "unauthorized" }, 401);
    userId = (body.user_id as string) || Deno.env.get("AMAN_USER_ID") || "";
    if (!userId) {
      // بلا تثبيت: أحدث صف (كما في aman-read).
      const res = await fetch(
        `${url}/rest/v1/workspace?select=user_id&order=updated_at.desc&limit=1`,
        { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
      );
      if (!res.ok) return json({ error: "workspace read failed", status: res.status }, 502);
      const rows = await res.json();
      userId = Array.isArray(rows) && rows[0] ? String(rows[0].user_id) : "";
      if (!userId) return json({ error: "no workspace row" }, 404);
    }
  }

  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };
  const readRow = async () => {
    const res = await fetch(
      `${url}/rest/v1/workspace?select=data,updated_at&user_id=eq.${encodeURIComponent(userId as string)}`,
      { headers },
    );
    if (!res.ok) return { error: "workspace read failed", status: res.status };
    const rows = await res.json();
    return { row: Array.isArray(rows) ? rows[0] : null };
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    const read = await readRow();
    if ((read as { error?: string }).error) return json({ error: (read as { error: string }).error, status: (read as { status: number }).status }, 502);
    const row = (read as { row: { data: Row; updated_at: string } | null }).row;
    const baseData = row ? (row.data ?? {}) : {};
    const result = applySyncBatch(baseData, {
      device_id: String((body as Row).device_id || ""),
      ops: ops as Row[],
      log: (body as Row).log,
      last_seq: (body as Row).last_seq,
    });
    // كتابة محروسة واحدة (PATCH بحارس updated_at) = ذرية التطبيق.
    let res: Response;
    let method = "PATCH";
    let query = `?user_id=eq.${encodeURIComponent(userId as string)}`;
    if (row) {
      query += `&updated_at=eq.${encodeURIComponent(row.updated_at)}`;
    } else {
      method = "POST";
    }
    res = await fetch(`${url}/rest/v1/workspace${query}`, {
      method,
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify(method === "POST" ? { user_id: userId, data: result.data } : { data: result.data }),
    });
    if (!res.ok) return json({ error: "workspace write failed", status: res.status }, 502);
    const written = await res.json();
    const saved = Array.isArray(written) ? written[0] : null;
    if (!saved) {
      // الحارس فشل (تغيّر updated_at أثناء الإرسال) — إعادة قراءة
      // وإعادة تطبيق مرة واحدة؛ ثم 409 ليعيد العميل المحاولة.
      if (attempt === 0) continue;
      return json({ error: "rev-changed", detail: "تغيّرت البيانات أثناء الإرسال — أعد المحاولة" }, 409);
    }
    return json({
      acked: result.acked,
      conflicts: result.conflicts,
      rejected: result.rejected,
      remote_ops: result.remote_ops,
      data: result.publicData,
      updated_at: saved.updated_at,
      seq: result.seq,
    });
  }
  return json({ error: "rev-changed" }, 409);
});
