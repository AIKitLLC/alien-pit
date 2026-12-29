import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..");
const SERVER_PATH = path.join(REPO_ROOT, "mcp", "server.mjs");

function resolveNativePitBin() {
  if (process.env.ALIEN_PIT_BIN) {
    return fs.existsSync(process.env.ALIEN_PIT_BIN)
      ? process.env.ALIEN_PIT_BIN
      : null;
  }
  const localBin = path.join(REPO_ROOT, "build", "alien-pit");
  if (fs.existsSync(localBin)) return localBin;
  const probe = spawnSync("alien-pit", ["version"], { stdio: "ignore" });
  return probe.status === 0 ? "alien-pit" : null;
}

function getNativePitVersion(binPath) {
  if (!binPath) return null;
  const res = spawnSync(binPath, ["version"], { encoding: "utf8" });
  if (res.status !== 0 || typeof res.stdout !== "string") return null;
  const m = /(\d+)\.(\d+)\.(\d+)/.exec(res.stdout);
  if (!m) return null;
  return {
    raw: m[0],
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
  };
}

function versionAtLeast(v, major, minor, patch = 0) {
  if (!v) return false;
  if (v.major !== major) return v.major > major;
  if (v.minor !== minor) return v.minor > minor;
  return v.patch >= patch;
}

const NATIVE_PIT_BIN = resolveNativePitBin();
const NATIVE_PIT_AVAILABLE = NATIVE_PIT_BIN !== null;
const NATIVE_PIT_VERSION = getNativePitVersion(NATIVE_PIT_BIN);

let checks = 0;
function check(label, cond) {
  assert.ok(cond, `FAIL: ${label}`);
  checks++;
}
function checkEq(label, got, want) {
  assert.equal(
    got,
    want,
    `FAIL: ${label} (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`
  );
  checks++;
}

// ---------------------------------------------------------------------------
// Minimal Draft 2020-12 JSON Schema subset validator (zero npm dependencies)
// ---------------------------------------------------------------------------
function resolveRef(rootSchema, ref) {
  assert.ok(ref.startsWith("#/"), `Unsupported $ref: ${ref}`);
  const parts = ref.slice(2).split("/");
  let cur = rootSchema;
  for (const p of parts) {
    cur = cur[p];
    assert.ok(cur !== undefined, `Unresolved $ref segment '${p}' in ${ref}`);
  }
  return cur;
}

function typeMatches(t, value) {
  if (t === "null") return value === null;
  if (t === "boolean") return typeof value === "boolean";
  if (t === "string") return typeof value === "string";
  if (t === "number") return typeof value === "number" && !Number.isNaN(value);
  if (t === "integer") return typeof value === "number" && Number.isInteger(value);
  if (t === "array") return Array.isArray(value);
  if (t === "object") return typeof value === "object" && value !== null && !Array.isArray(value);
  return true;
}

function validateSchema(rootSchema, schema, value, loc = "$") {
  const errors = [];
  if (schema.$ref) {
    return validateSchema(rootSchema, resolveRef(rootSchema, schema.$ref), value, loc);
  }
  if (schema.oneOf) {
    const matches = schema.oneOf.filter(
      (sub) => validateSchema(rootSchema, sub, value, loc).length === 0
    );
    if (matches.length !== 1) {
      errors.push(`${loc}: expected exactly 1 oneOf match, got ${matches.length}`);
    }
    return errors;
  }
  if (schema.type) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowed.some((t) => typeMatches(t, value))) {
      return [`${loc}: expected ${allowed.join("|")}, got ${typeof value}`];
    }
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${loc}: value ${JSON.stringify(value)} not in enum`);
  }
  if (typeof value === "string") {
    if (schema.minLength != null && value.length < schema.minLength) {
      errors.push(`${loc}: length ${value.length} < minLength ${schema.minLength}`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${loc}: '${value}' fails pattern ${schema.pattern}`);
    }
  }
  if (typeof value === "number") {
    if (schema.minimum != null && value < schema.minimum) {
      errors.push(`${loc}: ${value} < minimum ${schema.minimum}`);
    }
    if (schema.maximum != null && value > schema.maximum) {
      errors.push(`${loc}: ${value} > maximum ${schema.maximum}`);
    }
  }
  if (Array.isArray(value) && schema.items) {
    for (let i = 0; i < value.length; i++) {
      errors.push(...validateSchema(rootSchema, schema.items, value[i], `${loc}[${i}]`));
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const props = schema.properties || {};
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, reqKey)) {
          errors.push(`${loc}: missing required key '${reqKey}'`);
        }
      }
    }
    for (const [k, v] of Object.entries(value)) {
      if (Object.prototype.hasOwnProperty.call(props, k)) {
        errors.push(...validateSchema(rootSchema, props[k], v, `${loc}.${k}`));
      } else if (schema.additionalProperties === false) {
        errors.push(`${loc}: unexpected additional property '${k}'`);
      }
    }
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Stdio JSON-RPC 2.0 MCP Client Helper
// ---------------------------------------------------------------------------
class McpStdioClient {
  constructor(command = process.execPath, args = [SERVER_PATH]) {
    this.proc = spawn(command, args, {
      cwd: REPO_ROOT,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.nextId = 1;
    this.pending = new Map();
    this.buf = "";
    this.stderr = "";

    this.proc.stderr.on("data", (chunk) => {
      this.stderr += chunk.toString("utf8");
    });

    this.proc.stdout.on("data", (chunk) => {
      this.buf += chunk.toString("utf8");
      let nl;
      while ((nl = this.buf.indexOf("\n")) !== -1) {
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          entry.resolve(msg);
        }
      }
    });

    this.proc.on("exit", (code, signal) => {
      for (const entry of this.pending.values()) {
        entry.reject(
          new Error(
            `Server exited prematurely (code=${code}, signal=${signal}, stderr=${this.stderr})`
          )
        );
      }
      this.pending.clear();
    });
  }

  request(method, params = undefined) {
    const id = this.nextId++;
    const payload = { jsonrpc: "2.0", id, method };
    if (params !== undefined) payload.params = params;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(JSON.stringify(payload) + "\n");
    });
  }

  notify(method, params = undefined) {
    const payload = { jsonrpc: "2.0", method };
    if (params !== undefined) payload.params = params;
    this.proc.stdin.write(JSON.stringify(payload) + "\n");
  }

  async callTool(name, args = {}) {
    const resp = await this.request("tools/call", { name, arguments: args });
    assert.equal(resp.error, undefined, `RPC error calling ${name}: ${JSON.stringify(resp.error)}`);
    const res = resp.result;
    assert.ok(Array.isArray(res.content) && res.content.length === 1, `Invalid content for ${name}`);
    const data = JSON.parse(res.content[0].text);
    return { isError: Boolean(res.isError), data };
  }

  async close() {
    this.proc.stdin.end();
    await new Promise((resolve) => {
      if (this.proc.exitCode !== null) return resolve();
      this.proc.once("exit", resolve);
    });
  }
}

// ---------------------------------------------------------------------------
// Main Test Suite
// ---------------------------------------------------------------------------
const ALL_15_KINDS = [
  "boundary",
  "cond_neg",
  "arith",
  "bitwise",
  "bool_const",
  "branch",
  "eq_neg",
  "const_num",
  "return_val",
  "incr_decr",
  "negate_arith",
  "arg_swap",
  "str_const",
  "float_const",
  "cond_drop",
];
const STANDARD_6 = ALL_15_KINDS.slice(0, 6);
const STRONG_9 = ALL_15_KINDS.slice(0, 9);

