/* aman-core bundle — built from packages/aman-core (MIGRATIONS_SOURCE_HASH=5fb0b694310e0058, 4 migrations: 0000_nice_dormammu.sql, 0001_tricky_micromax.sql, 0002_wakeful_thanos.sql, 0003_mysterious_norrin_radd.sql) — DO NOT EDIT BY HAND; run: npm run build:bundle */
var amanCore = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/bundle-entry.js
  var bundle_entry_exports = {};
  __export(bundle_entry_exports, {
    ACTION_MAP: () => ACTION_MAP,
    CFS: () => CFS,
    DEFAULT_RULES: () => DEFAULT_RULES,
    DRIFT_LIMIT: () => DRIFT_LIMIT,
    EXCLUDED_FROM_VERIFY: () => EXCLUDED_FROM_VERIFY,
    GOOD: () => GOOD,
    LATEST_MIGRATION_TAG: () => LATEST_MIGRATION_TAG,
    MIGRATIONS: () => MIGRATIONS,
    MIGRATIONS_SOURCE_HASH: () => MIGRATIONS_SOURCE_HASH,
    MIRROR_GROUPS: () => MIRROR_GROUPS,
    SEED_RULE_ROW: () => SEED_RULE_ROW,
    TOL: () => TOL,
    TT: () => TT,
    addCompany: () => addCompany,
    addEmployee: () => addEmployee,
    addRequest: () => addRequest,
    addTask: () => addTask,
    addVehicle: () => addVehicle,
    appendAudit: () => appendAudit,
    auditHash: () => auditHash,
    buildAuditEntry: () => buildAuditEntry,
    calc: () => calc,
    calcPiasters: () => calcPiasters,
    canonicalEntry: () => canonicalEntry,
    canonicalRowsHash: () => canonicalRowsHash,
    cfOf: () => cfOf,
    chk: () => chk,
    clampW: () => clampW,
    clearPayrollMonth: () => clearPayrollMonth,
    companyName: () => companyName,
    convertLog: () => convertLog,
    createDataService: () => createDataService,
    createMirror: () => createMirror,
    createUser: () => createUser,
    deleteCompany: () => deleteCompany,
    deleteEmployee: () => deleteEmployee,
    deletePayroll: () => deletePayroll,
    deleteTask: () => deleteTask,
    deleteUser: () => deleteUser,
    deleteVehicle: () => deleteVehicle,
    hasProblem: () => hasProblem,
    importPayroll: () => importPayroll,
    inScope: () => inScope,
    inferEntityType: () => inferEntityType,
    insIn: () => insIn,
    inventoryS: () => inventoryS,
    mapAction: () => mapAction,
    maskNid: () => maskNid,
    maskNidInText: () => maskNidInText,
    nm: () => nm,
    normalizeS: () => normalizeS,
    reconAll: () => reconAll,
    resignEmployee: () => resignEmployee,
    restoreRow: () => restoreRow,
    roundHalfUp: () => roundHalfUp,
    ruleAt: () => ruleAt,
    ruleFromCfg: () => ruleFromCfg,
    setEmployeeWage: () => setEmployeeWage,
    setRequestStatus: () => setRequestStatus,
    sha256Sync: () => sha256Sync,
    sheetLabel: () => sheetLabel,
    softDelete: () => softDelete,
    stateOf: () => stateOf,
    stats: () => stats,
    toJSON: () => toJSON,
    toPiasters: () => toPiasters,
    toRows: () => toRows,
    updateCompany: () => updateCompany,
    updateEmployee: () => updateEmployee,
    updateRules: () => updateRules,
    updateTask: () => updateTask,
    updateVehicle: () => updateVehicle,
    validateRules: () => validateRules,
    validateWage: () => validateWage,
    verify: () => verify,
    verifyAuditChain: () => verifyAuditChain,
    verifyLive: () => verifyLive,
    visibleRows: () => visibleRows
  });

  // aman:aman:migrations
  var MIGRATIONS = [{ "tag": "0000", "sql": "CREATE TABLE `app_meta` (\n	`key` text PRIMARY KEY NOT NULL,\n	`value` text\n);\n--> statement-breakpoint\nCREATE TABLE `audit_log` (\n	`id` text PRIMARY KEY NOT NULL,\n	`ts` integer NOT NULL,\n	`actor_u` text,\n	`actor_name` text,\n	`actor_role` text,\n	`device` text,\n	`action` text NOT NULL,\n	`entity_type` text,\n	`entity_id` text,\n	`company_id` text,\n	`before` text,\n	`after` text,\n	`meta` text,\n	`result` text,\n	`hash_prev` text NOT NULL,\n	`hash` text NOT NULL,\n	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,\n	CONSTRAINT \"audit_log_result_check\" CHECK(result IN ('ok', 'denied'))\n);\n--> statement-breakpoint\nCREATE INDEX `audit_log_ts_idx` ON `audit_log` (`ts`);--> statement-breakpoint\nCREATE INDEX `audit_log_entity_idx` ON `audit_log` (`entity_type`,`entity_id`);--> statement-breakpoint\nCREATE INDEX `audit_log_action_idx` ON `audit_log` (`action`);--> statement-breakpoint\nCREATE TABLE `companies` (\n	`id` text PRIMARY KEY NOT NULL,\n	`name` text NOT NULL,\n	`deleted_at` integer,\n	`version` integer DEFAULT 1 NOT NULL,\n	`created_at_ms` integer,\n	`updated_at_ms` integer\n);\n--> statement-breakpoint\nCREATE INDEX `companies_name_idx` ON `companies` (`name`);--> statement-breakpoint\nCREATE TABLE `employee_moves` (\n	`id` text PRIMARY KEY NOT NULL,\n	`employee_id` text NOT NULL,\n	`from_company_id` text,\n	`to_company_id` text,\n	`from_name` text,\n	`to_name` text,\n	`move_date` text NOT NULL,\n	`note` text,\n	`by_user` text,\n	`created_at_ms` integer NOT NULL,\n	FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON UPDATE no action ON DELETE no action,\n	FOREIGN KEY (`from_company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,\n	FOREIGN KEY (`to_company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action\n);\n--> statement-breakpoint\nCREATE INDEX `employee_moves_employee_idx` ON `employee_moves` (`employee_id`);--> statement-breakpoint\nCREATE TABLE `employees` (\n	`id` text PRIMARY KEY NOT NULL,\n	`code` text,\n	`name` text NOT NULL,\n	`job` text,\n	`company_id` text,\n	`insno` text,\n	`nid` text,\n	`start_date` text,\n	`wage_piasters` integer DEFAULT 0 NOT NULL,\n	`status` text,\n	`end_date` text,\n	`req_in` text,\n	`req_in_date` text,\n	`req_out` text,\n	`req_out_date` text,\n	`rtype` text,\n	`phone` text,\n	`nat` text,\n	`qual` text,\n	`ptype` text,\n	`addr_b` text,\n	`addr_d` text,\n	`addr_g` text,\n	`addr_s` text,\n	`addr_v` text,\n	`sector` text,\n	`subcode` text,\n	`dep` text,\n	`in_st` text,\n	`in_dt` text,\n	`in_note` text,\n	`out_st` text,\n	`out_dt` text,\n	`out_note` text,\n	`notes` text,\n	`nid_exp` text,\n	`deleted_at` integer,\n	`version` integer DEFAULT 1 NOT NULL,\n	`created_at_ms` integer,\n	`updated_at_ms` integer,\n	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,\n	CONSTRAINT \"employees_status_check\" CHECK(status IN ('active', 'resigned'))\n);\n--> statement-breakpoint\nCREATE INDEX `employees_company_id_idx` ON `employees` (`company_id`);--> statement-breakpoint\nCREATE INDEX `employees_nid_idx` ON `employees` (`nid`);--> statement-breakpoint\nCREATE INDEX `employees_code_idx` ON `employees` (`code`);--> statement-breakpoint\nCREATE INDEX `employees_insno_idx` ON `employees` (`insno`);--> statement-breakpoint\nCREATE INDEX `employees_status_idx` ON `employees` (`status`);--> statement-breakpoint\nCREATE INDEX `employees_status_company_idx` ON `employees` (`status`,`company_id`);--> statement-breakpoint\nCREATE INDEX `employees_updated_at_idx` ON `employees` (`updated_at_ms`);--> statement-breakpoint\nCREATE TABLE `entry_requests` (\n	`id` text PRIMARY KEY NOT NULL,\n	`name` text NOT NULL,\n	`code` text,\n	`job` text,\n	`hdate` text,\n	`cname` text,\n	`company_id` text,\n	`status` text,\n	`deleted_at` integer,\n	`version` integer DEFAULT 1 NOT NULL,\n	`created_at_ms` integer,\n	`updated_at_ms` integer,\n	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,\n	CONSTRAINT \"entry_requests_status_check\" CHECK(status IN ('\u0642\u064A\u062F \u0627\u0644\u0627\u0646\u062A\u0638\u0627\u0631', '\u0645\u0639\u062A\u0645\u062F', '\u0645\u0631\u0641\u0648\u0636'))\n);\n--> statement-breakpoint\nCREATE INDEX `entry_requests_status_idx` ON `entry_requests` (`status`);--> statement-breakpoint\nCREATE TABLE `insurance_rules` (\n	`id` text PRIMARY KEY NOT NULL,\n	`effective_from` text NOT NULL,\n	`effective_to` text,\n	`min_piasters` integer NOT NULL,\n	`max_piasters` integer NOT NULL,\n	`emp_bp` integer NOT NULL,\n	`er_bp` integer NOT NULL,\n	`note` text,\n	`created_at_ms` integer\n);\n--> statement-breakpoint\nCREATE TABLE `payroll_items` (\n	`id` text PRIMARY KEY NOT NULL,\n	`run_id` text NOT NULL,\n	`nid` text,\n	`code` text,\n	`name` text,\n	`wage_piasters` integer,\n	`ded_piasters` integer NOT NULL,\n	`deleted_at` integer,\n	`version` integer DEFAULT 1 NOT NULL,\n	FOREIGN KEY (`run_id`) REFERENCES `payroll_runs`(`id`) ON UPDATE no action ON DELETE no action\n);\n--> statement-breakpoint\nCREATE INDEX `payroll_items_run_idx` ON `payroll_items` (`run_id`);--> statement-breakpoint\nCREATE INDEX `payroll_items_nid_idx` ON `payroll_items` (`nid`);--> statement-breakpoint\nCREATE INDEX `payroll_items_code_idx` ON `payroll_items` (`code`);--> statement-breakpoint\nCREATE TABLE `payroll_runs` (\n	`id` text PRIMARY KEY NOT NULL,\n	`month` text NOT NULL,\n	`file_name` text,\n	`label` text,\n	`company_id` text,\n	`uploaded_at_ms` integer,\n	`row_count` integer,\n	`deleted_at` integer,\n	`version` integer DEFAULT 1 NOT NULL,\n	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action\n);\n--> statement-breakpoint\nCREATE INDEX `payroll_runs_month_idx` ON `payroll_runs` (`month`);--> statement-breakpoint\nCREATE TABLE `tasks` (\n	`id` text PRIMARY KEY NOT NULL,\n	`title` text NOT NULL,\n	`notes` text,\n	`due_date` text,\n	`time` text,\n	`priority` text,\n	`rem` text,\n	`rep` text,\n	`done` integer DEFAULT false NOT NULL,\n	`deleted_at` integer,\n	`version` integer DEFAULT 1 NOT NULL,\n	`created_at_ms` integer,\n	`updated_at_ms` integer\n);\n--> statement-breakpoint\nCREATE INDEX `tasks_due_done_idx` ON `tasks` (`due_date`,`done`);--> statement-breakpoint\nCREATE TABLE `users` (\n	`id` text PRIMARY KEY NOT NULL,\n	`username` text NOT NULL,\n	`name` text,\n	`salt` text NOT NULL,\n	`hash` text NOT NULL,\n	`role` text DEFAULT '\u0645\u062F\u064A\u0631' NOT NULL,\n	`status` text DEFAULT 'active' NOT NULL,\n	`created_at_ms` integer,\n	`updated_at_ms` integer,\n	CONSTRAINT \"users_status_check\" CHECK(status IN ('active', 'disabled'))\n);\n--> statement-breakpoint\nCREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint\nCREATE TABLE `vehicles` (\n	`id` text PRIMARY KEY NOT NULL,\n	`plate` text NOT NULL,\n	`type` text,\n	`model` text,\n	`color` text,\n	`owner` text,\n	`chassis` text,\n	`lic_no` text,\n	`lic_issue` text,\n	`licence_exp` text,\n	`insurance_exp` text,\n	`inspection_exp` text,\n	`office` text,\n	`notes` text,\n	`deleted_at` integer,\n	`version` integer DEFAULT 1 NOT NULL,\n	`created_at_ms` integer,\n	`updated_at_ms` integer\n);\n--> statement-breakpoint\nCREATE INDEX `vehicles_licence_exp_idx` ON `vehicles` (`licence_exp`);" }, { "tag": "0001", "sql": "ALTER TABLE `companies` ADD `no` text;--> statement-breakpoint\nALTER TABLE `companies` ADD `sector` text;--> statement-breakpoint\nALTER TABLE `companies` ADD `addr` text;" }, { "tag": "0002", "sql": "ALTER TABLE `employee_moves` ADD `deleted_at` integer;--> statement-breakpoint\nALTER TABLE `employee_moves` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint\nALTER TABLE `users` ADD `deleted_at` integer;--> statement-breakpoint\nALTER TABLE `users` ADD `version` integer DEFAULT 1 NOT NULL;" }, { "tag": "0003", "sql": "ALTER TABLE `insurance_rules` ADD `deleted_at` integer;--> statement-breakpoint\nALTER TABLE `insurance_rules` ADD `version` integer DEFAULT 1 NOT NULL;" }];
  var MIGRATIONS_SOURCE_HASH = "5fb0b694310e0058";

  // src/rules.js
  var TOL = 1;
  var CFS = ["\u0628\u0627\u0646\u062A\u0638\u0627\u0631 \u0627\u0644\u062A\u0623\u0643\u064A\u062F", "\u062A\u0645 \u0627\u0644\u062A\u0623\u0643\u064A\u062F", "\u0628\u0647\u0627 \u0645\u0634\u0643\u0644\u0629"];
  var DEFAULT_RULES = { emp: 11, er: 18.75, min: 2700, max: 16700 };
  var SEED_RULE_ROW = {
    id: "seed",
    effective_from: "2000-01-01",
    effective_to: null,
    min_piasters: 27e4,
    max_piasters: 167e4,
    emp_bp: 1100,
    er_bp: 1875,
    note: "\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0628\u0631\u0646\u0627\u0645\u062C \u0627\u0644\u062D\u0627\u0644\u064A\u0629",
    created_at_ms: null
  };
  function calc(e, rules = DEFAULT_RULES) {
    const w = Math.min(Math.max(+e.wage, rules.min), rules.max);
    return { w, a: w * rules.emp / 100, b: w * rules.er / 100 };
  }
  function stats(emps, cid, rules = DEFAULT_RULES) {
    const l = emps.filter((e) => !cid || e.cid == cid);
    const ac = l.filter((e) => e.status == "active");
    let w = 0, a = 0, b = 0;
    ac.forEach((e) => {
      const r = calc(e, rules);
      w += r.w;
      a += r.a;
      b += r.b;
    });
    return { n: l.length, act: ac.length, res: l.length - ac.length, w, a, b, t: a + b };
  }
  var insIn = (e, mo) => (!e.start || e.start <= mo + "-31") && (e.status == "active" || e.end && e.end >= mo + "-01");
  var nm = (s) => String(s || "").replace(/[\s\u064B-\u065F]/g, "").replace(/[أإآ]/g, "\u0627").replace(/ى/g, "\u064A").replace(/ة/g, "\u0647");
  var clampW = (w, rules = DEFAULT_RULES) => Math.min(Math.max(+w || 0, +rules.min || 0), +rules.max || 1e12);
  function chk(v, act, e, emps = []) {
    if (e.nid != v.nid && !/^\d{14}$/.test(v.nid)) return "\u0627\u0644\u0631\u0642\u0645 \u0627\u0644\u0642\u0648\u0645\u064A \u064A\u062C\u0628 \u0623\u0646 \u064A\u062A\u0643\u0648\u0646 \u0645\u0646 14 \u0631\u0642\u0645\u064B\u0627";
    if (act) {
      const d = emps.find(
        (x) => x.id != e.id && x.status == "active" && (v.nid && x.nid == v.nid || v.insno && x.insno == v.insno)
      );
      if (d) return (d.nid == v.nid ? "\u0627\u0644\u0631\u0642\u0645 \u0627\u0644\u0642\u0648\u0645\u064A" : "\u0627\u0644\u0631\u0642\u0645 \u0627\u0644\u062A\u0623\u0645\u064A\u0646\u064A") + " \u0645\u0633\u062C\u0644 \u0628\u0627\u0644\u0641\u0639\u0644 \u0644\u0644\u0645\u0648\u0638\u0641 \u0627\u0644\u0645\u0624\u0645\u0646 \u0639\u0644\u064A\u0647 \xAB" + d.name + "\xBB";
    }
  }
  var cfOf = (e) => {
    const o = e.status == "resigned" ? "out" : "in";
    return { k: o, st: e[o + "St"] || "", dt: e[o + "Dt"] || "", note: e[o + "Note"] || "" };
  };
  var F = (kind) => kind === "out" ? { num: "reqOut", date: "reqOutDate", st: "outSt", dt: "outDt" } : { num: "reqIn", date: "reqInDate", st: "inSt", dt: "inDt" };
  var inScope = (e, kind) => kind === "out" ? e.status !== "active" : e.status === "active";
  function stateOf(e, kind, cfs = CFS) {
    const f = F(kind);
    if (e[f.st] === cfs[1]) return "confirmed";
    return String(e[f.num] || "").trim() ? "submitted" : "draft";
  }
  var hasProblem = (e, kind, cfs = CFS) => e[F(kind).st] === cfs[2];
  var TT = {
    missing: ["\u0645\u0641\u0642\u0648\u062F \u0645\u0646 \u0627\u0644\u0643\u0634\u0648\u0641", "r"],
    nod: ["\u0628\u062F\u0648\u0646 \u062E\u0635\u0645 \u062A\u0623\u0645\u064A\u0646\u064A", "r"],
    dup: ["\u062E\u0635\u0645 \u0645\u0643\u0631\u0631", "r"],
    diff: ["\u0641\u0631\u0642 \u0641\u064A \u0627\u0644\u062E\u0635\u0645", "w"],
    extra: ["\u062E\u0635\u0645 \u0639\u0644\u0649 \u063A\u064A\u0631 \u0645\u0624\u0645\u0646", "r"],
    unk: ["\u063A\u064A\u0631 \u0645\u0633\u062C\u0644 \u0628\u0627\u0644\u0633\u062C\u0644\u0627\u062A", "w"],
    wage: ["\u0627\u062E\u062A\u0644\u0627\u0641 \u0627\u0644\u0623\u062C\u0631", "i"],
    ok: ["\u0645\u0637\u0627\u0628\u0642", "a"]
  };
  var GOOD = ["ok"];
  var companyName = (companies, id) => (companies.find((c) => c.id == id) || {}).name || "\u2014";
  var sheetLabel = (sheet, companies) => sheet.lbl || companyName(companies, sheet.cid);
  function reconAll(data, mo, rules = DEFAULT_RULES) {
    const bs = (data.pay || []).filter((b) => b.month == mo), rows = [];
    bs.forEach((b) => b.rows.forEach((p) => rows.push({ ...p, pc: sheetLabel(b, data.companies || []) })));
    const bn = {}, bc = {}, bnm = {};
    rows.forEach((p) => {
      if (p.nid) (bn[p.nid] = bn[p.nid] || []).push(p);
      if (p.code) (bc[p.code] = bc[p.code] || []).push(p);
      if (p.name) (bnm[nm(p.name)] = bnm[nm(p.name)] || []).push(p);
    });
    const used = /* @__PURE__ */ new Set(), it = [];
    let n = 0, ex = 0;
    (data.emps || []).forEach((e) => {
      const ps = e.nid && bn[e.nid] || e.code && bc[e.code] || bnm[nm(e.name)] || [];
      ps.forEach((p) => used.add(p));
      const ins = insIn(e, mo), exp = ins ? calc(e, rules).a : 0, ded = ps.reduce((a, p) => a + p.ded, 0), pw = ps.reduce((a, p) => Math.max(a, p.wage), 0), pcs = [...new Set(ps.map((p) => p.pc))], add = (t, m) => it.push({ t, e, ps, exp, ded, m, pcs, pw });
      if (ins) {
        n++;
        ex += exp;
        if (!ps.length) add("missing", "\u0645\u0624\u0645\u0646 \u0639\u0644\u064A\u0647 \u0648\u0644\u0645 \u064A\u0631\u062F \u0627\u0633\u0645\u0647 \u0641\u064A \u0623\u064A \u0643\u0634\u0641 \u0645\u0646 \u0627\u0644\u0643\u0634\u0648\u0641 \u0627\u0644\u0645\u0631\u0641\u0648\u0639\u0629");
        else if (!(ded > 0)) add("nod", "\u0645\u0648\u062C\u0648\u062F \u0641\u064A \u0627\u0644\u0643\u0634\u0648\u0641 \u0644\u0643\u0646 \u0644\u0645 \u064A\u064F\u062E\u0635\u0645 \u0644\u0647 \u062A\u0623\u0645\u064A\u0646");
        else if (ps.filter((p) => p.ded > 0).length > 1) add("dup", "\u062E\u0635\u0645 \u062A\u0623\u0645\u064A\u0646\u064A \u0645\u0643\u0631\u0631 \u0641\u064A \u0623\u0643\u062B\u0631 \u0645\u0646 \u0643\u0634\u0641");
        else if (Math.abs(ded - exp) > TOL) add("diff", ded > exp ? "\u0627\u0644\u062E\u0635\u0645 \u0641\u064A \u0627\u0644\u0643\u0634\u0641 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0627\u0644\u0645\u0633\u062A\u062D\u0642" : "\u0627\u0644\u062E\u0635\u0645 \u0641\u064A \u0627\u0644\u0643\u0634\u0641 \u0623\u0642\u0644 \u0645\u0646 \u0627\u0644\u0645\u0633\u062A\u062D\u0642");
        else if (pw > 0 && Math.abs(pw - e.wage) > TOL) add("wage", "\u0627\u0644\u0623\u062C\u0631 \u0641\u064A \u0627\u0644\u0643\u0634\u0641 \u064A\u062E\u062A\u0644\u0641 \u0639\u0646 \u0627\u0644\u0633\u062C\u0644");
        else add("ok", "\u0645\u0637\u0627\u0628\u0642");
      } else if (ded > 0) add("extra", "\u062E\u0635\u0645 \u062A\u0623\u0645\u064A\u0646\u064A \u0639\u0644\u0649 \u0645\u0648\u0638\u0641 \u063A\u064A\u0631 \u0645\u0624\u0645\u0646 \u0639\u0644\u064A\u0647 \u0641\u064A \u0647\u0630\u0627 \u0627\u0644\u0634\u0647\u0631");
    });
    rows.forEach((p) => {
      if (!used.has(p) && p.ded > 0) it.push({ t: "unk", e: null, ps: [p], exp: 0, ded: p.ded, m: "\u062E\u0635\u0645 \u062A\u0623\u0645\u064A\u0646\u064A \u0639\u0644\u0649 \u0627\u0633\u0645 \u063A\u064A\u0631 \u0645\u0633\u062C\u0644 \u0641\u064A \u0633\u062C\u0644\u0627\u062A \u0627\u0644\u0645\u0648\u0638\u0641\u064A\u0646", pcs: [p.pc], pw: p.wage });
    });
    return { it, bs, s: { n, exp: ex, ded: rows.reduce((a, p) => a + p.ded, 0) } };
  }
  function roundHalfUp(x) {
    const cleaned = Math.round(x * 1e9) / 1e9;
    return Math.floor(cleaned + 0.5);
  }
  function toPiasters(amountEGP) {
    return roundHalfUp((+amountEGP || 0) * 100);
  }
  function calcPiasters(e, rule) {
    const w = Math.min(Math.max(toPiasters(e.wage), rule.min_piasters), rule.max_piasters);
    const a = roundHalfUp(w * rule.emp_bp / 1e4);
    const b = roundHalfUp(w * rule.er_bp / 1e4);
    return { w, a, b };
  }
  function ruleAt(rules, date) {
    const open = (rules || []).filter(
      (r) => r.effective_from <= date && (r.effective_to === null || r.effective_to === void 0 || r.effective_to === "" || date < r.effective_to)
    );
    if (!open.length) return null;
    open.sort((a, b) => a.effective_from < b.effective_from ? 1 : a.effective_from > b.effective_from ? -1 : 0);
    return open[0];
  }
  function ruleFromCfg(cfg) {
    return {
      id: "seed",
      effective_from: "2000-01-01",
      effective_to: null,
      min_piasters: toPiasters(cfg.min),
      max_piasters: toPiasters(cfg.max),
      emp_bp: Math.round(cfg.emp * 100),
      er_bp: Math.round(cfg.er * 100),
      note: "\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0628\u0631\u0646\u0627\u0645\u062C \u0627\u0644\u062D\u0627\u0644\u064A\u0629",
      created_at_ms: null
    };
  }
  function validateRules(rules) {
    const problems = [];
    const rows = (rules || []).slice().sort((a, b) => a.effective_from < b.effective_from ? -1 : 1);
    const open = rows.filter((r) => r.effective_to === null || r.effective_to === void 0 || r.effective_to === "");
    if (open.length === 0) problems.push("\u0644\u0627 \u064A\u0648\u062C\u062F \u0635\u0641 \u0645\u0641\u062A\u0648\u062D (effective_to \u0641\u0627\u0631\u063A)");
    if (open.length > 1) problems.push(`\u064A\u0648\u062C\u062F ${open.length} \u0635\u0641\u0648\u0641 \u0645\u0641\u062A\u0648\u062D\u0629 \u0628\u062F\u0644 \u0648\u0627\u062D\u062F`);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.effective_to !== null && r.effective_to !== void 0 && r.effective_to !== "" && r.effective_to <= r.effective_from) {
        problems.push(`\u0635\u0641 ${r.id}: effective_to (${r.effective_to}) \u0644\u064A\u0633 \u0628\u0639\u062F effective_from (${r.effective_from})`);
      }
      if (i > 0) {
        const prev = rows[i - 1];
        const prevEnd = prev.effective_to === null || prev.effective_to === void 0 || prev.effective_to === "" ? null : prev.effective_to;
        if (prevEnd !== null && prevEnd > r.effective_from) problems.push(`\u062A\u062F\u0627\u062E\u0644 \u0628\u064A\u0646 ${prev.id} \u0648${r.id}`);
        if (prevEnd !== null && prevEnd < r.effective_from) problems.push(`\u0641\u062C\u0648\u0629 \u0628\u064A\u0646 ${prev.id} \u0648${r.id}`);
      }
    }
    return problems;
  }

  // src/audit.js
  function maskNid(nid) {
    const s = String(nid ?? "");
    if (s.length < 7) return s ? "***" : "";
    return `${s.slice(0, 3)}****${s.slice(-4)}`;
  }
  var SHA256_K = [
    1116352408,
    1899447441,
    3049323471,
    3921009573,
    961987163,
    1508970993,
    2453635748,
    2870763221,
    3624381080,
    310598401,
    607225278,
    1426881987,
    1925078388,
    2162078206,
    2614888103,
    3248222580,
    3835390401,
    4022224774,
    264347078,
    604807628,
    770255983,
    1249150122,
    1555081692,
    1996064986,
    2554220882,
    2821834349,
    2952996808,
    3210313671,
    3336571891,
    3584528711,
    113926993,
    338241895,
    666307205,
    773529912,
    1294757372,
    1396182291,
    1695183700,
    1986661051,
    2177026350,
    2456956037,
    2730485921,
    2820302411,
    3259730800,
    3345764771,
    3516065817,
    3600352804,
    4094571909,
    275423344,
    430227734,
    506948616,
    659060556,
    883997877,
    958139571,
    1322822218,
    1537002063,
    1747873779,
    1955562222,
    2024104815,
    2227730452,
    2361852424,
    2428436474,
    2756734187,
    3204031479,
    3329325298
  ];
  var rotr = (x, n) => x >>> n | x << 32 - n;
  function sha256Sync(input) {
    const data = new TextEncoder().encode(String(input ?? ""));
    const bitLen = data.length * 8;
    const paddedLen = data.length + 9 + 63 >> 6 << 6;
    const buf = new Uint8Array(paddedLen);
    buf.set(data);
    buf[data.length] = 128;
    const dv = new DataView(buf.buffer);
    dv.setUint32(paddedLen - 8, Math.floor(bitLen / 4294967296), false);
    dv.setUint32(paddedLen - 4, bitLen >>> 0, false);
    let h0 = 1779033703, h1 = 3144134277, h2 = 1013904242, h3 = 2773480762;
    let h4 = 1359893119, h5 = 2600822924, h6 = 528734635, h7 = 1541459225;
    const w = new Uint32Array(64);
    for (let off = 0; off < paddedLen; off += 64) {
      for (let t = 0; t < 16; t++) w[t] = dv.getUint32(off + t * 4, false);
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ w[t - 15] >>> 3;
        const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ w[t - 2] >>> 10;
        w[t] = w[t - 16] + s0 + w[t - 7] + s1 | 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let t = 0; t < 64; t++) {
        const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = e & f ^ ~e & g;
        const t1 = h + s1 + ch + SHA256_K[t] + w[t] | 0;
        const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const mj = a & b ^ a & c ^ b & c;
        const t2 = s0 + mj | 0;
        h = g;
        g = f;
        f = e;
        e = d + t1 | 0;
        d = c;
        c = b;
        b = a;
        a = t1 + t2 | 0;
      }
      h0 = h0 + a | 0;
      h1 = h1 + b | 0;
      h2 = h2 + c | 0;
      h3 = h3 + d | 0;
      h4 = h4 + e | 0;
      h5 = h5 + f | 0;
      h6 = h6 + g | 0;
      h7 = h7 + h | 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
  }
  function canonicalEntry(entry) {
    const { hash, ...rest } = entry;
    const sortDeep2 = (v) => {
      if (Array.isArray(v)) return v.map(sortDeep2);
      if (v !== null && typeof v === "object") {
        return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep2(v[k])]));
      }
      return v;
    };
    return JSON.stringify(sortDeep2(rest));
  }
  function auditHash(hashPrev, entry, hashFn) {
    return hashFn(`${hashPrev}
${canonicalEntry(entry)}`);
  }
  function appendAudit(entries, entry, hashFn) {
    const prev = entries.length ? entries[entries.length - 1].hash : "GENESIS";
    const full = { ...entry, hash_prev: prev };
    full.hash = auditHash(prev, full, hashFn);
    return full;
  }
  function verifyAuditChain(entries, hashFn) {
    const problems = [];
    let prev = "GENESIS";
    entries.forEach((e, i) => {
      if (e.hash_prev !== prev) problems.push(`[${i}] hash_prev \u0645\u0643\u0633\u0648\u0631: ${String(e.hash_prev).slice(0, 12)} \u0628\u062F\u0644 ${String(prev).slice(0, 12)}`);
      const recomputed = auditHash(e.hash_prev, e, hashFn);
      if (recomputed !== e.hash) problems.push(`[${i}] \u0627\u0644\u062A\u062C\u0632\u0626\u0629 \u0644\u0627 \u062A\u0637\u0627\u0628\u0642 \u0627\u0644\u0645\u062D\u062A\u0648\u0649 (\u0645\u062F\u062E\u0644 \u0645\u0639\u062F\u064E\u0651\u0644\u061F)`);
      prev = e.hash;
    });
    return { ok: problems.length === 0, problems };
  }

  // src/convert.js
  var str = (v) => v === null || v === void 0 || v === "" ? null : String(v);
  var num = (v) => {
    const n = +v;
    return Number.isFinite(n) ? n : 0;
  };
  var msOrNull = (v) => typeof v === "number" && Number.isFinite(v) ? v : null;
  var digitsOnly = (v) => String(v ?? "").replace(/\D/g, "");
  var trim = (v) => String(v ?? "").trim();
  function empToRow(e) {
    return {
      id: e.id,
      code: str(e.code),
      name: str(e.name) ?? "",
      job: str(e.job),
      company_id: str(e.cid),
      insno: str(e.insno),
      nid: str(e.nid),
      start_date: str(e.start),
      wage_piasters: toPiasters(e.wage),
      status: str(e.status) ?? "",
      end_date: str(e.end),
      req_in: str(e.reqIn),
      req_in_date: str(e.reqInDate),
      req_out: str(e.reqOut),
      req_out_date: str(e.reqOutDate),
      rtype: str(e.rtype),
      phone: str(e.phone),
      nat: str(e.nat),
      qual: str(e.qual),
      ptype: str(e.ptype),
      addr_b: str(e.addr_b),
      addr_d: str(e.addr_d),
      addr_g: str(e.addr_g),
      addr_s: str(e.addr_s),
      addr_v: str(e.addr_v),
      sector: str(e.sector),
      subcode: str(e.subcode),
      dep: str(e.dep),
      in_st: str(e.inSt),
      in_dt: str(e.inDt),
      in_note: str(e.inNote),
      out_st: str(e.outSt),
      out_dt: str(e.outDt),
      out_note: str(e.outNote),
      notes: str(e.notes),
      nid_exp: str(e.nidExp),
      deleted_at: null,
      version: 1,
      created_at_ms: null,
      updated_at_ms: msOrNull(e._u)
    };
  }
  function empFromRow(r) {
    const e = {
      id: r.id,
      code: r.code ?? "",
      name: r.name ?? "",
      job: r.job ?? "",
      cid: r.company_id ?? "",
      insno: r.insno ?? "",
      nid: r.nid ?? "",
      start: r.start_date ?? "",
      wage: (r.wage_piasters ?? 0) / 100,
      status: r.status ?? "",
      end: r.end_date ?? "",
      reqIn: r.req_in ?? "",
      reqInDate: r.req_in_date ?? "",
      reqOut: r.req_out ?? "",
      reqOutDate: r.req_out_date ?? "",
      rtype: r.rtype ?? "",
      phone: r.phone ?? "",
      nat: r.nat ?? "",
      qual: r.qual ?? "",
      ptype: r.ptype ?? "",
      addr_b: r.addr_b ?? "",
      addr_d: r.addr_d ?? "",
      addr_g: r.addr_g ?? "",
      addr_s: r.addr_s ?? "",
      addr_v: r.addr_v ?? "",
      sector: r.sector ?? "",
      subcode: r.subcode ?? "",
      dep: r.dep ?? "",
      inSt: r.in_st ?? "",
      inDt: r.in_dt ?? "",
      inNote: r.in_note ?? "",
      outSt: r.out_st ?? "",
      outDt: r.out_dt ?? "",
      outNote: r.out_note ?? "",
      notes: r.notes ?? "",
      nidExp: r.nid_exp ?? ""
    };
    if (r.updated_at_ms !== null && r.updated_at_ms !== void 0) e._u = r.updated_at_ms;
    return e;
  }
  function toRows(S, extra = {}) {
    const companies = (S.companies || []).map((c) => ({
      id: c.id,
      name: str(c.name) ?? "",
      // الموجة 2ب (هجرة 0001): حقول الشركة الإضافية — موجودة في البيانات
      // الحية كلها (قراءة aman-read 2026-11-30).
      no: str(c.no),
      sector: str(c.sector),
      addr: str(c.addr),
      deleted_at: null,
      version: 1,
      created_at_ms: null,
      updated_at_ms: msOrNull(c._u)
    }));
    const employees = [];
    const employee_moves = [];
    (S.emps || []).forEach((e) => {
      employees.push(empToRow(e));
      (e.moves || []).forEach((mv, i) => {
        employee_moves.push({
          id: mv.id ?? `${e.id}:m${i}`,
          employee_id: e.id,
          from_company_id: str(mv.from),
          to_company_id: str(mv.to),
          from_name: str(mv.fromName),
          to_name: str(mv.toName),
          move_date: str(mv.date) ?? "",
          note: str(mv.note),
          by_user: str(mv.u),
          created_at_ms: msOrNull(mv.t)
        });
      });
    });
    const entry_requests = (S.reqs || []).map((q) => ({
      id: q.id,
      name: str(q.name) ?? "",
      code: str(q.code),
      job: str(q.job),
      hdate: str(q.hdate),
      cname: str(q.cname),
      company_id: str(q.cid),
      status: str(q.status) ?? "",
      deleted_at: null,
      version: 1,
      created_at_ms: null,
      updated_at_ms: null
    }));
    const payroll_runs = [];
    const payroll_items = [];
    (S.pay || []).forEach((b) => {
      const kept = (b.rows || []).filter((p) => trim(p.nid) || trim(p.code) || trim(p.name));
      payroll_runs.push({
        id: b.id,
        month: str(b.month) ?? "",
        file_name: str(b.file),
        label: str(b.lbl),
        company_id: str(b.cid),
        uploaded_at_ms: null,
        row_count: kept.length,
        deleted_at: null,
        version: 1
      });
      kept.forEach((p, i) => {
        payroll_items.push({
          id: `${b.id}:r${i}`,
          run_id: b.id,
          nid: digitsOnly(p.nid) || null,
          code: trim(p.code) || null,
          name: trim(p.name) || null,
          wage_piasters: p.wage === null || p.wage === void 0 || p.wage === "" ? null : toPiasters(p.wage),
          ded_piasters: toPiasters(p.ded),
          deleted_at: null,
          version: 1
        });
      });
    });
    const tasks = (S.tasks || []).map((x) => ({
      id: x.id,
      title: str(x.title) ?? "",
      notes: str(x.notes),
      due_date: str(x.due),
      time: str(x.time),
      priority: str(x.pri),
      rem: str(x.rem),
      rep: str(x.rep),
      done: x.done ? 1 : 0,
      deleted_at: null,
      version: 1,
      created_at_ms: null,
      updated_at_ms: null
    }));
    const vehicles = (S.cars || []).map((c) => ({
      id: c.id,
      plate: str(c.plate) ?? "",
      type: str(c.type),
      model: str(c.model),
      color: str(c.color),
      owner: str(c.owner),
      chassis: str(c.chassis),
      lic_no: str(c.licNo),
      lic_issue: str(c.licIssue),
      licence_exp: str(c.licExp),
      insurance_exp: str(c.insExp),
      inspection_exp: str(c.inspExp),
      office: str(c.office),
      notes: str(c.notes),
      deleted_at: null,
      version: 1,
      created_at_ms: null,
      updated_at_ms: null
    }));
    const insurance_rules = [ruleFromCfg(S.cfg || {})];
    const users = (extra.users || []).map((u) => ({
      id: u.u,
      username: u.u,
      name: str(u.name),
      salt: str(u.salt) ?? "",
      hash: str(u.hash) ?? "",
      role: str(u.role) ?? "\u0645\u062F\u064A\u0631",
      status: "active",
      created_at_ms: msOrNull(u.at),
      updated_at_ms: msOrNull(u.at)
    }));
    return { companies, employees, employee_moves, entry_requests, payroll_runs, payroll_items, tasks, vehicles, insurance_rules, users };
  }
  function softDelete(rows, table, id, ts) {
    const list = rows[table] || [];
    const row = list.find((r) => r.id === id);
    if (!row) return false;
    row.deleted_at = typeof ts === "number" ? ts : Date.now();
    return true;
  }
  function restoreRow(rows, table, id) {
    const list = rows[table] || [];
    const row = list.find((r) => r.id === id);
    if (!row) return false;
    row.deleted_at = null;
    return true;
  }
  function visibleRows(rows, table) {
    return (rows[table] || []).filter((r) => r.deleted_at === null || r.deleted_at === void 0);
  }
  function toJSON(rows) {
    const live = (list) => (list || []).filter((r) => r.deleted_at === null || r.deleted_at === void 0);
    const deletedEmps = new Set((rows.employees || []).filter((r) => r.deleted_at !== null && r.deleted_at !== void 0).map((r) => r.id));
    const deletedRuns = new Set((rows.payroll_runs || []).filter((r) => r.deleted_at !== null && r.deleted_at !== void 0).map((r) => r.id));
    const byRun = /* @__PURE__ */ new Map();
    for (const it of live(rows.payroll_items || [])) {
      if (deletedRuns.has(it.run_id)) continue;
      if (!byRun.has(it.run_id)) byRun.set(it.run_id, []);
      byRun.get(it.run_id).push(it);
    }
    const movesByEmp = /* @__PURE__ */ new Map();
    for (const mv of live(rows.employee_moves || [])) {
      if (deletedEmps.has(mv.employee_id)) continue;
      if (!movesByEmp.has(mv.employee_id)) movesByEmp.set(mv.employee_id, []);
      movesByEmp.get(mv.employee_id).push(mv);
    }
    const emps = live(rows.employees || []).map((r) => {
      const e = empFromRow(r);
      const mvs = movesByEmp.get(r.id) || [];
      if (mvs.length) {
        e.moves = mvs.map((mv) => ({
          id: mv.id,
          t: mv.created_at_ms,
          date: mv.move_date ?? "",
          from: mv.from_company_id ?? "",
          to: mv.to_company_id ?? "",
          fromName: mv.from_name ?? "",
          toName: mv.to_name ?? "",
          note: mv.note ?? "",
          u: mv.by_user ?? ""
        }));
      }
      return e;
    });
    const open = (rows.insurance_rules || []).find((r) => r.effective_to === null || r.effective_to === void 0 || r.effective_to === "");
    const cfg = open ? { emp: open.emp_bp / 100, er: open.er_bp / 100, min: open.min_piasters / 100, max: open.max_piasters / 100 } : { emp: 11, er: 18.75, min: 2700, max: 16700 };
    return {
      cfg,
      companies: live(rows.companies || []).map((c) => ({ id: c.id, name: c.name ?? "", no: c.no ?? "", sector: c.sector ?? "", addr: c.addr ?? "" })),
      emps,
      reqs: live(rows.entry_requests || []).map((q) => ({
        id: q.id,
        name: q.name ?? "",
        code: q.code ?? "",
        job: q.job ?? "",
        hdate: q.hdate ?? "",
        cname: q.cname ?? "",
        cid: q.company_id ?? "",
        status: q.status ?? ""
      })),
      pay: live(rows.payroll_runs || []).map((b) => ({
        id: b.id,
        month: b.month ?? "",
        file: b.file_name ?? "",
        lbl: b.label ?? "",
        cid: b.company_id ?? "",
        rows: (byRun.get(b.id) || []).map((p) => ({
          nid: p.nid ?? "",
          code: p.code ?? "",
          name: p.name ?? "",
          wage: p.wage_piasters === null || p.wage_piasters === void 0 ? "" : p.wage_piasters / 100,
          ded: (p.ded_piasters ?? 0) / 100
        }))
      })),
      tasks: live(rows.tasks || []).map((x) => ({
        id: x.id,
        title: x.title ?? "",
        notes: x.notes ?? "",
        due: x.due_date ?? "",
        time: x.time ?? "",
        pri: x.priority ?? "",
        rem: x.rem ?? "",
        rep: x.rep ?? "",
        done: !!x.done
      })),
      cars: live(rows.vehicles || []).map((c) => ({
        id: c.id,
        plate: c.plate ?? "",
        type: c.type ?? "",
        model: c.model ?? "",
        color: c.color ?? "",
        owner: c.owner ?? "",
        chassis: c.chassis ?? "",
        licNo: c.lic_no ?? "",
        licIssue: c.lic_issue ?? "",
        licExp: c.licence_exp ?? "",
        insExp: c.insurance_exp ?? "",
        inspExp: c.inspection_exp ?? "",
        office: c.office ?? "",
        notes: c.notes ?? ""
      })),
      log: []
    };
  }
  function normalizeS(S, extra = {}) {
    const out = JSON.parse(JSON.stringify(S));
    delete out.app;
    delete out.fm;
    out.companies = (out.companies || []).map((c) => ({ id: c.id, name: c.name ?? "", no: c.no ?? "", sector: c.sector ?? "", addr: c.addr ?? "" }));
    out.emps = (out.emps || []).map((e) => {
      const n = { id: e.id };
      for (const k of EMP_STR) n[k] = e[k] === null || e[k] === void 0 ? "" : String(e[k]);
      n.wage = num(e.wage);
      if (e._u !== void 0 && e._u !== null) n._u = e._u;
      if (Array.isArray(e.moves) && e.moves.length) {
        n.moves = e.moves.map((mv) => ({
          id: mv.id ?? "",
          t: mv.t ?? null,
          date: mv.date ?? "",
          from: mv.from ?? "",
          to: mv.to ?? "",
          fromName: mv.fromName ?? "",
          toName: mv.toName ?? "",
          note: mv.note ?? "",
          u: mv.u ?? ""
        }));
      }
      return n;
    });
    out.reqs = (out.reqs || []).map((q) => ({
      id: q.id,
      name: q.name ?? "",
      code: q.code ?? "",
      job: q.job ?? "",
      hdate: q.hdate ?? "",
      cname: q.cname ?? "",
      cid: q.cid ?? "",
      status: q.status ?? ""
    }));
    out.pay = (out.pay || []).map((b) => ({
      id: b.id,
      month: b.month ?? "",
      file: b.file ?? "",
      lbl: b.lbl ?? "",
      cid: b.cid ?? "",
      rows: (b.rows || []).filter((p) => trim(p.nid) || trim(p.code) || trim(p.name)).map((p) => ({
        nid: digitsOnly(p.nid) || "",
        code: trim(p.code) || "",
        name: trim(p.name) || "",
        wage: p.wage === null || p.wage === void 0 || p.wage === "" ? "" : num(p.wage),
        ded: num(p.ded)
      }))
    }));
    out.tasks = (out.tasks || []).map((x) => ({
      id: x.id,
      title: x.title ?? "",
      notes: x.notes ?? "",
      due: x.due ?? "",
      time: x.time ?? "",
      pri: x.pri ?? "",
      rem: x.rem ?? "",
      rep: x.rep ?? "",
      done: !!x.done
    }));
    out.cars = (out.cars || []).map((c) => ({
      id: c.id,
      plate: c.plate ?? "",
      type: c.type ?? "",
      model: c.model ?? "",
      color: c.color ?? "",
      owner: c.owner ?? "",
      chassis: c.chassis ?? "",
      licNo: c.licNo ?? "",
      licIssue: c.licIssue ?? "",
      licExp: c.licExp ?? "",
      insExp: c.insExp ?? "",
      inspExp: c.inspExp ?? "",
      office: c.office ?? "",
      notes: c.notes ?? ""
    }));
    out.cfg = { emp: num(out.cfg?.emp), er: num(out.cfg?.er), min: num(out.cfg?.min), max: num(out.cfg?.max) };
    delete out.log;
    return out;
  }
  var MONEY_KEYS = /* @__PURE__ */ new Set(["wage", "ded"]);
  var EMP_STR = [
    "code",
    "name",
    "job",
    "cid",
    "insno",
    "nid",
    "start",
    "status",
    "end",
    "reqIn",
    "reqInDate",
    "reqOut",
    "reqOutDate",
    "rtype",
    "phone",
    "nat",
    "qual",
    "ptype",
    "addr_b",
    "addr_d",
    "addr_g",
    "addr_s",
    "addr_v",
    "sector",
    "subcode",
    "dep",
    "inSt",
    "inDt",
    "inNote",
    "outSt",
    "outDt",
    "outNote",
    "notes",
    "nidExp"
  ];
  function deepEq(a, b, path, problems) {
    if (typeof a === "number" && typeof b === "number") {
      const key = path.split(".").pop();
      const tol = MONEY_KEYS.has(key) ? 0.01 : 0;
      if (Math.abs(a - b) > tol) problems.push(`${path}: ${a} \u0628\u062F\u0644 ${b}`);
      return;
    }
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
        problems.push(`${path}: \u0627\u0644\u0637\u0648\u0644 ${Array.isArray(a) ? a.length : typeof a} \u0628\u062F\u0644 ${Array.isArray(b) ? b.length : typeof b}`);
        return;
      }
      a.forEach((v, i) => deepEq(v, b[i], `${path}[${i}]`, problems));
      return;
    }
    if (a !== null && typeof a === "object" && b !== null && typeof b === "object") {
      const keys = /* @__PURE__ */ new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) deepEq(a[k], b[k], path ? `${path}.${k}` : k, problems);
      return;
    }
    if (a !== b) problems.push(`${path}: ${JSON.stringify(a)} \u0628\u062F\u0644 ${JSON.stringify(b)}`);
  }
  function verify(S, rows, extra = {}) {
    const problems = [];
    const counts = {
      companies: [(S.companies || []).length, (rows.companies || []).length],
      emps: [(S.emps || []).length, (rows.employees || []).length],
      moves: [(S.emps || []).reduce((n, e) => n + (e.moves || []).length, 0), (rows.employee_moves || []).length],
      reqs: [(S.reqs || []).length, (rows.entry_requests || []).length],
      pay: [(S.pay || []).length, (rows.payroll_runs || []).length],
      items: [
        (S.pay || []).reduce((n, b) => n + (b.rows || []).filter((p) => trim(p.nid) || trim(p.code) || trim(p.name)).length, 0),
        (rows.payroll_items || []).length
      ],
      tasks: [(S.tasks || []).length, (rows.tasks || []).length],
      cars: [(S.cars || []).length, (rows.vehicles || []).length]
    };
    for (const [k, [a, b]] of Object.entries(counts)) {
      if (a !== b) problems.push(`\u0639\u062F\u062F ${k}: ${a} \u0628\u062F\u0644 ${b}`);
    }
    const rebuilt = toJSON(rows);
    const normOrig = normalizeS(S, extra);
    const normRebuilt = normalizeS(rebuilt, extra);
    deepEq(normRebuilt, normOrig, "", problems);
    return { ok: problems.length === 0, counts, problems: problems.slice(0, 20) };
  }
  var LIVE_TABLES = [
    ["employees", "emps"],
    ["companies", "companies"],
    ["entry_requests", "reqs"],
    ["payroll_runs", "pay"],
    ["tasks", "tasks"],
    ["vehicles", "cars"]
  ];
  function verifyLive(S, rows, extra = {}) {
    const problems = [];
    const visible = {};
    for (const [k, v] of Object.entries(rows || {})) {
      visible[k] = (v || []).filter((r) => r.deleted_at === null || r.deleted_at === void 0);
    }
    const base = verify(S, visible, extra);
    problems.push(...base.problems);
    for (const [table, sKey] of LIVE_TABLES) {
      const liveIds = new Set((S[sKey] || []).map((x) => x.id));
      for (const r of rows[table] || []) {
        if (r.deleted_at !== null && r.deleted_at !== void 0 && liveIds.has(r.id)) {
          problems.push(`${table} ${r.id}: \u0645\u062D\u0630\u0648\u0641 \u0646\u0627\u0639\u0645\u064B\u0627 \u0641\u064A \u0627\u0644\u0645\u0631\u0622\u0629 \u0644\u0643\u0646\u0647 \u062D\u0627\u0636\u0631 \u0641\u064A S \u0627\u0644\u062D\u064A`);
        }
      }
    }
    for (const [table, list] of Object.entries(rows || {})) {
      for (const r of list || []) {
        if (r.version !== void 0 && (!Number.isInteger(r.version) || r.version < 1)) {
          problems.push(`${table} ${r.id}: version \u063A\u064A\u0631 \u0635\u0627\u0644\u062D (${r.version})`);
        }
      }
    }
    return { ok: problems.length === 0, counts: base.counts, problems: problems.slice(0, 20) };
  }
  var ACTION_MAP = {
    "\u0625\u0636\u0627\u0641\u0629 \u0645\u0633\u062A\u062E\u062F\u0645": "users.create",
    "\u0625\u0639\u0627\u062F\u0629 \u062A\u0639\u064A\u064A\u0646": "auth.pin_reset",
    "\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u0637\u0644\u0628\u0627\u062A \u062F\u062E\u0648\u0644 \u0645\u0646 Excel": "requests.import",
    "\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u0645\u0648\u0638\u0641\u064A\u0646 \u0645\u0646 Excel": "employees.import",
    "\u0627\u0646\u062A\u0647\u0627\u0621 \u0627\u0644\u062C\u0644\u0633\u0629": "auth.session_expired",
    "\u0645\u0647\u0645\u0629 \u062C\u062F\u064A\u062F\u0629": "tasks.create",
    "\u0645\u0647\u0645\u0629 \u0645\u0642\u062A\u0631\u062D\u0629": "tasks.create",
    "\u0639\u0631\u0636 \u062A\u0642\u0631\u064A\u0631 \u0641\u064A \u0646\u0627\u0641\u0630\u0629": "report.view",
    "\u0637\u0628\u0627\u0639\u0629 \u062A\u0642\u0631\u064A\u0631": "report.print",
    "\u0635\u0648\u0631\u0629 \u0633\u064A\u0627\u0631\u0629": "vehicles.photo",
    "\u0631\u0641\u0639 \u0645\u0633\u062A\u0646\u062F\u0627\u062A": "employees.docs_upload",
    "\u0631\u0641\u0639 \u0645\u0633\u062A\u0646\u062F \u0633\u064A\u0627\u0631\u0629": "vehicles.docs_upload",
    "\u0631\u0641\u0639 \u0643\u0634\u0641 \u0645\u0631\u062A\u0628\u0627\u062A": "payroll.import",
    "\u0631\u0641\u0636 \u062A\u0633\u062C\u064A\u0644 \u0645\u0633\u062A\u062E\u062F\u0645 \u062C\u062F\u064A\u062F": "auth.register_rejected",
    "\u062D\u0641\u0638 \u062A\u0642\u0631\u064A\u0631 HTML": "report.save",
    "\u062D\u0630\u0641 \u0645\u0648\u0638\u0641": "employee.delete",
    "\u062D\u0630\u0641 \u0645\u0633\u062A\u062E\u062F\u0645": "users.delete",
    "\u062D\u0630\u0641 \u0643\u0644 \u0627\u0644\u0645\u0648\u0638\u0641\u064A\u0646": "employees.delete_all",
    "\u062D\u0630\u0641 \u0634\u0631\u0643\u0629": "company.delete",
    "\u062A\u063A\u064A\u064A\u0631 \u062D\u0627\u0644\u0629 \u0637\u0644\u0628 \u062F\u062E\u0648\u0644": "requests.set_status",
    "\u062A\u063A\u064A\u064A\u0631 \u0627\u0644\u0631\u0642\u0645 \u0627\u0644\u0633\u0631\u064A": "auth.password_change",
    "\u062A\u0639\u064A\u064A\u0646 \u062D\u0627\u0644\u0629 \u0627\u0644\u062A\u0623\u0643\u064A\u062F \u062C\u0645\u0627\u0639\u064A\u064B\u0627": "employees.confirm_bulk",
    "\u062A\u0639\u062F\u064A\u0644 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A": "rules.update",
    "\u062A\u0635\u062F\u064A\u0631 Excel": "export.xlsx",
    "\u062A\u0633\u062C\u064A\u0644 \u0645\u0648\u0638\u0641 \u0645\u0646 \u0637\u0644\u0628 \u062F\u062E\u0648\u0644": "employees.create_from_request",
    "\u062A\u0633\u062C\u064A\u0644 \u0645\u0648\u0638\u0641 \u0645\u0646 \u0627\u0633\u062A\u0645\u0627\u0631\u0629 \u062F\u062E\u0648\u0644": "employees.create",
    "\u062A\u0633\u062C\u064A\u0644 \u0645\u0633\u062A\u062E\u062F\u0645 \u062C\u062F\u064A\u062F": "users.create",
    "\u062A\u0633\u062C\u064A\u0644 \u062F\u062E\u0648\u0644": "auth.login",
    "\u062A\u0633\u062C\u064A\u0644 \u062E\u0631\u0648\u062C \u0645\u0646 \u0627\u0633\u062A\u0645\u0627\u0631\u0629 \u0627\u0646\u062A\u0647\u0627\u0621 \u0627\u0634\u062A\u0631\u0627\u0643": "employees.resign",
    "\u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062E\u0631\u0648\u062C": "auth.logout",
    "\u062A\u0631\u0642\u064A\u0629 \u062A\u062C\u0632\u0626\u0629 \u0643\u0644\u0645\u0629 \u0627\u0644\u0633\u0631": "auth.hash_upgrade",
    "\u062A\u062D\u062F\u064A\u062B \u062D\u0627\u0644\u0629 \u0631\u0633\u0627\u0644\u0629 \u0627\u0644\u062A\u0623\u0643\u064A\u062F": "employees.confirm_update",
    "\u062A\u062B\u0628\u064A\u062A \u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0645\u0644\u0641\u0627\u062A": "settings.pin_files",
    "\u0625\u0644\u063A\u0627\u0621 \u062A\u062B\u0628\u064A\u062A \u0623\u0631\u0642\u0627\u0645 \u0627\u0644\u0645\u0644\u0641\u0627\u062A": "settings.unpin_files",
    "\u0642\u0641\u0644 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644": "auth.login_lockout",
    "\u0641\u0634\u0644 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644": "auth.login_failed",
    "\u0637\u0628\u0627\u0639\u0629 \u0648\u0631\u0642\u0629 \u0627\u062E\u062A\u0628\u0627\u0631": "forms.print_test",
    "\u0637\u0628\u0627\u0639\u0629 \u0627\u0633\u062A\u0645\u0627\u0631\u0629": "forms.print",
    "\u0625\u0636\u0627\u0641\u0629 \u0633\u064A\u0627\u0631\u0629": "vehicles.create",
    "\u062A\u0639\u062F\u064A\u0644 \u0633\u064A\u0627\u0631\u0629": "vehicles.update",
    "\u0625\u0636\u0627\u0641\u0629 \u0634\u0631\u0643\u0629": "companies.create",
    "\u062A\u0639\u062F\u064A\u0644 \u0634\u0631\u0643\u0629": "companies.update",
    "\u0637\u0644\u0628 \u062F\u062E\u0648\u0644 \u062C\u062F\u064A\u062F": "requests.create",
    "\u062A\u0639\u062F\u064A\u0644 \u0637\u0644\u0628 \u062F\u062E\u0648\u0644": "requests.update",
    "\u062A\u0639\u062F\u064A\u0644 \u0645\u0647\u0645\u0629": "tasks.update",
    "\u062A\u0639\u062F\u064A\u0644 \u0645\u0648\u0638\u0641": "employee.update",
    "\u0625\u0636\u0627\u0641\u0629 \u0645\u0648\u0638\u0641": "employees.create",
    // الموجة 2ب: إجراءات جديدة من طبقة الكتابة نفسها (لا وجود لها في lg القديم).
    "\u0627\u0646\u062D\u0631\u0627\u0641 \u0627\u0644\u0645\u0631\u0622\u0629": "mirror.drift"
  };
  var ACTION_PREFIXES = [
    ["\u062A\u062C\u062F\u064A\u062F ", "vehicles.renew"],
    ["\u062A\u062D\u062F\u064A\u062B ", "requests.bulk_update"],
    ["\u062A\u0633\u062C\u064A\u0644 ", "employees.resign"]
  ];
  function mapAction(a) {
    const s = String(a ?? "");
    if (ACTION_MAP[s]) return ACTION_MAP[s];
    for (const [prefix, action] of ACTION_PREFIXES) {
      if (s.startsWith(prefix)) return action;
    }
    return `legacy.${s}`;
  }
  var DENIED_ACTIONS = /* @__PURE__ */ new Set(["auth.register_rejected", "auth.login_lockout", "auth.login_failed"]);
  function inferEntityType(action) {
    if (action.startsWith("employee.")) return "employee";
    if (action.startsWith("employees.")) return "employee";
    if (action.startsWith("company.") || action.startsWith("companies.")) return "company";
    if (action.startsWith("requests.")) return "entry_request";
    if (action.startsWith("payroll.")) return "payroll_run";
    if (action.startsWith("tasks.")) return "task";
    if (action.startsWith("vehicles.")) return "vehicle";
    if (action.startsWith("users.")) return "user";
    if (action.startsWith("auth.")) return "user";
    if (action.startsWith("rules.")) return "insurance_rule";
    return null;
  }
  function maskNidInText(d) {
    return String(d ?? "").replace(/\d{14}/g, (m) => maskNid(m));
  }
  function buildAuditEntry(action, detail, eid, actor = {}, opts = {}) {
    const mapped = mapAction(action);
    return {
      id: typeof opts.idFn === "function" ? opts.idFn() : `audit-${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
      ts: typeof opts.ts === "number" ? opts.ts : Date.now(),
      actor_u: actor.u ?? "",
      actor_name: actor.name ?? "",
      actor_role: actor.role ?? "\u0645\u062F\u064A\u0631",
      device: opts.device || "",
      action: mapped,
      entity_type: inferEntityType(mapped),
      entity_id: eid ?? null,
      company_id: opts.companyId ?? null,
      before: opts.before ?? null,
      after: opts.after ?? null,
      meta: { d: maskNidInText(detail ?? "") },
      result: DENIED_ACTIONS.has(mapped) ? "denied" : "ok"
    };
  }
  function convertLog(logEntries, opts = {}) {
    const hashFn = opts.hashFn;
    if (typeof hashFn !== "function") throw new Error("convertLog: \u064A\u0644\u0632\u0645 hashFn (sha256Sync \u0641\u064A \u0627\u0644\u0645\u062A\u0635\u0641\u062D\u060C node:crypto \u0641\u064A \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631)");
    let n = 0;
    const idFn = opts.idFn || (() => `log-${++n}`);
    const device = opts.device || "";
    const ordered = [...logEntries || []].reverse();
    const rows = [];
    for (const e of ordered) {
      const entry = buildAuditEntry(e.a, e.d, e.eid, { u: "", name: e.u ?? "", role: "\u0645\u062F\u064A\u0631" }, {
        idFn,
        device,
        ts: typeof e.t === "number" ? e.t : 0
      });
      rows.push(appendAudit(rows, entry, hashFn));
    }
    return {
      rows,
      genesis: {
        migrated: rows.length,
        truncated_before: rows.length ? rows[0].ts : null
      }
    };
  }
  var EXCLUDED_FROM_VERIFY = {
    top: ["app", "fm"],
    "tasks[]": ["nf", "sn", "doneAt"],
    "emps[]": ["docs"]
  };
  function inventoryS(S) {
    const topKeys = Object.keys(S || {});
    const fields = {};
    for (const [k, v] of Object.entries(S || {})) {
      if (Array.isArray(v)) {
        const set = /* @__PURE__ */ new Set();
        v.forEach((it) => {
          if (it && typeof it === "object") Object.keys(it).forEach((f) => set.add(f));
        });
        fields[k] = [...set].sort();
      } else if (v && typeof v === "object") {
        fields[k] = Object.keys(v).sort();
      } else {
        fields[k] = ["<scalar>"];
      }
    }
    const logActions = [...new Set((S.log || []).map((e) => e.a))].sort();
    return { topKeys, fields, logActions };
  }

  // src/mirror.js
  var MIRROR_GROUPS = [
    "companies",
    "employees",
    "employee_moves",
    "entry_requests",
    "payroll_runs",
    "payroll_items",
    "tasks",
    "vehicles",
    "insurance_rules",
    "users"
  ];
  var INSERT_ORDER = [
    "companies",
    "employees",
    "employee_moves",
    "entry_requests",
    "payroll_runs",
    "payroll_items",
    "tasks",
    "vehicles",
    "insurance_rules",
    "users"
  ];
  var LATEST_MIGRATION_TAG = "0003";
  var DRIFT_LIMIT = 3;
  var sortDeep = (v) => {
    if (Array.isArray(v)) return v.map(sortDeep);
    if (v !== null && typeof v === "object") {
      return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])]));
    }
    return v;
  };
  function canonicalRowsHash(rows, hashFn) {
    const sorted = [...rows || []].sort((a, b) => String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);
    return hashFn(JSON.stringify(sortDeep(sorted)));
  }
  function splitStatements(sqlText) {
    return String(sqlText || "").split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
  }
  function createMirror(opts = {}) {
    const { SQL, migrations = [], hashFn, now, onEvent } = opts;
    if (!SQL) throw new Error("createMirror: \u064A\u0644\u0632\u0645 \u0643\u0627\u0626\u0646 sql.js (SQL)");
    if (typeof hashFn !== "function") throw new Error("createMirror: \u064A\u0644\u0632\u0645 hashFn (sha256Sync \u0641\u064A \u0627\u0644\u0645\u062A\u0635\u0641\u062D\u060C node:crypto \u0641\u064A \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631)");
    const stamp = typeof now === "function" ? now : () => Date.now();
    const emit = typeof onEvent === "function" ? onEvent : () => {
    };
    const device = opts.device || "";
    let db = null;
    let meta = /* @__PURE__ */ new Map();
    let enabled = true;
    let opened = false;
    let lastAuditHash = "GENESIS";
    let staged = [];
    let drift = { count: 0, lastAt: null, lastReason: "", lastGroup: "", consecutive: {} };
    function execStatements(sqlText) {
      for (const st of splitStatements(sqlText)) db.exec(st);
    }
    function readMeta() {
      meta = /* @__PURE__ */ new Map();
      try {
        const res = db.exec("SELECT key, value FROM app_meta");
        if (res.length) {
          for (const [k, v] of res[0].values) meta.set(k, v);
        }
      } catch {
      }
      return meta;
    }
    function setMeta(k, v) {
      db.run("INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [k, String(v)]);
      meta.set(k, String(v));
    }
    function getMeta(k) {
      return meta.has(k) ? meta.get(k) : null;
    }
    function insertRows(table, rows) {
      if (!rows.length) return;
      const cols = Object.keys(rows[0]);
      const stmt = db.prepare(`INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`);
      try {
        for (const row of rows) {
          stmt.bind(cols.map((c) => {
            const v = row[c];
            if (v === null || v === void 0) return null;
            if (typeof v === "object") return JSON.stringify(v);
            return v;
          }));
          stmt.step();
          stmt.reset();
        }
      } finally {
        stmt.free();
      }
    }
    function readRows(table) {
      const res = db.exec(`SELECT * FROM "${table}"`);
      if (!res.length) return [];
      const { columns, values } = res[0];
      return values.map((vals) => {
        const row = {};
        columns.forEach((c, i) => {
          row[c] = vals[i];
        });
        if (table === "audit_log") {
          for (const k of ["before", "after", "meta"]) {
            if (typeof row[k] === "string" && row[k]) {
              try {
                row[k] = JSON.parse(row[k]);
              } catch {
              }
            }
          }
        }
        return row;
      });
    }
    function readAllRows() {
      const out = {};
      for (const g of MIRROR_GROUPS) out[g] = readRows(g);
      return out;
    }
    function fkViolations() {
      try {
        const res = db.exec("PRAGMA foreign_key_check");
        if (!res.length) return [];
        return res[0].values.map((v) => `${v[0]}.${v[2] ?? ""} \u2190 \u0635\u0641 \u0645\u0641\u0642\u0648\u062F \u0641\u064A ${v[3] ?? ""}`);
      } catch {
        return [];
      }
    }
    function tx(fn) {
      db.exec("BEGIN");
      try {
        const r = fn();
        db.exec("COMMIT");
        return r;
      } catch (e) {
        try {
          db.exec("ROLLBACK");
        } catch {
        }
        throw e;
      }
    }
    function applyMigrations(fromIdx) {
      tx(() => {
        db.exec("PRAGMA foreign_keys = OFF");
        try {
          for (let i = fromIdx; i < migrations.length; i++) execStatements(migrations[i].sql);
        } finally {
          db.exec("PRAGMA foreign_keys = ON");
        }
      });
      setMeta("schema_version", migrations[migrations.length - 1].tag);
    }
    function open(bytes) {
      db = bytes && bytes.length ? new SQL.Database(new Uint8Array(bytes)) : new SQL.Database();
      db.exec("PRAGMA foreign_keys = ON");
      readMeta();
      const current = getMeta("schema_version");
      if (current === null) {
        applyMigrations(0);
      } else {
        const idx = migrations.findIndex((m) => m.tag === current);
        if (idx === -1) {
          enabled = false;
          emit({ type: "schema_newer", version: current });
        } else if (idx < migrations.length - 1) {
          applyMigrations(idx + 1);
        }
      }
      readMeta();
      try {
        const rows = readRows("audit_log");
        if (rows.length) lastAuditHash = rows[rows.length - 1].hash;
      } catch {
      }
      opened = true;
      return { ok: true, schemaVersion: getMeta("schema_version"), enabled };
    }
    function applyRulesGroup(seedRow, today) {
      const openRows = readRows("insurance_rules").filter((r) => r.effective_to === null || r.effective_to === void 0 || r.effective_to === "");
      if (!openRows.length) {
        insertRows("insurance_rules", [seedRow]);
        return "inserted";
      }
      const open2 = openRows[0];
      const same = open2.min_piasters === seedRow.min_piasters && open2.max_piasters === seedRow.max_piasters && open2.emp_bp === seedRow.emp_bp && open2.er_bp === seedRow.er_bp;
      if (same) return "unchanged";
      db.run("UPDATE insurance_rules SET effective_to = ?, version = version + 1 WHERE id = ?", [today, open2.id]);
      const next = { ...seedRow, id: `seed-${stamp()}`, effective_from: today, created_at_ms: stamp() };
      insertRows("insurance_rules", [next]);
      return "rotated";
    }
    function rowContentKey(row) {
      const { id, version, deleted_at, created_at_ms, ...rest } = row;
      return JSON.stringify(sortDeep(rest));
    }
    function upsertRow(table, row) {
      const cols = Object.keys(row);
      const sets = cols.filter((c) => c !== "id" && c !== "version" && c !== "deleted_at").map((c) => `"${c}"=excluded."${c}"`).join(", ");
      const sql = `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(", ")}) VALUES (${cols.map(() => "?").join(", ")}) ON CONFLICT(id) DO UPDATE SET ${sets}, deleted_at=NULL, version=version+1`;
      db.run(sql, cols.map((c) => {
        const v = row[c];
        if (v === null || v === void 0) return null;
        if (typeof v === "object") return JSON.stringify(v);
        return v;
      }));
    }
    function mergeGroup(table, newRows, nowMs) {
      const existing = readRows(table);
      const live = existing.filter((r) => r.deleted_at === null || r.deleted_at === void 0);
      const newById = new Map(newRows.map((r) => [r.id, r]));
      const liveById = new Map(live.map((r) => [r.id, r]));
      let upserted = 0;
      let softDeleted = 0;
      for (const row of newRows) {
        const old = liveById.get(row.id);
        if (!old || rowContentKey(old) !== rowContentKey(row)) {
          upsertRow(table, row);
          upserted += 1;
        }
      }
      for (const row of live) {
        if (!newById.has(row.id)) {
          db.run(`UPDATE "${table}" SET deleted_at = ?, version = version + 1 WHERE id = ?`, [nowMs, row.id]);
          softDeleted += 1;
        }
      }
      return { upserted, softDeleted };
    }
    function recordDrift(group, reason) {
      drift.count += 1;
      drift.lastAt = stamp();
      drift.lastReason = String(reason || "");
      drift.lastGroup = group;
      drift.consecutive[group] = (drift.consecutive[group] || 0) + 1;
      setMeta("drift", "1");
      setMeta("drift_last_at", String(drift.lastAt));
      setMeta("drift_last_reason", drift.lastReason);
      setMeta("drift_count", String(drift.count));
      emit({ type: "drift", group, reason: drift.lastReason, count: drift.count });
      if (drift.consecutive[group] >= DRIFT_LIMIT) {
        enabled = false;
        emit({ type: "auto-disabled", group, reason: drift.lastReason });
      }
    }
    function clearDrift() {
      drift = { count: 0, lastAt: null, lastReason: "", lastGroup: "", consecutive: {} };
      setMeta("drift", "0");
    }
    function stageAudit(entry) {
      const full = { ...entry };
      staged.push(full);
      return full;
    }
    function mirrorSave(getStore, getUsers) {
      if (!enabled) return { ok: false, skipped: "disabled" };
      if (!opened || !db) return { ok: false, skipped: "not-open" };
      const S = typeof getStore === "function" ? getStore() : getStore;
      const t0 = stamp();
      let rows;
      try {
        rows = toRows(S, { users: typeof getUsers === "function" ? getUsers() : [] });
      } catch (e) {
        recordDrift("convert", `\u0641\u0634\u0644 \u0627\u0644\u062A\u062D\u0648\u064A\u0644: ${e.message || e}`);
        return { ok: false, error: String(e.message || e) };
      }
      const auditToWrite = [];
      try {
        let prev = lastAuditHash;
        for (const e of staged) {
          const full = { ...e, hash_prev: prev };
          const { hash, ...rest } = full;
          void hash;
          full.hash = hashFn(`${prev}
${JSON.stringify(sortDeep(rest))}`);
          prev = full.hash;
          auditToWrite.push(full);
        }
      } catch (e) {
        recordDrift("audit", `\u0641\u0634\u0644 \u062A\u062C\u0632\u0626\u0629 \u0627\u0644\u062A\u062F\u0642\u064A\u0642: ${e.message || e}`);
        return { ok: false, error: String(e.message || e) };
      }
      const changed = [];
      const newHashes = {};
      for (const g of MIRROR_GROUPS) {
        if (g === "insurance_rules") continue;
        const h = canonicalRowsHash(rows[g], hashFn);
        newHashes[g] = h;
        if (getMeta(`hash:${g}`) !== h) changed.push(g);
      }
      const ruleSeed = rows.insurance_rules && rows.insurance_rules[0];
      if (ruleSeed) {
        const openRows = readRows("insurance_rules").filter((r) => r.effective_to === null || r.effective_to === void 0 || r.effective_to === "");
        const open2 = openRows[0];
        const same = open2 && open2.min_piasters === ruleSeed.min_piasters && open2.max_piasters === ruleSeed.max_piasters && open2.emp_bp === ruleSeed.emp_bp && open2.er_bp === ruleSeed.er_bp;
        if (!same) changed.push("insurance_rules");
      }
      if (!changed.length && !auditToWrite.length) {
        return { ok: true, changed: [], ms: stamp() - t0 };
      }
      const today = new Date(stamp()).toISOString().slice(0, 10);
      const nowMs = stamp();
      try {
        tx(() => {
          for (const g of changed) {
            if (g === "insurance_rules") continue;
            mergeGroup(g, rows[g], nowMs);
            setMeta(`hash:${g}`, newHashes[g]);
          }
          const seedRow = rows.insurance_rules[0];
          if (seedRow) {
            const before = readRows("insurance_rules");
            const res = applyRulesGroup(seedRow, today);
            if (res !== "unchanged") {
              const after = readRows("insurance_rules");
              setMeta("hash:insurance_rules", canonicalRowsHash(after, hashFn));
              if (!changed.includes("insurance_rules")) changed.push("insurance_rules");
            } else {
              setMeta("hash:insurance_rules", canonicalRowsHash(before, hashFn));
            }
          }
          if (auditToWrite.length) {
            insertRows("audit_log", auditToWrite);
            lastAuditHash = auditToWrite[auditToWrite.length - 1].hash;
          }
          setMeta("last_mirror_at", String(stamp()));
        });
      } catch (e) {
        recordDrift(changed[0] || "mirror", `\u0641\u0634\u0644 \u0627\u0644\u0645\u0631\u0622\u0629: ${e.message || e}`);
        return { ok: false, error: String(e.message || e), changed };
      }
      staged = [];
      const fks = fkViolations();
      if (fks.length) emit({ type: "fk", violations: fks });
      return { ok: true, changed, ms: stamp() - t0, fkViolations: fks };
    }
    function backfill(getStore, getUsers) {
      if (!opened || !db) return { ok: false, error: "\u0627\u0644\u0645\u0631\u0622\u0629 \u063A\u064A\u0631 \u0645\u0641\u062A\u0648\u062D\u0629" };
      const t0 = stamp();
      const S = typeof getStore === "function" ? getStore() : getStore;
      let rows;
      try {
        rows = toRows(S, { users: typeof getUsers === "function" ? getUsers() : [] });
      } catch (e) {
        return { ok: false, error: `\u0641\u0634\u0644 \u0627\u0644\u062A\u062D\u0648\u064A\u0644: ${e.message || e}` };
      }
      const logConv = convertLog(S.log || [], {
        hashFn,
        device,
        idFn: /* @__PURE__ */ (() => {
          let n = 0;
          return () => `backfill-${++n}`;
        })()
      });
      const counts = {};
      for (const [k, v] of Object.entries(rows)) counts[k] = v.length;
      counts.audit_log = logConv.rows.length;
      let verifyReport;
      let fkProblems = [];
      try {
        tx(() => {
          db.exec("DELETE FROM audit_log");
          for (const g of [...INSERT_ORDER].reverse()) db.exec(`DELETE FROM "${g}"`);
          for (const g of INSERT_ORDER) insertRows(g, rows[g]);
          insertRows("audit_log", logConv.rows);
          verifyReport = verify(S, rows);
          if (!verifyReport.ok) throw new Error(`\u0641\u0634\u0644 \u0627\u0644\u062A\u062D\u0642\u0642: ${verifyReport.problems.slice(0, 5).join("\u061B ")}`);
          const chain = verifyAuditChain(logConv.rows, hashFn);
          if (!chain.ok) throw new Error(`\u0641\u0634\u0644 \u0633\u0644\u0633\u0644\u0629 \u0627\u0644\u062A\u062F\u0642\u064A\u0642: ${chain.problems.slice(0, 3).join("\u061B ")}`);
          for (const g of MIRROR_GROUPS) setMeta(`hash:${g}`, canonicalRowsHash(rows[g], hashFn));
          setMeta("migrated_at", String(stamp()));
          setMeta("last_mirror_at", String(stamp()));
          setMeta("backfill_report", JSON.stringify({ counts, ms: stamp() - t0, problems: [] }));
          setMeta("audit_genesis", JSON.stringify(logConv.genesis));
          if (logConv.rows.length) lastAuditHash = logConv.rows[logConv.rows.length - 1].hash;
        });
      } catch (e) {
        recordDrift("backfill", String(e.message || e));
        return { ok: false, error: String(e.message || e), counts, problems: verifyReport ? verifyReport.problems : [] };
      }
      staged = [];
      fkProblems = fkViolations();
      const report = { counts, ms: stamp() - t0, problems: fkProblems, auditGenesis: logConv.genesis };
      setMeta("backfill_report", JSON.stringify(report));
      return { ok: true, ...report, verify: verifyReport };
    }
    function verifyLive2(getStore, getUsers) {
      if (!opened || !db) return { ok: false, error: "\u0627\u0644\u0645\u0631\u0622\u0629 \u063A\u064A\u0631 \u0645\u0641\u062A\u0648\u062D\u0629" };
      const S = typeof getStore === "function" ? getStore() : getStore;
      const rows = readAllRows();
      const rep = verifyLive(S, rows);
      const problems = [...rep.problems];
      const auditRows = readRows("audit_log");
      const chain = verifyAuditChain(auditRows, hashFn);
      if (!chain.ok) problems.push(...chain.problems.slice(0, 5));
      let integrity = "ok";
      try {
        const res = db.exec("PRAGMA integrity_check");
        integrity = res.length ? res[0].values[0][0] : "ok";
        if (integrity !== "ok") problems.push(`\u0641\u062D\u0635 \u0633\u0644\u0627\u0645\u0629 \u0627\u0644\u0642\u0627\u0639\u062F\u0629: ${integrity}`);
      } catch (e) {
        problems.push(`\u062A\u0639\u0630\u0631 \u0641\u062D\u0635 \u0627\u0644\u0633\u0644\u0627\u0645\u0629: ${e.message || e}`);
      }
      const fks = fkViolations();
      if (fks.length) problems.push(...fks.slice(0, 5).map((v) => `\u0645\u0631\u062C\u0639 \u0645\u0639\u0644\u0642: ${v}`));
      const ok = problems.length === 0;
      if (ok) clearDrift();
      return { ok, counts: rep.counts, problems: problems.slice(0, 20), integrity };
    }
    function exportBytes() {
      if (!db) return null;
      return db.export();
    }
    function importBytes(bytes) {
      if (!bytes || !bytes.length) return { ok: false, error: "\u0628\u0627\u064A\u062A\u0627\u062A \u0641\u0627\u0631\u063A\u0629" };
      try {
        db.close();
      } catch {
      }
      db = new SQL.Database(new Uint8Array(bytes));
      db.exec("PRAGMA foreign_keys = ON");
      readMeta();
      try {
        const rows = readRows("audit_log");
        if (rows.length) lastAuditHash = rows[rows.length - 1].hash;
      } catch {
      }
      return { ok: true, schemaVersion: getMeta("schema_version") };
    }
    function needsRemirror(S) {
      const last = +(getMeta("last_mirror_at") || 0);
      if (!last) return true;
      let maxU = 0;
      const scan = (list) => {
        for (const x of list || []) {
          if (typeof x._u === "number" && x._u > maxU) maxU = x._u;
        }
      };
      scan(S.emps);
      scan(S.companies);
      return maxU > last;
    }
    function status() {
      const counts = {};
      if (db) {
        for (const g of MIRROR_GROUPS) {
          try {
            const res = db.exec(`SELECT COUNT(*) FROM "${g}"`);
            counts[g] = res.length ? res[0].values[0][0] : 0;
          } catch {
            counts[g] = -1;
          }
        }
      }
      return {
        enabled,
        opened,
        schemaVersion: getMeta("schema_version"),
        migratedAt: +(getMeta("migrated_at") || 0),
        lastMirrorAt: +(getMeta("last_mirror_at") || 0),
        drift: { ...drift, consecutive: { ...drift.consecutive } },
        stagedAudit: staged.length,
        counts
      };
    }
    function disable(reason) {
      enabled = false;
      emit({ type: "disabled", reason: reason || "" });
      return { ok: true, enabled: false };
    }
    function enable() {
      enabled = true;
      emit({ type: "enabled" });
      return { ok: true, enabled: true };
    }
    function close() {
      try {
        if (db) db.close();
      } catch {
      }
      db = null;
      opened = false;
    }
    return {
      open,
      mirrorSave,
      backfill,
      verifyLive: verifyLive2,
      exportBytes,
      importBytes,
      needsRemirror,
      status,
      disable,
      enable,
      close,
      stageAudit,
      getMeta,
      readRows,
      readAllRows,
      get enabled() {
        return enabled;
      },
      get drift() {
        return { ...drift, consecutive: { ...drift.consecutive } };
      },
      get stagedCount() {
        return staged.length;
      }
    };
  }

  // src/repositories.js
  var repositories_exports = {};
  __export(repositories_exports, {
    addCompany: () => addCompany,
    addEmployee: () => addEmployee,
    addRequest: () => addRequest,
    addTask: () => addTask,
    addVehicle: () => addVehicle,
    clearPayrollMonth: () => clearPayrollMonth,
    createUser: () => createUser,
    deleteCompany: () => deleteCompany,
    deleteEmployee: () => deleteEmployee,
    deletePayroll: () => deletePayroll,
    deleteTask: () => deleteTask,
    deleteUser: () => deleteUser,
    deleteVehicle: () => deleteVehicle,
    importPayroll: () => importPayroll,
    resignEmployee: () => resignEmployee,
    setEmployeeWage: () => setEmployeeWage,
    setRequestStatus: () => setRequestStatus,
    updateCompany: () => updateCompany,
    updateEmployee: () => updateEmployee,
    updateRules: () => updateRules,
    updateTask: () => updateTask,
    updateVehicle: () => updateVehicle,
    validateWage: () => validateWage
  });
  var isNum = (v) => typeof v === "number" && Number.isFinite(v);
  var hasAtMostTwoDecimals = (v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9;
  function validateWage(wage) {
    if (!isNum(wage) || wage < 0) return { ok: false, error: "\u0627\u0644\u0623\u062C\u0631 \u064A\u062C\u0628 \u0623\u0646 \u064A\u0643\u0648\u0646 \u0639\u062F\u062F\u064B\u0627 \u063A\u064A\u0631 \u0633\u0627\u0644\u0628" };
    if (!hasAtMostTwoDecimals(wage)) return { ok: false, error: "\u0627\u0644\u0623\u062C\u0631 \u064A\u062D\u0648\u064A \u0623\u0643\u062B\u0631 \u0645\u0646 \u0631\u0642\u0645\u064A\u0646 \u0639\u0634\u0631\u064A\u064A\u0646 \u2014 \u0627\u0644\u0642\u0631\u0648\u0634 \u0648\u062D\u062F\u0629 \u0627\u0644\u062D\u0633\u0627\u0628" };
    return { ok: true, piasters: toPiasters(wage) };
  }
  var findEmp = (S, id) => (S.emps || []).find((e) => e.id === id);
  var findCompany = (S, id) => (S.companies || []).find((c) => c.id === id);
  function addEmployee(S, emp, opts = {}) {
    if (!emp || !String(emp.name || "").trim()) return { ok: false, error: "\u0627\u0633\u0645 \u0627\u0644\u0645\u0648\u0638\u0641 \u0645\u0637\u0644\u0648\u0628" };
    const w = validateWage(emp.wage ?? 0);
    if (!w.ok) return w;
    if (emp.cid && !findCompany(S, emp.cid)) return { ok: false, error: `\u0644\u0627 \u062A\u0648\u062C\u062F \u0634\u0631\u0643\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${emp.cid}` };
    const id = emp.id || (typeof opts.uidFn === "function" ? opts.uidFn() : `emp-${Date.now()}`);
    if (findEmp(S, id)) return { ok: false, error: `\u0645\u0648\u0638\u0641 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id} \u0645\u0648\u062C\u0648\u062F \u0628\u0627\u0644\u0641\u0639\u0644` };
    const row = { ...emp, id, wage: emp.wage ?? 0, status: emp.status || "active" };
    (S.emps || (S.emps = [])).push(row);
    return { ok: true, id, employee: row };
  }
  function setEmployeeWage(S, id, newWage) {
    const e = findEmp(S, id);
    if (!e) return { ok: false, error: `\u0644\u0627 \u064A\u0648\u062C\u062F \u0645\u0648\u0638\u0641 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    const w = validateWage(newWage);
    if (!w.ok) return w;
    const before = { wage: e.wage };
    e.wage = newWage;
    return { ok: true, before, after: { wage: newWage } };
  }
  function updateEmployee(S, id, patch) {
    const e = findEmp(S, id);
    if (!e) return { ok: false, error: `\u0644\u0627 \u064A\u0648\u062C\u062F \u0645\u0648\u0638\u0641 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    if (patch.wage !== void 0) {
      const w = validateWage(patch.wage);
      if (!w.ok) return w;
    }
    if (patch.cid !== void 0 && patch.cid && !findCompany(S, patch.cid)) {
      return { ok: false, error: `\u0644\u0627 \u062A\u0648\u062C\u062F \u0634\u0631\u0643\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${patch.cid}` };
    }
    const before = { wage: e.wage, cid: e.cid, status: e.status };
    Object.assign(e, patch);
    return { ok: true, before, after: { wage: e.wage, cid: e.cid, status: e.status } };
  }
  function resignEmployee(S, id, opts = {}) {
    const e = findEmp(S, id);
    if (!e) return { ok: false, error: `\u0644\u0627 \u064A\u0648\u062C\u062F \u0645\u0648\u0638\u0641 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    if (e.status === "resigned") return { ok: false, error: "\u0627\u0644\u0645\u0648\u0638\u0641 \u0645\u0633\u062A\u0642\u064A\u0644 \u0628\u0627\u0644\u0641\u0639\u0644" };
    const before = { status: e.status, end: e.end, rtype: e.rtype };
    e.status = "resigned";
    e.end = opts.date || "";
    e.rtype = opts.rtype || "";
    return { ok: true, before, after: { status: "resigned", end: e.end, rtype: e.rtype } };
  }
  function deleteEmployee(S, id) {
    const i = (S.emps || []).findIndex((e) => e.id === id);
    if (i < 0) return { ok: false, error: `\u0644\u0627 \u064A\u0648\u062C\u062F \u0645\u0648\u0638\u0641 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    const [removed] = S.emps.splice(i, 1);
    return { ok: true, before: { name: removed.name, wage: removed.wage, cid: removed.cid } };
  }
  function addCompany(S, company, opts = {}) {
    if (!company || !String(company.name || "").trim()) return { ok: false, error: "\u0627\u0633\u0645 \u0627\u0644\u0634\u0631\u0643\u0629 \u0645\u0637\u0644\u0648\u0628" };
    const id = company.id || (typeof opts.uidFn === "function" ? opts.uidFn() : `com-${Date.now()}`);
    if (findCompany(S, id)) return { ok: false, error: `\u0634\u0631\u0643\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id} \u0645\u0648\u062C\u0648\u062F\u0629 \u0628\u0627\u0644\u0641\u0639\u0644` };
    const row = { ...company, id };
    (S.companies || (S.companies = [])).push(row);
    return { ok: true, id, company: row };
  }
  function updateCompany(S, id, patch) {
    const c = findCompany(S, id);
    if (!c) return { ok: false, error: `\u0644\u0627 \u062A\u0648\u062C\u062F \u0634\u0631\u0643\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    const before = { name: c.name, no: c.no, sector: c.sector, addr: c.addr };
    Object.assign(c, patch);
    return { ok: true, before, after: { name: c.name, no: c.no, sector: c.sector, addr: c.addr } };
  }
  function deleteCompany(S, id) {
    const i = (S.companies || []).findIndex((c) => c.id === id);
    if (i < 0) return { ok: false, error: `\u0644\u0627 \u062A\u0648\u062C\u062F \u0634\u0631\u0643\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    if ((S.emps || []).some((e) => e.cid === id)) {
      return { ok: false, error: "\u0627\u0644\u0634\u0631\u0643\u0629 \u0628\u0647\u0627 \u0645\u0648\u0638\u0641\u0648\u0646 \u2014 \u0627\u0646\u0642\u0644\u0647\u0645 \u0623\u0648 \u0627\u062D\u0630\u0641\u0647\u0645 \u0623\u0648\u0644\u0627\u064B" };
    }
    const [removed] = S.companies.splice(i, 1);
    return { ok: true, before: { name: removed.name } };
  }
  function addRequest(S, req, opts = {}) {
    if (!req || !String(req.name || "").trim()) return { ok: false, error: "\u0627\u0633\u0645 \u0627\u0644\u0637\u0644\u0628 \u0645\u0637\u0644\u0648\u0628" };
    const id = req.id || (typeof opts.uidFn === "function" ? opts.uidFn() : `req-${Date.now()}`);
    const row = { ...req, id, status: req.status || "" };
    (S.reqs || (S.reqs = [])).push(row);
    return { ok: true, id, request: row };
  }
  function setRequestStatus(S, id, status) {
    const q = (S.reqs || []).find((x) => x.id === id);
    if (!q) return { ok: false, error: `\u0644\u0627 \u064A\u0648\u062C\u062F \u0637\u0644\u0628 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    if (!String(status || "").trim()) return { ok: false, error: "\u0627\u0644\u062D\u0627\u0644\u0629 \u0645\u0637\u0644\u0648\u0628\u0629" };
    const before = { status: q.status };
    q.status = status;
    return { ok: true, before, after: { status } };
  }
  function importPayroll(S, sheet, opts = {}) {
    if (!sheet || !sheet.month || !Array.isArray(sheet.rows) || !sheet.rows.length) {
      return { ok: false, error: "\u0627\u0644\u0643\u0634\u0641 \u064A\u062D\u062A\u0627\u062C \u0634\u0647\u0631\u064B\u0627 \u0648\u0635\u0641\u0648\u0641\u064B\u0627" };
    }
    const uidFn = typeof opts.uidFn === "function" ? opts.uidFn : () => `pay-${Date.now()}`;
    const list = S.pay || (S.pay = []);
    const replaced = list.filter((b) => b.file === sheet.file && b.month === sheet.month).map((b) => b.id);
    S.pay = list.filter((b) => !(b.file === sheet.file && b.month === sheet.month));
    const row = { id: uidFn(), cid: sheet.cid || "", lbl: sheet.lbl || "", month: sheet.month, file: sheet.file || "", rows: sheet.rows, at: sheet.at || "" };
    S.pay.push(row);
    return { ok: true, id: row.id, replaced };
  }
  function deletePayroll(S, id) {
    const i = (S.pay || []).findIndex((b) => b.id === id);
    if (i < 0) return { ok: false, error: `\u0644\u0627 \u064A\u0648\u062C\u062F \u0643\u0634\u0641 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    const [removed] = S.pay.splice(i, 1);
    return { ok: true, before: { month: removed.month, file: removed.file, rows: (removed.rows || []).length } };
  }
  function clearPayrollMonth(S, month) {
    const before = (S.pay || []).filter((b) => b.month === month).length;
    S.pay = (S.pay || []).filter((b) => b.month !== month);
    return { ok: true, before: { month, sheets: before } };
  }
  function addTask(S, task, opts = {}) {
    if (!task || !String(task.title || "").trim()) return { ok: false, error: "\u0639\u0646\u0648\u0627\u0646 \u0627\u0644\u0645\u0647\u0645\u0629 \u0645\u0637\u0644\u0648\u0628" };
    const id = task.id || (typeof opts.uidFn === "function" ? opts.uidFn() : `tsk-${Date.now()}`);
    const row = { ...task, id, done: !!task.done };
    (S.tasks || (S.tasks = [])).push(row);
    return { ok: true, id, task: row };
  }
  function updateTask(S, id, patch) {
    const x = (S.tasks || []).find((t) => t.id === id);
    if (!x) return { ok: false, error: `\u0644\u0627 \u062A\u0648\u062C\u062F \u0645\u0647\u0645\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    Object.assign(x, patch);
    return { ok: true };
  }
  function deleteTask(S, id) {
    const i = (S.tasks || []).findIndex((t) => t.id === id);
    if (i < 0) return { ok: false, error: `\u0644\u0627 \u062A\u0648\u062C\u062F \u0645\u0647\u0645\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    S.tasks.splice(i, 1);
    return { ok: true };
  }
  function addVehicle(S, car, opts = {}) {
    if (!car || !String(car.plate || "").trim()) return { ok: false, error: "\u0644\u0648\u062D\u0629 \u0627\u0644\u0633\u064A\u0627\u0631\u0629 \u0645\u0637\u0644\u0648\u0628\u0629" };
    const id = car.id || (typeof opts.uidFn === "function" ? opts.uidFn() : `car-${Date.now()}`);
    const row = { ...car, id };
    (S.cars || (S.cars = [])).push(row);
    return { ok: true, id, vehicle: row };
  }
  function updateVehicle(S, id, patch) {
    const c = (S.cars || []).find((x) => x.id === id);
    if (!c) return { ok: false, error: `\u0644\u0627 \u062A\u0648\u062C\u062F \u0633\u064A\u0627\u0631\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    Object.assign(c, patch);
    return { ok: true };
  }
  function deleteVehicle(S, id) {
    const i = (S.cars || []).findIndex((x) => x.id === id);
    if (i < 0) return { ok: false, error: `\u0644\u0627 \u062A\u0648\u062C\u062F \u0633\u064A\u0627\u0631\u0629 \u0628\u0627\u0644\u0645\u0639\u0631\u0641 ${id}` };
    S.cars.splice(i, 1);
    return { ok: true };
  }
  function updateRules(S, patch) {
    const cfg = S.cfg || (S.cfg = {});
    const before = { min: cfg.min, max: cfg.max, emp: cfg.emp, er: cfg.er };
    const next = { ...before, ...patch };
    if (next.min !== void 0 && next.max !== void 0 && +next.min > +next.max) {
      return { ok: false, error: "\u0627\u0644\u062D\u062F \u0627\u0644\u0623\u062F\u0646\u0649 \u0644\u0644\u0623\u062C\u0631 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0627\u0644\u062D\u062F \u0627\u0644\u0623\u0642\u0635\u0649" };
    }
    for (const k of ["emp", "er"]) {
      if (next[k] !== void 0 && (+next[k] < 0 || +next[k] > 100)) {
        return { ok: false, error: `\u0646\u0633\u0628\u0629 ${k} \u064A\u062C\u0628 \u0623\u0646 \u062A\u0643\u0648\u0646 \u0628\u064A\u0646 0 \u0648100` };
      }
    }
    Object.assign(cfg, patch);
    return { ok: true, before, after: { min: cfg.min, max: cfg.max, emp: cfg.emp, er: cfg.er } };
  }
  function createUser(users, u) {
    if (!u || !String(u.u || "").trim()) return { ok: false, error: "\u0627\u0633\u0645 \u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 \u0645\u0637\u0644\u0648\u0628" };
    if ((users || []).some((x) => x.u === u.u)) return { ok: false, error: `\u0627\u0644\u0645\u0633\u062A\u062E\u062F\u0645 ${u.u} \u0645\u0648\u062C\u0648\u062F \u0628\u0627\u0644\u0641\u0639\u0644` };
    const row = { ...u };
    users.push(row);
    return { ok: true, user: row };
  }
  function deleteUser(users, username) {
    const i = (users || []).findIndex((x) => x.u === username);
    if (i < 0) return { ok: false, error: `\u0644\u0627 \u064A\u0648\u062C\u062F \u0645\u0633\u062A\u062E\u062F\u0645 ${username}` };
    const [removed] = users.splice(i, 1);
    return { ok: true, before: { name: removed.name, role: removed.role } };
  }

  // src/data-service.js
  var daysBetween = (from, to) => Math.ceil((/* @__PURE__ */ new Date(to + "T00:00:00") - /* @__PURE__ */ new Date(from + "T00:00:00")) / 864e5);
  function createDataService(storeOrOpts, hooksArg = {}) {
    let getStore;
    let getUsers = () => [];
    let hooks = hooksArg;
    let SQL = null;
    let migrations = [];
    let hashFn = null;
    let now = () => Date.now();
    let device = "";
    let getActor = () => ({ u: "", name: "", role: "\u0645\u062F\u064A\u0631" });
    let emit = () => {
    };
    let n = 0;
    let idFn = null;
    let legacyForm = false;
    if (storeOrOpts && typeof storeOrOpts === "object" && typeof storeOrOpts.getStore === "function") {
      const o = storeOrOpts;
      getStore = o.getStore;
      if (typeof o.getUsers === "function") getUsers = o.getUsers;
      hooks = o.hooks || {};
      SQL = o.SQL || null;
      migrations = o.migrations || [];
      hashFn = o.hashFn || null;
      if (typeof o.now === "function") now = o.now;
      device = o.device || "";
      if (typeof o.getActor === "function") getActor = o.getActor;
      if (typeof o.onEvent === "function") emit = o.onEvent;
      if (typeof o.idFn === "function") idFn = o.idFn;
    } else if (storeOrOpts && typeof storeOrOpts === "object") {
      if ("getStore" in storeOrOpts) {
        throw new Error("createDataService: getStore \u064A\u062C\u0628 \u0623\u0646 \u062A\u0643\u0648\u0646 \u062F\u0627\u0644\u0629 () => S \u2014 \u0645\u0631\u0651\u0631\u062A \u0642\u064A\u0645\u0629 \u0644\u064A\u0633\u062A \u062F\u0627\u0644\u0629 (\u0641\u062E \u0627\u0644\u0645\u0631\u062C\u0639\u064A\u0629 \xA72.5)");
      }
      legacyForm = true;
      const S0 = storeOrOpts;
      getStore = () => S0;
    } else {
      throw new Error("createDataService: \u064A\u0644\u0632\u0645 getStore: () => S \u0623\u0648 \u0643\u0627\u0626\u0646 S \u2014 \u0644\u0627 \u062A\u0645\u0631\u0651\u0631 \u0634\u064A\u0626\u064B\u0627 \u0622\u062E\u0631 (\u0641\u062E \u0627\u0644\u0645\u0631\u062C\u0639\u064A\u0629 \xA72.5)");
    }
    if (!idFn) idFn = () => `audit-${now()}-${++n}`;
    let mirror = null;
    if (SQL && typeof hashFn === "function") {
      mirror = createMirror({
        SQL,
        migrations,
        hashFn,
        now,
        device,
        onEvent: (ev) => {
          if (ev.type === "drift" || ev.type === "auto-disabled") {
            try {
              const S2 = getStore();
              (S2.log || (S2.log = [])).unshift({ t: now(), a: "\u0627\u0646\u062D\u0631\u0627\u0641 \u0627\u0644\u0645\u0631\u0622\u0629", d: `${ev.group || ""}: ${ev.reason || ""}`.trim(), u: getActor().name || "" });
              if (S2.log.length > 400) S2.log.length = 400;
            } catch {
            }
          }
          emit(ev);
        }
      });
    }
    const needMirror = () => {
      if (!mirror) throw new Error("DataService: \u0627\u0644\u0645\u0631\u0622\u0629 \u063A\u064A\u0631 \u0645\u0647\u064A\u0623\u0629 (\u0635\u064A\u063A\u0629 2\u0623 \u0644\u0644\u0642\u0631\u0627\u0621\u0629 \u0641\u0642\u0637 \u2014 \u0645\u0631\u0651\u0631 SQL + hashFn + migrations \u0644\u0635\u064A\u063A\u0629 2\u0628)");
      return mirror;
    };
    function save() {
      if (typeof hooks.save === "function") hooks.save();
      if (!mirror) {
        if (legacyForm) return { json: true, mirror: { ok: false, skipped: "no-mirror" } };
        throw new Error("DataService.save: \u0627\u0644\u0645\u0631\u0622\u0629 \u063A\u064A\u0631 \u0645\u0647\u064A\u0623\u0629");
      }
      const m = mirror.mirrorSave(getStore, getUsers);
      return { json: true, mirror: m };
    }
    function log(action, detail, eid, extra = {}) {
      const S2 = getStore();
      (S2.log || (S2.log = [])).unshift({ t: now(), a: action, d: detail ?? "", eid, u: getActor().name || "" });
      if (S2.log.length > 400) S2.log.length = 400;
      const entry = buildAuditEntry(action, detail, eid, getActor(), {
        device,
        idFn,
        ts: now(),
        before: extra.before ?? null,
        after: extra.after ?? null,
        companyId: extra.companyId ?? null
      });
      if (mirror) mirror.stageAudit(entry);
      return entry;
    }
    function saveUsers(users) {
      if (typeof hooks.saveUsers === "function") hooks.saveUsers(users);
      if (!mirror) return { users: true, mirror: { ok: false, skipped: "no-mirror" } };
      const m = mirror.mirrorSave(getStore, getUsers);
      return { users: true, mirror: m };
    }
    function flushAudit() {
      return needMirror().mirrorSave(getStore, getUsers);
    }
    function mirrorSaveOnly() {
      if (!mirror) return { ok: false, skipped: "no-mirror" };
      return mirror.mirrorSave(getStore, getUsers);
    }
    function stageLog(action, detail, eid, extra = {}) {
      const entry = buildAuditEntry(action, detail, eid, getActor(), {
        device,
        idFn,
        ts: now(),
        before: extra.before ?? null,
        after: extra.after ?? null,
        companyId: extra.companyId ?? null
      });
      if (mirror) mirror.stageAudit(entry);
      return entry;
    }
    function backfill() {
      return needMirror().backfill(getStore, getUsers);
    }
    function verifyLive2() {
      return needMirror().verifyLive(getStore, getUsers);
    }
    function inventory() {
      return inventoryS(getStore());
    }
    function rollback(level) {
      if (level === 1) {
        needMirror().disable("rollback L1");
        if (typeof hooks.setDualWrite === "function") hooks.setDualWrite(false);
        return { ok: true, level: 1, note: "\u0627\u0644\u0645\u0631\u0622\u0629 \u0645\u062A\u0648\u0642\u0641\u0629\u061B JSON \u0648\u062D\u062F\u0647 \u0645\u0635\u062F\u0631 \u0627\u0644\u062D\u0642\u064A\u0642\u0629. \u0644\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u062A\u0641\u0639\u064A\u0644: \u0627\u062D\u0630\u0641 \u0627\u0644\u0645\u0644\u0641 \u0648\u0623\u0639\u062F \u0627\u0644\u062A\u0631\u062D\u064A\u0644 (L2)." };
      }
      if (level === 2) {
        if (typeof hooks.deleteFile === "function") hooks.deleteFile();
        needMirror().enable();
        return { ok: true, level: 2, ...needMirror().backfill(getStore, getUsers) };
      }
      return { ok: false, level, manual: level === 3 ? "\u0627\u0633\u062A\u0639\u062F \u0646\u0633\u062E\u0629 JSON \u0627\u0644\u0627\u062D\u062A\u064A\u0627\u0637\u064A\u0629 (\u0627\u0644\u0645\u0633\u0627\u0631 \u0627\u0644\u062D\u0627\u0644\u064A \u0641\u064A \u0643\u062A\u064A\u0628 \u0627\u0644\u062A\u0634\u063A\u064A\u0644) \u062B\u0645 \u0623\u0639\u062F \u0627\u0644\u062A\u0631\u062D\u064A\u0644." : "\u0627\u0631\u062C\u0639 \u0639\u0646 PR \u0627\u0644\u0645\u0648\u062C\u0629 2\u0628 (git revert) \u062B\u0645 \u0623\u0639\u062F \u0628\u0646\u0627\u0621 \u0627\u0644\u062A\u0637\u0628\u064A\u0642." };
    }
    const S = () => getStore();
    const boundRepos = {
      employees: {
        add: (emp, o) => addEmployee(S(), emp, o),
        setWage: (id, w) => setEmployeeWage(S(), id, w),
        update: (id, p) => updateEmployee(S(), id, p),
        resign: (id, o) => resignEmployee(S(), id, o),
        delete: (id) => deleteEmployee(S(), id)
      },
      companies: {
        add: (c, o) => addCompany(S(), c, o),
        update: (id, p) => updateCompany(S(), id, p),
        delete: (id) => deleteCompany(S(), id)
      },
      requests: {
        add: (q, o) => addRequest(S(), q, o),
        setStatus: (id, st) => setRequestStatus(S(), id, st)
      },
      payroll: {
        import: (sheet, o) => importPayroll(S(), sheet, o),
        delete: (id) => deletePayroll(S(), id),
        clearMonth: (m) => clearPayrollMonth(S(), m)
      },
      tasks: {
        add: (t, o) => addTask(S(), t, o),
        update: (id, p) => updateTask(S(), id, p),
        delete: (id) => deleteTask(S(), id)
      },
      vehicles: {
        add: (c, o) => addVehicle(S(), c, o),
        update: (id, p) => updateVehicle(S(), id, p),
        delete: (id) => deleteVehicle(S(), id)
      },
      rules: {
        update: (p) => updateRules(S(), p)
      },
      users: {
        // تعيد المصفوفة الجديدة مع النتيجة — التطبيق يمرّرها إلى sU()
        // بنفسه (نمط sU(US().filter(...)))، لا تحفظ تلقائيًا.
        create: (u) => {
          const list = getUsers();
          const r = createUser(list, u);
          return r.ok ? { ...r, users: list } : r;
        },
        delete: (name) => {
          const list = getUsers();
          const r = deleteUser(list, name);
          return r.ok ? { ...r, users: list } : r;
        }
      }
    };
    const rules = () => S().cfg || DEFAULT_RULES;
    return {
      employees: {
        list: (opts = {}) => {
          let l = (S().emps || []).slice();
          if (opts.companyId) l = l.filter((e) => e.cid === opts.companyId);
          if (opts.activeOnly) l = l.filter((e) => e.status === "active");
          if (opts.deleted === false) l = l.filter((e) => !e.deleted_at);
          return l;
        },
        get: (id) => (S().emps || []).find((e) => e.id === id) || null,
        byCompany: (cid) => (S().emps || []).filter((e) => e.cid === cid),
        active: () => (S().emps || []).filter((e) => e.status === "active"),
        stats: (cid) => stats(S().emps || [], cid, rules()),
        calc: (e) => calc(e, rules()),
        confirm: (e) => cfOf(e),
        stateOf: (e, kind) => stateOf(e, kind, CFS),
        hasProblem: (e, kind) => hasProblem(e, kind, CFS),
        inScope: (e, kind) => inScope(e, kind)
      },
      companies: {
        list: () => (S().companies || []).slice(),
        get: (id) => (S().companies || []).find((c) => c.id === id) || null,
        stats: (cid) => stats(S().emps || [], cid, rules())
      },
      requests: {
        list: (status) => {
          const l = (S().reqs || []).slice();
          return status ? l.filter((q) => q.status === status) : l;
        },
        get: (id) => (S().reqs || []).find((q) => q.id === id) || null
      },
      payroll: {
        runs: (month) => {
          const l = (S().pay || []).slice();
          return month ? l.filter((b) => b.month === month) : l;
        },
        items: (runId) => {
          const run = (S().pay || []).find((b) => b.id === runId);
          return run ? (run.rows || []).slice() : [];
        },
        match: (month) => reconAll({ emps: S().emps || [], pay: S().pay || [], companies: S().companies || [] }, month, rules()),
        entitled: (e, mo) => insIn(e, mo)
      },
      vehicles: {
        list: () => (S().cars || []).slice(),
        expiring: (days, today) => {
          const nowDate = today || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
          return (S().cars || []).filter(
            (c) => [c.licExp, c.insExp, c.inspExp].some((d) => d && daysBetween(nowDate, d) >= 0 && daysBetween(nowDate, d) <= days)
          );
        }
      },
      tasks: {
        list: () => (S().tasks || []).slice(),
        today: (today) => {
          const nowDate = today || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
          return (S().tasks || []).filter((x) => !x.done && x.due === nowDate);
        }
      },
      rules: {
        at: (date) => ruleAt([ruleFromCfg(rules())], date),
        current: () => ruleFromCfg(rules())
      },
      audit: {
        list: (opts = {}) => {
          const l = (S().log || []).slice();
          return opts.action ? l.filter((x) => x.a === opts.action) : l;
        },
        verifyChain: (entries, hashFnArg) => verifyAuditChain(entries, hashFnArg)
      },
      // الكتابة (2ب) — نقاط الخنق الثلاث + المستودعات.
      save,
      log,
      saveUsers,
      flushAudit,
      mirrorSaveOnly,
      stageLog,
      backfill,
      verifyLive: verifyLive2,
      inventory,
      rollback,
      status: () => needMirror().status(),
      needsRemirror: () => needMirror().needsRemirror(getStore()),
      exportBytes: () => needMirror().exportBytes(),
      importBytes: (bytes) => needMirror().importBytes(bytes),
      open: (bytes) => needMirror().open(bytes),
      close: () => {
        if (mirror) mirror.close();
      },
      disable: (reason) => needMirror().disable(reason),
      enable: () => needMirror().enable(),
      get enabled() {
        return mirror ? mirror.enabled : false;
      },
      get drift() {
        return mirror ? mirror.drift : { count: 0, lastAt: null, lastReason: "", lastGroup: "", consecutive: {} };
      },
      get stagedAuditCount() {
        return mirror ? mirror.stagedCount : 0;
      },
      repos: boundRepos,
      rawRepos: repositories_exports,
      mirror,
      // التحويل التجريبي (§6) — أداة تحقق، لا ترحيل.
      convert: {
        toRows: (extra) => toRows(S(), extra),
        toJSON: (rows) => toJSON(rows),
        verify: (rows, extra) => verify(S(), rows, extra)
      }
    };
  }
  return __toCommonJS(bundle_entry_exports);
})();