const sample = `;; comment (fx+ 1 2)
(module demo
  (export bounded)
  (def bounded ((x i64) (n i64)) -> bool
    (if (and (fx>= x 0) (fx< x n)) t nil)))
`;

// Source exercising all 15 mutator families plus an un-suppressed equivalent mutant.
const all15Sample = `;; all 15 mutator families
(module demo15
  (export eval-all)
  (def eval-all ((x i64) (y i64) (z f64) (mask i64)) -> i64
    (cond
      ((and (fx< x 0) (fx= y 0)) (fx- x))
      ((fx> x 10) (fxand (fx- x y) mask))
      ((f64< z 0.0) (if t 1 0))
      (t (fx+ (fx+ x 0) (len "hello")))))
  (def flag? ((a i64)) -> bool
    (if (fx= a 1) t nil)))
`;

const client = new McpStdioClient();

try {
  // 1. initialize + notifications/initialized + ping
  const initResp = await client.request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test-mcp", version: "2.0.0" },
  });
  checkEq("initialize protocolVersion", initResp.result.protocolVersion, "2024-11-05");
  checkEq("initialize serverInfo.name", initResp.result.serverInfo.name, "alien-pit-mcp");
  checkEq("initialize serverInfo.version", initResp.result.serverInfo.version, "2.0.0");
  check(
    "initialize capabilities has tools/resources/prompts",
    Boolean(
      initResp.result.capabilities.tools &&
      initResp.result.capabilities.resources &&
      initResp.result.capabilities.prompts
    )
  );
  client.notify("notifications/initialized");

  const pingResp = await client.request("ping");
  checkEq("ping returns {}", JSON.stringify(pingResp.result), "{}");

  // 2. tools/list (12 tools)
  const toolsResp = await client.request("tools/list");
  const toolNames = toolsResp.result.tools.map((t) => t.name);
  checkEq("tools/list count == 12", toolNames.length, 12);
  for (const expected of [
    "pit_scan",
    "pit_scan_diff",
    "pit_apply_mutant",
    "pit_emit_schemata",
    "pit_score",
    "pit_equivalents",
    "pit_coverage",
    "pit_triage",
    "pit_diff_report",
    "pit_shard_plan",
    "pit_scan_dir",
    "pit_run",
  ]) {
    check(`tools/list contains ${expected}`, toolNames.includes(expected));
  }
  const pitRunTool = toolsResp.result.tools.find((t) => t.name === "pit_run");
  for (const optProp of [
    "history_file",
    "history_prune",
    "history_stats",
    "test_file",
    "html_out",
    "junit_out",
    "lcov_out",
    "badge_out",
    "pr_comment_out",
    "report_v3",
    "schema_v3",
    "adaptive_timeout",
    "coverage_map",
    "shard",
    "min_family_score",
    "max_survivors",
    "fail_on_no_coverage",
    "min_test_strength",
    "max_unviable_rate_bps",
    "in_process",
    "file_path",
    "source",
  ]) {
    check(
      `pit_run schema advertises ${optProp}`,
      Boolean(pitRunTool.inputSchema.properties && pitRunTool.inputSchema.properties[optProp])
    );
  }
  checkEq("pit_run adaptive_timeout schema type is integer", pitRunTool.inputSchema.properties.adaptive_timeout.type, "integer");
  checkEq("pit_run adaptive_timeout schema minimum is 0", pitRunTool.inputSchema.properties.adaptive_timeout.minimum, 0);
  checkEq("pit_run adaptive_timeout schema maximum is 100", pitRunTool.inputSchema.properties.adaptive_timeout.maximum, 100);

  const schemaPropsOf = (name) =>
    toolsResp.result.tools.find((t) => t.name === name).inputSchema.properties || {};
  for (const [toolName, requiredProps] of [
    ["pit_triage", ["report_json", "report", "report_path", "source", "file_path", "limit", "fields"]],
    ["pit_diff_report", ["prev_json", "prev_report", "prev_path", "curr_json", "curr_report", "curr_path"]],
    ["pit_shard_plan", ["shards", "shard_total", "shard_index", "prune_equivalents", "kinds", "source", "file_path"]],
    ["pit_coverage", ["source", "file_path", "probe_fn", "coverage_json", "coverage_map"]],
    ["pit_equivalents", ["source", "file_path", "kinds", "limit", "fields"]],
    ["pit_scan_diff", ["source", "file_path", "diff", "target_suffix", "kinds", "limit", "fields"]],
  ]) {
    const props = schemaPropsOf(toolName);
    for (const p of requiredProps) {
      check(`${toolName} schema advertises ${p}`, Boolean(props[p]));
    }
  }

  // 3. resources/list (5 resources) & resources/read
  const resListResp = await client.request("resources/list");
  const resUris = resListResp.result.resources.map((r) => r.uri);
  checkEq("resources/list count == 5", resUris.length, 5);
  for (const uri of [
    "alien-pit://llms.txt",
    "alien-pit://agents.md",
    "alien-pit://skill.md",
    "alien-pit://schema/report-v2.json",
    "alien-pit://schema/report-v3.json",
  ]) {
    check(`resources/list contains ${uri}`, resUris.includes(uri));
  }

  const llmsRead = await client.request("resources/read", { uri: "alien-pit://llms.txt" });
  check("read alien-pit://llms.txt contains alien-pit", llmsRead.result.contents[0].text.includes("alien-pit"));
  checkEq("llms.txt mimeType", llmsRead.result.contents[0].mimeType, "text/plain");

  const skillRead = await client.request("resources/read", { uri: "alien-pit://skill.md" });
  check("read alien-pit://skill.md has v2.0.0 frontmatter",
    skillRead.result.contents[0].text.includes("name: alien-pit") &&
    skillRead.result.contents[0].text.includes("v2.0.0") &&
    skillRead.result.contents[0].text.includes("15 mutator families"));

  const agentsRead = await client.request("resources/read", { uri: "alien-pit://agents.md" });
  check("read alien-pit://agents.md non-empty", agentsRead.result.contents[0].text.includes("Hard Invariants"));

  const schemaV2Read = await client.request("resources/read", { uri: "alien-pit://schema/report-v2.json" });
  const schemaV2Obj = JSON.parse(schemaV2Read.result.contents[0].text);
  checkEq("schema v2 $schema Draft 2020-12", schemaV2Obj.$schema, "https://json-schema.org/draft/2020-12/schema");
  checkEq("schema v2 mimeType", schemaV2Read.result.contents[0].mimeType, "application/schema+json");

  const schemaV3Read = await client.request("resources/read", { uri: "alien-pit://schema/report-v3.json" });
  const schemaV3Obj = JSON.parse(schemaV3Read.result.contents[0].text);
  checkEq("schema v3 $schema Draft 2020-12", schemaV3Obj.$schema, "https://json-schema.org/draft/2020-12/schema");
  checkEq("schema v3 mimeType", schemaV3Read.result.contents[0].mimeType, "application/schema+json");
  for (const k of ALL_15_KINDS) {
    check(`schema v3 by_kind.properties has ${k}`, Boolean(schemaV3Obj.properties.by_kind.properties[k]));
    check(`schema v3 mutantKind enum has ${k}`, schemaV3Obj.$defs.mutantKind.enum.includes(k));
  }

  // Validate synthetic v2.0.0 report-v3 payload with all 15 families
  const emptyStats = { total: 0, killed: 0, timeout: 0, survived: 0, unviable: 0, score_bps: 10000 };
  const all15ByKind = Object.fromEntries(ALL_15_KINDS.map((k) => [k, emptyStats]));
  const v3SyntheticReport = {
    target: "lib/v20_demo.aln",
    total: 2,
    killed: 0,
    timeout: 0,
    survived: 2,
    unviable: 0,
    equivalent: 0,
    equivalent_pruned: 1,
    no_coverage: 1,
    suppressed: 0,
    score_bps: 0,
    test_strength_bps: 0,
    mutation_score_effective_bps: 0,
    threshold_bps: 8000,
    mutation_score_pct: 0,
    unviable_rate_bps: 0,
    unviable_rate_pct: 0,
    all_unviable: false,
    elapsed_ms: 15,
    cache_hits: 3,
    meets_threshold: false,
    by_kind: {
      ...all15ByKind,
      incr_decr: { total: 1, killed: 0, timeout: 0, survived: 1, unviable: 0, no_coverage: 1, score_bps: 0 },
      arg_swap: { total: 1, killed: 0, timeout: 0, survived: 1, unviable: 0, equivalent_pruned: 0, score_bps: 0 },
    },
    per_function: [
      {
        fn: "eval-all",
        total: 2,
        killed: 0,
        timeout: 0,
        survived: 2,
        unviable: 0,
        no_coverage: 1,
        score_bps: 0,
        test_strength_bps: 0,
      },
    ],
    shard: { index: 0, total: 4 },
    history_stats: { hits: 3, misses: 2, stale_pruned: 1, hit_rate_bps: 6000 },
    coverage: { enabled: true, map_path: "cov.json", tests_total: 4, avg_tests_per_mutant: 1.5 },
    attestation: { sha256: "0".repeat(64), tool_version: "2.0.0" },
    baseline: null,
    survived_mutants: [
      {
        id: 1, kind: "incr_decr", line: 7, col: 18, start: 100, end: 102, fn: "eval-all",
        orig: "10", repl: "11", source_line: "((fx> x 10) ...)",
        elapsed_ms: 0, repro_hint: "--lines 7 --kinds incr_decr",
        status: "no_coverage", coverage_tests: [], equivalent_reason: null,
        repro_cmd: "alien-pit run --target lib/v20_demo.aln --lines 7 --kinds incr_decr",
        suggested_assert: "Test boundary x = 10 vs 11",
      },
      {
        id: 2, kind: "arg_swap", line: 7, col: 28, start: 112, end: 122, fn: "eval-all",
        orig: "(fx- x y)", repl: "(fx- y x)", source_line: "(fx- x y)",
        elapsed_ms: 5, repro_hint: "--lines 7 --kinds arg_swap",
        status: "survived",
      },
    ],
    pr_comment_md: "### alien-pit Mutation Report",
  };
  const v3Errs = validateSchema(schemaV3Obj, schemaV3Obj, v3SyntheticReport);
  checkEq(`v2.0.0 15-family report conforms to report-v3.schema.json (${v3Errs.join("; ")})`, v3Errs.length, 0);

  // 4. prompts/list (3 prompts) & prompts/get
  const promptsResp = await client.request("prompts/list");
  const promptNames = promptsResp.result.prompts.map((p) => p.name);
  checkEq("prompts/list count == 3", promptNames.length, 3);
  check(
    "prompts/list has kill-survivors, pr-diff-gate, coverage-audit",
    promptNames.includes("kill-survivors") &&
    promptNames.includes("pr-diff-gate") &&
    promptNames.includes("coverage-audit")
  );

  const pKill = await client.request("prompts/get", {
    name: "kill-survivors",
    arguments: { target: "lib/demo.aln", test_cmd: "./test_demo" },
  });
  check(
    "prompts/get kill-survivors mentions pit_triage, pit_equivalents & repro_hint",
    pKill.result.messages[0].content.text.includes("pit_triage") &&
    pKill.result.messages[0].content.text.includes("pit_equivalents") &&
    pKill.result.messages[0].content.text.includes("repro_hint") &&
    pKill.result.messages[0].content.text.includes("pit:ignore-file")
  );

  const pPr = await client.request("prompts/get", {
    name: "pr-diff-gate",
    arguments: { target: "lib/demo.aln" },
  });
  check(
    "prompts/get pr-diff-gate mentions --diff-base, report_v3, pit_diff_report & --sarif",
    pPr.result.messages[0].content.text.includes("--diff-base origin/main") &&
    pPr.result.messages[0].content.text.includes("report_v3") &&
    pPr.result.messages[0].content.text.includes("pit_diff_report") &&
    pPr.result.messages[0].content.text.includes("--sarif")
  );

  const pCov = await client.request("prompts/get", {
    name: "coverage-audit",
    arguments: { target: "lib/demo.aln", probe_fn: "my-cov", shard_total: "6" },
  });
  check(
    "prompts/get coverage-audit mentions pit_coverage, NO_COVERAGE & pit_shard_plan",
    pCov.result.messages[0].content.text.includes("pit_coverage") &&
    pCov.result.messages[0].content.text.includes("my-cov") &&
    pCov.result.messages[0].content.text.includes("NO_COVERAGE") &&
    pCov.result.messages[0].content.text.includes("pit_shard_plan") &&
    pCov.result.messages[0].content.text.includes("--shard K/6")
  );

  // 5. pit_scan: full + all 15 families + fast/standard/strong/all presets + limit + fields
  const scanFull = await client.callTool("pit_scan", { source: sample });
  check("pit_scan full not error", !scanFull.isError);
  check("pit_scan total >= 7", scanFull.data.total >= 7);
  checkEq("pit_scan returned == total", scanFull.data.returned, scanFull.data.total);

  const scanProj = await client.callTool("pit_scan", {
    source: sample,
    limit: 2,
    fields: ["id", "line", "kind"],
  });
  checkEq("pit_scan limit=2 returned == 2", scanProj.data.returned, 2);
  checkEq("pit_scan limit=2 total preserved", scanProj.data.total, scanFull.data.total);
  checkEq("pit_scan projection keys exact", Object.keys(scanProj.data.mutants[0]).sort().join(","), "id,kind,line");

  const scanAll15 = await client.callTool("pit_scan", { source: all15Sample, kinds: ["all"] });
  check("pit_scan kinds=[all] succeeds", !scanAll15.isError);
  const foundKinds = new Set(scanAll15.data.mutants.map((m) => m.kind));
  for (const k of ALL_15_KINDS) {
    check(`pit_scan all15 discovers family '${k}'`, foundKinds.has(k));
  }

  const scanFast = await client.callTool("pit_scan", { source: all15Sample, kinds: ["fast"] });
  check("pit_scan kinds=[fast] only boundary/cond_neg",
    !scanFast.isError &&
    scanFast.data.mutants.every((m) => m.kind === "boundary" || m.kind === "cond_neg"));

  const scanStd = await client.callTool("pit_scan", { source: all15Sample, kinds: ["standard"] });
  check("pit_scan kinds=[standard] only 6 core families",
    !scanStd.isError &&
    scanStd.data.mutants.every((m) => STANDARD_6.includes(m.kind)) &&
    scanStd.data.total > scanFast.data.total);

  const scanStrong = await client.callTool("pit_scan", { source: all15Sample, kinds: ["strong"] });
  check("pit_scan kinds=[strong] only 9 families (strictly < all 15)",
    !scanStrong.isError &&
    scanStrong.data.mutants.every((m) => STRONG_9.includes(m.kind)) &&
    scanStrong.data.total > scanStd.data.total &&
    scanStrong.data.total < scanAll15.data.total);

  const scanCsv = await client.callTool("pit_scan", {
    source: all15Sample,
    kinds: "incr_decr,negate_arith,arg_swap,str_const,float_const,cond_drop",
  });
  check("pit_scan CSV new 6 families succeeds",
    !scanCsv.isError &&
    scanCsv.data.mutants.every((m) => !STRONG_9.includes(m.kind)) &&
    scanCsv.data.total > 0);

  // 6. pit_scan_diff: matching suffix + collision guard + kinds filter
  const matchDiff =
    "--- a/lib/demo.aln\n" +
    "+++ b/lib/demo.aln\n" +
    "@@ -5 +5 @@\n" +
    "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
  const diffHit = await client.callTool("pit_scan_diff", {
    source: sample,
    diff: matchDiff,
    target_suffix: "demo.aln",
    fields: ["id", "line", "kind", "orig", "repl"],
  });
  check("pit_scan_diff matching suffix not error", !diffHit.isError);
  checkEq("pit_scan_diff matching suffix total == full", diffHit.data.total, scanFull.data.total);

  const diffFast = await client.callTool("pit_scan_diff", {
    source: sample,
    diff: matchDiff,
    target_suffix: "demo.aln",
    kinds: ["fast"],
  });
  check("pit_scan_diff kinds=[fast] filters correctly",
    !diffFast.isError &&
    diffFast.data.total > 0 &&
    diffFast.data.total < diffHit.data.total &&
    diffFast.data.mutants.every((m) => m.kind === "boundary" || m.kind === "cond_neg"));

  const collDiff =
    "--- a/lib/bar_demo.aln\n" +
    "+++ b/lib/bar_demo.aln\n" +
    "@@ -5 +5 @@\n" +
    "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
  const diffColl = await client.callTool("pit_scan_diff", {
    source: sample,
    diff: collDiff,
    target_suffix: "demo.aln",
  });
  check("pit_scan_diff collision guard not error", !diffColl.isError);
  checkEq("pit_scan_diff bar_demo.aln does NOT match demo.aln", diffColl.data.total, 0);

  // 7. pit_apply_mutant: valid + OOB isError: true
  const applied = await client.callTool("pit_apply_mutant", { source: sample, mutant_id: 1 });
  check("pit_apply_mutant id=1 succeeds", !applied.isError);
  checkEq("pit_apply_mutant id=1 echoes mutant_id", applied.data.mutant_id, 1);
  check("pit_apply_mutant patched_source differs", applied.data.patched_source !== sample);

  const appliedOob = await client.callTool("pit_apply_mutant", { source: sample, mutant_id: 99999 });
  check("pit_apply_mutant OOB returns isError: true", appliedOob.isError === true);

  const appliedZero = await client.callTool("pit_apply_mutant", { source: sample, mutant_id: 0 });
  check("pit_apply_mutant id=0 returns isError: true", appliedZero.isError === true);

  // 8. pit_emit_schemata: verifies Balanced O(log K) Full-Call wrapping
  const schem = await client.callTool("pit_emit_schemata", {
    source: all15Sample,
    id_expr: "(pit-active-id)",
  });
  check("pit_emit_schemata succeeds", !schem.isError);
  check(
    "pit_emit_schemata emits balanced (fx<= (pit-active-id) dispatch",
    schem.data.schemata_source.includes("(fx<= (pit-active-id)") ||
    schem.data.schemata_source.includes("(fx= (pit-active-id)")
  );

  // 9. pit_score: 7500 bps + threshold + negative error
  const sc75 = await client.callTool("pit_score", {
    killed: 2,
    timeout: 1,
    survived: 1,
    min_score_bps: 7500,
  });
  check("pit_score(2,1,1) succeeds", !sc75.isError);
  checkEq("pit_score(2,1,1).score_bps == 7500", sc75.data.score_bps, 7500);
  checkEq("pit_score(2,1,1).mutation_score_pct == 75", sc75.data.mutation_score_pct, 75);
  checkEq("pit_score(2,1,1,7500).meets_threshold == true", sc75.data.meets_threshold, true);

  const scFailGate = await client.callTool("pit_score", {
    killed: 2,
    timeout: 1,
    survived: 1,
    min_score_bps: 8000,
  });
  checkEq("pit_score(2,1,1,8000).meets_threshold == false", scFailGate.data.meets_threshold, false);

  const scNeg = await client.callTool("pit_score", { killed: -1, survived: 0 });
  check("pit_score negative returns isError: true", scNeg.isError === true);

  // R9 #13: i32 wraparound & min_score_bps bounds
  for (const [label, badScoreArgs] of [
    ["killed=4294967296", { killed: 4294967296, survived: 0 }],
    ["timeout=2147483648", { killed: 1, timeout: 2147483648, survived: 0 }],
    ["survived=4294967296", { killed: 1, survived: 4294967296 }],
    ["min_score_bps=10001", { killed: 1, survived: 0, min_score_bps: 10001 }],
    ["min_score_bps=-1", { killed: 1, survived: 0, min_score_bps: -1 }],
  ]) {
    const res = await client.callTool("pit_score", badScoreArgs);
    check(`pit_score rejects ${label} with isError: true`, res.isError === true);
  }
  const scMaxI32 = await client.callTool("pit_score", { killed: 2147483647, survived: 0 });
  check("pit_score accepts INT32_MAX killed without wrap",
    !scMaxI32.isError && scMaxI32.data.score_bps === 10000);

  // 9b. NEW v2.0.0 WASM v3 tool: pit_equivalents
  const equivRes = await client.callTool("pit_equivalents", {
    source: all15Sample,
    fields: ["id", "line", "kind", "reason"],
  });
  check("pit_equivalents succeeds", !equivRes.isError);
  check("pit_equivalents finds identity-add-sub-zero",
    equivRes.data.total >= 1 &&
    equivRes.data.equivalents.some((e) => e.reason === "identity-add-sub-zero"));
  checkEq("pit_equivalents fields projection exact",
    Object.keys(equivRes.data.equivalents[0]).sort().join(","),
    "id,kind,line,reason");

  const equivNegRes = await client.callTool("pit_equivalents", {
    source: "(def g ((x i64)) -> i64 (fx+ 0 x))",
  });
  check("pit_equivalents negative (fx+ 0 x) yields 0 equivalents",
    !equivNegRes.isError && equivNegRes.data.total === 0);

  // 9c. NEW v2.0.0 WASM v3 tool: pit_coverage
  const covRes = await client.callTool("pit_coverage", {
    source: all15Sample,
    probe_fn: "my-cov-hit",
  });
  check("pit_coverage succeeds", !covRes.isError);
  checkEq("pit_coverage echoes probe_fn", covRes.data.probe_fn, "my-cov-hit");
  check("pit_coverage injects (my-cov-hit 0) and (my-cov-hit 1)",
    covRes.data.instrumented_source.includes("(my-cov-hit 0)") &&
    covRes.data.instrumented_source.includes("(my-cov-hit 1)"));
  checkEq("pit_coverage preserves line count verbatim",
    covRes.data.instrumented_source.split("\n").length,
    all15Sample.split("\n").length);

  const covBad = await client.callTool("pit_coverage", { source: sample, probe_fn: "   " });
  check("pit_coverage blank probe_fn returns isError: true", covBad.isError === true);

  // R9 #3: strict probe_fn identifier validation (blocks Alien code injection)
  for (const [label, badProbe] of [
    ["injection payload", 'p 0))) (system "echo PWN") (let ((_x (p'],
    ["space", "my cov"],
    ["parens", "cov(1)"],
    ["quote", 'cov"x'],
    ["semicolon", "cov;x"],
    ["hash", "cov#x"],
    ["backslash", "cov\\x"],
    ["leading digit", "1cov"],
    ["length 65", "a".repeat(65)],
    ["empty", ""],
  ]) {
    const res = await client.callTool("pit_coverage", { source: sample, probe_fn: badProbe });
    check(`pit_coverage rejects bad probe_fn (${label}) with isError: true`, res.isError === true);
  }
  for (const goodProbe of ["_cov_1/hit?!", "a".repeat(64)]) {
    const res = await client.callTool("pit_coverage", { source: sample, probe_fn: goodProbe });
    check(`pit_coverage accepts valid probe_fn len=${goodProbe.length}`,
      !res.isError && res.data.instrumented_source.includes(`(${goodProbe} 0)`));
  }

  // R9 #10: pit_coverage summary mode with coverage_json / coverage_map
  const covSummaryInline = await client.callTool("pit_coverage", {
    source: sample,
    coverage_json: { entries: [{ fn: "bounded", line: 0, tests: ["t1"] }] },
  });
  check("pit_coverage coverage_json summary covers all mutants in bounded",
    !covSummaryInline.isError &&
    covSummaryInline.data.mode === "summary" &&
    covSummaryInline.data.total_mutants === scanFull.data.total &&
    covSummaryInline.data.covered === scanFull.data.total &&
    covSummaryInline.data.no_coverage === 0 &&
    covSummaryInline.data.coverage_bps === 10000);

  const covSummaryBare = await client.callTool("pit_coverage", {
    source: sample,
    coverage_json: JSON.stringify([{ fn: "other-fn", line: 0, tests: ["t1"] }]),
  });
  check("pit_coverage bare array coverage_json reports 0% covered",
    !covSummaryBare.isError &&
    covSummaryBare.data.mode === "summary" &&
    covSummaryBare.data.covered === 0 &&
    covSummaryBare.data.no_coverage === scanFull.data.total &&
    covSummaryBare.data.coverage_bps === 0);

  const covBadJson = await client.callTool("pit_coverage", {
    source: sample,
    coverage_json: "{CORRUPT",
  });
  check("pit_coverage malformed coverage_json fails closed with isError: true",
    covBadJson.isError === true);

  const covTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alien-pit-mcp-cov-"));
  try {
    const covMapPath = path.join(covTmpDir, "cov.json");
    fs.writeFileSync(
      covMapPath,
      JSON.stringify({ entries: [{ fn: "bounded", line: 5, tests: ["t_line5"] }] }),
      "utf8"
    );
    const covMapRes = await client.callTool("pit_coverage", {
      source: sample,
      coverage_map: covMapPath,
    });
    check("pit_coverage coverage_map file path summary succeeds",
      !covMapRes.isError &&
      covMapRes.data.mode === "summary" &&
      covMapRes.data.covered > 0 &&
      covMapRes.data.total_mutants === scanFull.data.total);
  } finally {
    fs.rmSync(covTmpDir, { recursive: true, force: true });
  }

  // 9d. NEW v2.0.0 tool: pit_triage
  const triageRes = await client.callTool("pit_triage", {
    report: {
      target: "lib/demo15.aln",
      survived_mutants: [
        { id: 10, kind: "arith", fn: "f", line: 3, col: 5, orig: "fx+", repl: "fx-", status: "survived" },
        { id: 11, kind: "cond_neg", fn: "f", line: 5, col: 5, orig: "fx<", repl: "fx>=", status: "survived" },
        { id: 12, kind: "incr_decr", fn: "g", line: 2, col: 9, orig: "1", repl: "2", status: "no_coverage" },
      ],
    },
    fields: ["rank", "id", "priority", "status", "kind"],
  });
  check("pit_triage succeeds", !triageRes.isError);
  checkEq("pit_triage total_actionable == 3", triageRes.data.total_actionable, 3);
  checkEq("pit_triage ranks P0 no_coverage first", triageRes.data.items[0].priority, "P0");
  checkEq("pit_triage P0 item id == 12", triageRes.data.items[0].id, 12);
  checkEq("pit_triage ranks P1 cond_neg second", triageRes.data.items[1].priority, "P1");
  checkEq("pit_triage ranks P2 arith third", triageRes.data.items[2].priority, "P2");
  checkEq("pit_triage fields projection exact",
    Object.keys(triageRes.data.items[0]).sort().join(","),
    "id,kind,priority,rank,status");

  const triageLim = await client.callTool("pit_triage", {
    report: JSON.stringify(v3SyntheticReport),
    limit: 1,
  });
  check("pit_triage accepts JSON string + limit=1",
    !triageLim.isError && triageLim.data.total_actionable === 2 && triageLim.data.returned === 1);

  const triageBad = await client.callTool("pit_triage", { report: "{bad json" });
  check("pit_triage invalid JSON returns isError: true", triageBad.isError === true);

  // R9 #10 & #13: pit_triage canonical report_json + source + CSV fields + strict array/integer checks
  const triageCanon = await client.callTool("pit_triage", {
    report_json: JSON.stringify({
      target: "demo.aln",
      survived_mutants: [
        { id: 7, kind: "boundary", fn: "bounded", line: 5, col: 10, status: "survived" },
      ],
    }),
    source: sample,
    fields: "rank,id,line,source_line",
  });
  check("pit_triage accepts canonical report_json + source + CSV fields",
    !triageCanon.isError &&
    triageCanon.data.items.length === 1 &&
    triageCanon.data.items[0].source_line.includes("fx>="));

  const triageBadSrc = await client.callTool("pit_triage", {
    report_json: { target: "demo.aln", survived_mutants: [] },
    file_path: path.join(os.tmpdir(), "nonexistent-alien-pit-src-r9.aln"),
  });
  check("pit_triage rejects unreadable file_path with isError: true", triageBadSrc.isError === true);

  for (const [label, badRep] of [
    ["non-array survived_mutants", { target: "a.aln", survived_mutants: "NOT_AN_ARRAY" }],
    ["string id", { target: "a.aln", survived_mutants: [{ id: "abc", line: 1, col: 1 }] }],
    ["string line", { target: "a.aln", survived_mutants: [{ id: 1, line: "xyz", col: 1 }] }],
    ["null col", { target: "a.aln", survived_mutants: [{ id: 1, line: 1, col: null }] }],
    ["float id", { target: "a.aln", survived_mutants: [{ id: 1.5, line: 1, col: 1 }] }],
  ]) {
    const res = await client.callTool("pit_triage", { report_json: badRep });
    check(`pit_triage rejects ${label} with isError: true`, res.isError === true);
  }

  // 9e. NEW v2.0.0 WASM v3 tool: pit_diff_report
  const prevRep = {
    score_bps: 8000,
    total: 10,
    killed: 8,
    survived: 2,
    survived_mutants: [{ fn: "f", line: 4, kind: "boundary" }],
  };
  const currRegress = {
    score_bps: 7000,
    total: 10,
    killed: 7,
    survived: 3,
    survived_mutants: [
      { fn: "f", line: 4, kind: "boundary" },
      { fn: "g", line: 9, kind: "cond_neg" },
    ],
  };
  const diffReg = await client.callTool("pit_diff_report", {
    prev_report: prevRep,
    curr_report: currRegress,
  });
  check("pit_diff_report regression succeeds", !diffReg.isError);
  checkEq("pit_diff_report valid == true", diffReg.data.valid, true);
  checkEq("pit_diff_report score_delta_bps == -1000", diffReg.data.score_delta_bps, -1000);
  checkEq("pit_diff_report new_survivors_count == 1", diffReg.data.new_survivors_count, 1);
  checkEq("pit_diff_report regressed == true", diffReg.data.regressed, true);

  const diffImp = await client.callTool("pit_diff_report", {
    prev_report: currRegress,
    curr_report: prevRep,
  });
  check("pit_diff_report improvement regressed == false",
    !diffImp.isError && diffImp.data.valid === true && diffImp.data.regressed === false && diffImp.data.fixed_survivors_count === 1);

  const diffBad = await client.callTool("pit_diff_report", {
    prev_report: "{invalid",
    curr_report: prevRep,
  });
  check("pit_diff_report malformed JSON fails closed (valid=false, regressed=true)",
    !diffBad.isError && diffBad.data.valid === false && diffBad.data.regressed === true);

  // R9 #10: pit_diff_report canonical prev_json / curr_json
  const diffCanon = await client.callTool("pit_diff_report", {
    prev_json: JSON.stringify(prevRep),
    curr_json: JSON.stringify(currRegress),
  });
  check("pit_diff_report accepts canonical prev_json & curr_json",
    !diffCanon.isError &&
    diffCanon.data.valid === true &&
    diffCanon.data.score_delta_bps === -1000 &&
    diffCanon.data.regressed === true);

  // 9f. NEW v2.0.0 WASM v3 tool: pit_shard_plan
  const shardRes = await client.callTool("pit_shard_plan", {
    source: all15Sample,
    shard_total: 4,
    shard_index: 2,
  });
  check("pit_shard_plan succeeds", !shardRes.isError);
  checkEq("pit_shard_plan shard_total == 4", shardRes.data.shard_total, 4);
  checkEq("pit_shard_plan shards.length == 4", shardRes.data.shards.length, 4);
  const shardSum = shardRes.data.shards.reduce((acc, s) => acc + s.count, 0);
  checkEq("pit_shard_plan sum == scanAll15.total", shardSum, scanAll15.data.total);
  checkEq("pit_shard_plan selected_shard spec == 2/4", shardRes.data.selected_shard.spec, "2/4");

  const shardFilt = await client.callTool("pit_shard_plan", {
    source: all15Sample,
    shard_total: 3,
    kinds: ["fast"],
  });
  const shardFiltSum = shardFilt.data.shards.reduce((acc, s) => acc + s.count, 0);
  checkEq("pit_shard_plan filtered sum == scanFast.total", shardFiltSum, scanFast.data.total);

  const shardBad = await client.callTool("pit_shard_plan", {
    source: all15Sample,
    shard_total: 4,
    shard_index: 4,
  });
  check("pit_shard_plan OOB shard_index returns isError: true", shardBad.isError === true);

  // R9 #10: pit_shard_plan canonical shards + prune_equivalents + conflict guard
  const shardCanon = await client.callTool("pit_shard_plan", {
    source: all15Sample,
    shards: 4,
    shard_index: 1,
  });
  const shardCanonSum = shardCanon.data.shards.reduce((acc, s) => acc + s.count, 0);
  check("pit_shard_plan canonical shards alias matches shard_total",
    !shardCanon.isError &&
    shardCanon.data.shard_total === 4 &&
    shardCanonSum === scanAll15.data.total &&
    shardCanon.data.selected_shard.spec === "1/4");

  const shardPruned = await client.callTool("pit_shard_plan", {
    source: all15Sample,
    shards: 3,
    prune_equivalents: true,
  });
  const shardPrunedSum = shardPruned.data.shards.reduce((acc, s) => acc + s.count, 0);
  check("pit_shard_plan prune_equivalents=true excludes equivalents",
    !shardPruned.isError &&
    shardPruned.data.equivalent_pruned >= 1 &&
    shardPruned.data.total_mutants === scanAll15.data.total - shardPruned.data.equivalent_pruned &&
    shardPrunedSum === shardPruned.data.total_mutants);

  const shardConflict = await client.callTool("pit_shard_plan", {
    source: all15Sample,
    shards: 2,
    shard_total: 4,
  });
  check("pit_shard_plan rejects conflicting shards & shard_total", shardConflict.isError === true);

  // R9 #10: pit_run adaptive_timeout integer 0..100 & schema_v3/report_v3 validation (works with or without native CLI)
  for (const [label, badRunArgs] of [
    ["adaptive_timeout=1.5", { target: "demo.aln", test_cmd: "true", adaptive_timeout: 1.5 }],
    ["adaptive_timeout=-1", { target: "demo.aln", test_cmd: "true", adaptive_timeout: -1 }],
    ["adaptive_timeout=101", { target: "demo.aln", test_cmd: "true", adaptive_timeout: 101 }],
    ["adaptive_timeout=999999", { target: "demo.aln", test_cmd: "true", adaptive_timeout: 999999 }],
    ["conflicting report_v3/schema_v3", { target: "demo.aln", test_cmd: "true", report_v3: true, schema_v3: false }],
  ]) {
    const res = await client.callTool("pit_run", badRunArgs);
    check(`pit_run rejects ${label} with isError: true`, res.isError === true);
  }

  // 10 & 11. Native CLI tools (`pit_scan_dir`, `pit_run`)
  if (NATIVE_PIT_AVAILABLE) {
    const dirScan = await client.callTool("pit_scan_dir", { dir: "lib", top: 5 });
    check("pit_scan_dir(lib) succeeds", !dirScan.isError);
    check("pit_scan_dir(lib) finds >= 1 file", dirScan.data.total_files >= 1);
    check("pit_scan_dir(lib) finds > 1000 mutants", dirScan.data.total_mutants > 1000);
    checkEq("pit_scan_dir(lib) top file is pit_core.aln", dirScan.data.files[0].path, "pit_core.aln");

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alien-pit-mcp-e2e-"));
    try {
      const modPath = path.join(tmpDir, "demo.aln");
      const origPath = path.join(tmpDir, "demo.orig");
      const modSrc = `(export check-x)\n(def check-x ((x i64)) -> bool (fx< x 10))\n`;
      fs.writeFileSync(modPath, modSrc, "utf8");
      fs.writeFileSync(origPath, modSrc, "utf8");

      const runRes = await client.callTool("pit_run", {
        target: "demo.aln",
        test_cmd: "sleep 0.01; if cmp -s demo.aln demo.orig; then exit 0; else exit 1; fi",
        mode: "patch",
        kinds: "fast",
        min_score_bps: 8000,
        cwd: tmpDir,
      });
      check("pit_run live E2E succeeds", !runRes.isError);
      checkEq("pit_run exit_code == 0", runRes.data.exit_code, 0);
      check("pit_run elapsed_ms > 0", typeof runRes.data.elapsed_ms === "number" && runRes.data.elapsed_ms > 0);
      checkEq("pit_run score_bps == 10000", runRes.data.score_bps, 10000);
      checkEq("pit_run auto-restored target byte-for-byte", fs.readFileSync(modPath, "utf8"), modSrc);

      const { exit_code: _ec, ...liveReport } = runRes.data;
      const liveErrs = validateSchema(schemaV3Obj, schemaV3Obj, liveReport);
      checkEq(`live pit_run JSON conforms to report-v3.schema.json (${liveErrs.join("; ")})`, liveErrs.length, 0);

      const gateFail = await client.callTool("pit_run", {
        target: "demo.aln",
        test_cmd: "sleep 0.01; exit 0",
        mode: "patch",
        kinds: "fast",
        min_score_bps: 8000,
        cwd: tmpDir,
      });
      check("pit_run exit_code=2 not RPC/tool crash", !gateFail.isError);
      checkEq("pit_run gate fail exit_code == 2", gateFail.data.exit_code, 2);
      checkEq("pit_run gate fail meets_threshold == false", gateFail.data.meets_threshold, false);
      check(
        "pit_run gate fail lists survivors with repro_hint",
        gateFail.data.survived_mutants.length >= 2 &&
        gateFail.data.survived_mutants[0].repro_hint.includes("--lines")
      );

      // R9 #10: pit_run live canonical schema_v3 + integer adaptive_timeout boundaries (0 and 100)
      const runCanonV3 = await client.callTool("pit_run", {
        target: "demo.aln",
        test_cmd: "sleep 0.01; if cmp -s demo.aln demo.orig; then exit 0; else exit 1; fi",
        mode: "patch",
        kinds: "fast",
        schema_v3: true,
        adaptive_timeout: 0,
        cwd: tmpDir,
      });
      check("pit_run live schema_v3=true & adaptive_timeout=0 succeeds",
        !runCanonV3.isError && runCanonV3.data.exit_code === 0 && Boolean(runCanonV3.data.attestation));

      const runAdapt100 = await client.callTool("pit_run", {
        target: "demo.aln",
        test_cmd: "sleep 0.01; if cmp -s demo.aln demo.orig; then exit 0; else exit 1; fi",
        mode: "patch",
        kinds: "fast",
        adaptive_timeout: 100,
        cwd: tmpDir,
      });
      check("pit_run live adaptive_timeout=100 succeeds",
        !runAdapt100.isError && runAdapt100.data.exit_code === 0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } else {
    const dirErr = await client.callTool("pit_scan_dir", { dir: "lib", top: 5 });
    check("pit_scan_dir degrades cleanly with isError: true when native CLI absent",
      dirErr.isError === true && typeof dirErr.data.error === "string");
    const runErr = await client.callTool("pit_run", { target: "lib/pit_core.aln", test_cmd: "true" });
    check("pit_run degrades cleanly with isError: true when native CLI absent",
      runErr.isError === true && typeof runErr.data.error === "string");
  }

  // 12. 100x rapid pit_scan calls confirming fast response & zero crash
  const t0 = performance.now();
  for (let i = 0; i < 100; i++) {
    const r = await client.callTool("pit_scan", {
      source: sample,
      fields: ["id", "kind"],
    });
    if (r.isError || r.data.total !== scanFull.data.total) {
      assert.fail(`rapid pit_scan iter ${i} failed: ${JSON.stringify(r)}`);
    }
  }
  const dt = performance.now() - t0;
  check(`100x rapid pit_scan calls fast & zero crash (${dt.toFixed(1)}ms)`, dt < 10000);

  // 13. Backward-compatibility: v1.x benchmarks conform to BOTH report-v2 and report-v3 schemas
  const selfBench = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "benchmarks", "self_mutation_pit_core.json"), "utf8")
  );
  checkEq("self_mutation_pit_core.json conforms to report-v2",
    validateSchema(schemaV2Obj, schemaV2Obj, selfBench).length, 0);
  checkEq("self_mutation_pit_core.json conforms to report-v3",
    validateSchema(schemaV3Obj, schemaV3Obj, selfBench).length, 0);

  const candleBench = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "benchmarks", "demo_alien_candle_ac_shape.json"), "utf8")
  );
  checkEq("demo_alien_candle_ac_shape.json conforms to report-v2",
    validateSchema(schemaV2Obj, schemaV2Obj, candleBench).length, 0);
  checkEq("demo_alien_candle_ac_shape.json conforms to report-v3",
    validateSchema(schemaV3Obj, schemaV3Obj, candleBench).length, 0);

  // 14. Validate docs/mcp-configs.json, server.json, site/.well-known/mcp.json v2.0.0 metadata
  const mcpCfgs = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "docs", "mcp-configs.json"), "utf8"));
  checkEq("mcp-configs.json version == 2.0.0", mcpCfgs.version, "2.0.0");
  checkEq("mcp-configs.json tools == 12", mcpCfgs.counts.tools, 12);
  checkEq("mcp-configs.json resources == 5", mcpCfgs.counts.resources, 5);
  checkEq("mcp-configs.json prompts == 3", mcpCfgs.counts.prompts, 3);
  checkEq("mcp-configs.json mutator_families == 15", mcpCfgs.counts.mutator_families, 15);
  checkEq("mcp-configs.json cabi_symbols == 13", mcpCfgs.counts.cabi_symbols, 13);
  checkEq("mcp-configs.json wasm_exports == 12", mcpCfgs.counts.wasm_exports, 12);
  checkEq("mcp-configs.json wasm_raw_bytes == 116709", mcpCfgs.counts.wasm_raw_bytes, 116709);
  for (const c of ["claude_code", "antigravity", "cursor", "codex", "windsurf"]) {
    const entry = mcpCfgs.clients && mcpCfgs.clients[c];
    check(`mcp-configs.json includes ${c}`, Boolean(entry));
    check(`mcp-configs.json ${c} includes native_binary`, Boolean(entry && entry.native_binary));
    check(`mcp-configs.json ${c} includes WASM npx & local`, Boolean(entry && entry.npx && entry.local));
  }

  const serverJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "server.json"), "utf8"));
  checkEq("server.json version == 2.0.0", serverJson.version, "2.0.0");
  check("server.json description <= 100 chars", serverJson.description.length <= 100);
  checkEq("server.json tools length == 12", serverJson._meta["io.modelcontextprotocol.registry/publisher-provided"].tools.length, 12);

  const wellKnownMcp = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "site", ".well-known", "mcp.json"), "utf8"));
  checkEq(".well-known/mcp.json version == 2.0.0", wellKnownMcp.version, "2.0.0");
  checkEq(".well-known/mcp.json tools length == 12", wellKnownMcp.tools.length, 12);
  checkEq(".well-known/mcp.json resources length == 5", wellKnownMcp.resources.length, 5);
  checkEq(".well-known/mcp.json prompts length == 3", wellKnownMcp.prompts.length, 3);
  checkEq(".well-known/mcp.json mutator_families length == 15", wellKnownMcp.mutator_families.length, 15);

  // 14b. Native Pure-Alien Binary MCP (`build/alien-pit mcp`) — handles v1.1.0 OR v2.0.0 gracefully
  let nativeMcpStatus = "skip";
  if (NATIVE_PIT_AVAILABLE && versionAtLeast(NATIVE_PIT_VERSION, 1, 1, 0)) {
    const nativeClient = new McpStdioClient(NATIVE_PIT_BIN, ["mcp"]);
    try {
      const nInit = await nativeClient.request("initialize", {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "test-native-mcp", version: "2.0.0" },
      });
      checkEq("native mcp initialize protocolVersion", nInit.result.protocolVersion, "2024-11-05");
      checkEq("native mcp serverInfo.version matches CLI version", nInit.result.serverInfo.version, NATIVE_PIT_VERSION.raw);
      nativeClient.notify("notifications/initialized");

      const nPing = await nativeClient.request("ping");
      checkEq("native mcp ping returns {}", JSON.stringify(nPing.result), "{}");

      const nTools = await nativeClient.request("tools/list");
      const nToolNames = nTools.result.tools.map((t) => t.name);
      check("native mcp tools/list advertises pit_scan & pit_run",
        nToolNames.includes("pit_scan") && nToolNames.includes("pit_run"));

      if (versionAtLeast(NATIVE_PIT_VERSION, 2, 0, 0)) {
        checkEq("native mcp v2.0.0 tools/list count == 12", nToolNames.length, 12);
        const nScan = await nativeClient.callTool("pit_scan", { source: all15Sample, kinds: ["all"] });
        check("native mcp v2.0.0 pit_scan succeeds", !nScan.isError);
        const nFound = new Set(nScan.data.mutants.map((m) => m.kind));
        check("native mcp v2.0.0 discovers new family incr_decr & arg_swap",
          nFound.has("incr_decr") && nFound.has("arg_swap"));
        nativeMcpStatus = "live-v2.0.0";
      } else {
        const nScan = await nativeClient.callTool("pit_scan", { source: sample });
        check("native mcp v1.x pit_scan succeeds", !nScan.isError && nScan.data.total >= 7);
        nativeMcpStatus = `live-v${NATIVE_PIT_VERSION.raw}`;
      }
    } finally {
      await nativeClient.close();
    }
  }

  // 15. Verify Content-Length framing & R9 #13 framing DoS/header edge cases on fresh invocations
  const runRawInput = (rawBytes) =>
    new Promise((resolve, reject) => {
      const p = spawn(SERVER_PATH, [], { cwd: REPO_ROOT, stdio: ["pipe", "pipe", "pipe"] });
      let out = "";
      let err = "";
      p.stdout.on("data", (d) => (out += d.toString("utf8")));
      p.stderr.on("data", (d) => (err += d.toString("utf8")));
      p.on("error", reject);
      p.on("exit", (code) => {
        if (code !== 0) reject(new Error(`Framing server exited ${code}: ${err}`));
        else resolve(out);
      });
      p.stdin.end(rawBytes);
    });

  const parseContentLengthResponses = (raw) => {
    const msgs = [];
    let pos = 0;
    while (pos < raw.length) {
      const sep = raw.indexOf("\r\n\r\n", pos);
      if (sep === -1) break;
      const hdr = raw.slice(pos, sep);
      const m = /content-length:\s*(\d+)/i.exec(hdr);
      if (!m) break;
      const len = Number.parseInt(m[1], 10);
      const bodyStart = sep + 4;
      const bodyBuf = Buffer.from(raw.slice(bodyStart), "utf8");
      msgs.push(JSON.parse(bodyBuf.subarray(0, len).toString("utf8")));
      const byteConsumed = Buffer.byteLength(raw.slice(0, bodyStart), "utf8") + len;
      const fullBuf = Buffer.from(raw, "utf8");
      raw = fullBuf.subarray(byteConsumed).toString("utf8");
      pos = 0;
    }
    return msgs;
  };

  const pingBody = JSON.stringify({ jsonrpc: "2.0", id: 42, method: "ping" });
  const clOut = await runRawInput(`Content-Length: ${Buffer.byteLength(pingBody, "utf8")}\r\n\r\n${pingBody}`);
  check("Content-Length framing replies with Content-Length header & id=42",
    clOut.startsWith("Content-Length:") && clOut.includes('"id":42') && clOut.includes('"result":{}'));

  // Content-Type BEFORE Content-Length (mixed case)
  const ctBody = JSON.stringify({ jsonrpc: "2.0", id: 7, method: "ping" });
  const ctOut = await runRawInput(
    `cOnTeNt-TyPe: application/vscode-jsonrpc; charset=utf-8\r\nCoNtEnT-LeNgTh: ${Buffer.byteLength(ctBody, "utf8")}\r\n\r\n${ctBody}`
  );
  const ctMsgs = parseContentLengthResponses(ctOut);
  checkEq("Content-Type before Content-Length returns 1 response id=7", ctMsgs.length, 1);
  checkEq("Content-Type before Content-Length result={}", JSON.stringify(ctMsgs[0].result), "{}");

  // Duplicate conflicting Content-Length headers -> single -32600
  const dupOut = await runRawInput(
    `Content-Length: 10\r\nContent-Length: 20\r\n\r\n{"id":1}\n`
  );
  const dupMsgs = parseContentLengthResponses(dupOut);
  checkEq("Conflicting duplicate Content-Length returns exactly 1 error", dupMsgs.length, 1);
  checkEq("Conflicting duplicate Content-Length error code == -32600", dupMsgs[0].error.code, -32600);

  // Content-Length: -1\r\n\r\n{} -> EXACTLY ONE -32600 error (no spurious second error on {})
  const negClOut = await runRawInput(`Content-Length: -1\r\n\r\n{}`);
  const negClMsgs = parseContentLengthResponses(negClOut);
  checkEq("Content-Length: -1 returns EXACTLY 1 response", negClMsgs.length, 1);
  checkEq("Content-Length: -1 error code == -32600", negClMsgs[0].error.code, -32600);

  // Resync after Content-Length: -1\r\n\r\n{}\r\n followed by valid framed ping
  const resyncPing = JSON.stringify({ jsonrpc: "2.0", id: 88, method: "ping" });
  const resyncOut = await runRawInput(
    `Content-Length: -1\r\n\r\n{}\r\nContent-Length: ${Buffer.byteLength(resyncPing, "utf8")}\r\n\r\n${resyncPing}`
  );
  const resyncMsgs = parseContentLengthResponses(resyncOut);
  checkEq("Resync after Content-Length: -1 returns 2 responses", resyncMsgs.length, 2);
  checkEq("Resync first response code == -32600", resyncMsgs[0].error.code, -32600);
  checkEq("Resync second response id == 88", resyncMsgs[1].id, 88);

  // Oversized Content-Length (> 8 MiB) -> single -32600
  const bigClOut = await runRawInput(`Content-Length: 99999999\r\n\r\n`);
  const bigClMsgs = parseContentLengthResponses(bigClOut);
  checkEq("Oversized Content-Length returns exactly 1 error", bigClMsgs.length, 1);
  checkEq("Oversized Content-Length error code == -32600", bigClMsgs[0].error.code, -32600);

  // Overflowing Content-Length (> MAX_SAFE_INTEGER) -> single -32600
  const ovfClOut = await runRawInput(`Content-Length: 99999999999999999999999999\r\n\r\n{}`);
  const ovfClMsgs = parseContentLengthResponses(ovfClOut);
  checkEq("Overflowing Content-Length returns exactly 1 error", ovfClMsgs.length, 1);
  checkEq("Overflowing Content-Length error code == -32600", ovfClMsgs[0].error.code, -32600);

  // Oversized NDJSON line (> 8 MiB) followed by valid ping -> -32600 then id=99
  const bigNdjson = Buffer.concat([
    Buffer.alloc(8 * 1024 * 1024 + 128, 0x78),
    Buffer.from("\n" + JSON.stringify({ jsonrpc: "2.0", id: 99, method: "ping" }) + "\n", "utf8"),
  ]);
  const bigNdjsonOut = await runRawInput(bigNdjson);
  const bigNdjsonMsgs = bigNdjsonOut
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  checkEq("Oversized NDJSON + ping returns 2 responses", bigNdjsonMsgs.length, 2);
  checkEq("Oversized NDJSON first response code == -32600", bigNdjsonMsgs[0].error.code, -32600);
  checkEq("Oversized NDJSON second response id == 99", bigNdjsonMsgs[1].id, 99);

  // 16. Verify 0 host home path leaks across our owned files
  const leakNeedle = "/" + "Users" + "/";
  const ownedFiles = [
    "package.json",
    "bindings/rust/Cargo.toml",
    "mcp/server.mjs",
    "tests/test_mcp.mjs",
    "skills/alien-pit/SKILL.md",
    "docs/mcp-configs.json",
    "server.json",
    "site/.well-known/mcp.json",
    "site/index.html",
  ];
  for (const rel of ownedFiles) {
    const txt = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    check(`0 host path leaks in ${rel}`, !txt.includes(leakNeedle));
  }

  console.log(
    `ALIEN_PIT_MCP PASS: ${checks} checks, 12 tools, 5 resources, 3 prompts, 15 families, ${NATIVE_PIT_AVAILABLE ? `native-cli=live-v${NATIVE_PIT_VERSION ? NATIVE_PIT_VERSION.raw : "?"}` : "native-cli=graceful-skip"}, native-mcp=${nativeMcpStatus}, 100x rapid scan (${dt.toFixed(1)}ms), schemas v2/v3 & manifests valid`
  );
} finally {
  await client.close();
}
