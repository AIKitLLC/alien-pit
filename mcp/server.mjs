#!/usr/bin/env node
/**
 * alien-pit-mcp v2.0.0 — Zero-dependency MCP server (JSON-RPC 2.0 over stdio)
 * Powered by alien-pit zero-import WASM v3 runtime (12 exports, 0 KiB growth)
 * plus optional native alien-pit CLI for pit_scan_dir and pit_run.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..");

const SERVER_INFO = { name: "alien-pit-mcp", version: "2.0.0" };
const PROTOCOL_VERSION = "2024-11-05";

const FAST_KINDS = ["boundary", "cond_neg"];

const STANDARD_KINDS = [
  "boundary",
  "cond_neg",
  "arith",
  "bitwise",
  "bool_const",
  "branch",
];

const STRONG_KINDS = [
  ...STANDARD_KINDS,
  "eq_neg",
  "const_num",
  "return_val",
];

const ALL_KINDS = [
  ...STRONG_KINDS,
  "incr_decr",
  "negate_arith",
  "arg_swap",
  "str_const",
  "float_const",
  "cond_drop",
];

const VALID_KINDS = new Set(ALL_KINDS);

const INT32_MAX = 2147483647;
const MAX_FRAME_BYTES = 8 * 1024 * 1024; // 8 MiB hard framing cap
const MAX_HEADER_BYTES = 16 * 1024; // 16 KiB header block cap
const PROBE_FN_RE = /^[A-Za-z_][A-Za-z0-9_\-/?!]*$/;
const PROBE_FN_MAX_LEN = 64;

const TRIAGE_P1_KINDS = new Set([
  "cond_neg",
  "boundary",
  "eq_neg",
  "return_val",
  "branch",
]);

const WASM_ERR_NAMES = {
  [-1]: "ALIEN_PIT_ERR_INVALID_ARG",
  [-2]: "ALIEN_PIT_ERR_NULL_PTR",
  [-3]: "ALIEN_PIT_ERR_BUF_TOO_SMALL",
  [-4]: "ALIEN_PIT_ERR_OUT_OF_RANGE",
  [-5]: "ALIEN_PIT_ERR_INTERNAL",
};

// ---------------------------------------------------------------------------
// 1. Zero-import WASM v3 engine with fixed pre-allocated scratch buffers
// ---------------------------------------------------------------------------
function resolveWasmPath() {
  const candidates = [];
  if (process.env.ALIEN_PIT_WASM) {
    candidates.push(process.env.ALIEN_PIT_WASM);
  }
  candidates.push(path.join(REPO_ROOT, "build", "alien-pit.wasm"));
  candidates.push(path.join(REPO_ROOT, "site", "alien-pit.wasm"));
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    `alien-pit.wasm not found (checked: ${candidates.join(", ")})`
  );
}

const wasmPath = resolveWasmPath();
const wasmBytes = fs.readFileSync(wasmPath);
const wasmModule = new WebAssembly.Module(wasmBytes);
const wasmImports = WebAssembly.Module.imports(wasmModule);
if (wasmImports.length !== 0) {
  throw new Error(
    `Expected 0 WASM host imports, got ${wasmImports.length}`
  );
}
const wasmInstance = new WebAssembly.Instance(wasmModule);
const ex = wasmInstance.exports;
const wasmAbiVersion =
  typeof ex.pit_wasm_abi_version === "function"
    ? ex.pit_wasm_abi_version()
    : 1;

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

// Fixed scratch capacities — allocated once at startup, reused across all calls.
// Zero per-call alien_wasm_alloc -> 0 KiB linear memory growth across 1,000+ calls.
const IN_CAP = 1024 * 1024; // 1 MiB source / prev_report buffer
const AUX_CAP = 1024 * 1024; // 1 MiB diff / curr_report / id_expr / probe_fn buffer
const SFX_CAP = 1024; // 1 KiB target_suffix buffer (WASM max)
const OUT_CAP = 2 * 1024 * 1024; // 2 MiB output JSON / schemata / instrumented buffer

const inPtr = ex.alien_wasm_alloc(IN_CAP);
const auxPtr = ex.alien_wasm_alloc(AUX_CAP);
const sfxPtr = ex.alien_wasm_alloc(SFX_CAP);
const outPtr = ex.alien_wasm_alloc(OUT_CAP);

class ToolError extends Error {
  constructor(message, code = "TOOL_ERROR", extra = undefined) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

function writeScratch(ptr, cap, text, label) {
  const bytes = enc.encode(text);
  if (bytes.length > cap) {
    throw new ToolError(
      `${label} exceeds scratch buffer capacity (${bytes.length} > ${cap} bytes)`,
      "BUF_LIMIT"
    );
  }
  new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
  return bytes.length;
}

function readScratch(ptr, len) {
  return dec.decode(new Uint8Array(ex.memory.buffer, ptr, len));
}

function wasmErrMsg(rc, op) {
  const name = WASM_ERR_NAMES[rc] || "ALIEN_PIT_ERR_UNKNOWN";
  return `${op} failed with ${name} (${rc})`;
}

function requireWasmExport(name) {
  if (typeof ex[name] !== "function") {
    throw new ToolError(
      `${name} requires alien-pit.wasm ABI v3 (loaded ABI v${wasmAbiVersion} from ${wasmPath})`,
      "WASM_ABI_MISMATCH"
    );
  }
  return ex[name];
}

// ---------------------------------------------------------------------------
// 2. Native CLI resolution (NO shell interpolation — execFileSync only)
// ---------------------------------------------------------------------------
function resolveNativeBin() {
  if (process.env.ALIEN_PIT_BIN) {
    if (fs.existsSync(process.env.ALIEN_PIT_BIN)) {
      return process.env.ALIEN_PIT_BIN;
    }
    throw new ToolError(
      `ALIEN_PIT_BIN does not exist: ${process.env.ALIEN_PIT_BIN}`,
      "BIN_NOT_FOUND"
    );
  }
  const localBin = path.join(REPO_ROOT, "build", "alien-pit");
  if (fs.existsSync(localBin)) return localBin;
  return "alien-pit";
}

// ---------------------------------------------------------------------------
// 3. Tool helpers
// ---------------------------------------------------------------------------
function resolveSourceArg(args) {
  const hasSource = typeof args.source === "string";
  const hasPath = typeof args.file_path === "string" && args.file_path.length > 0;
  if (!hasSource && !hasPath) {
    throw new ToolError(
      "Either 'source' (string) or 'file_path' (string) must be provided",
      "INVALID_ARG"
    );
  }
  if (hasSource) return args.source;
  try {
    return fs.readFileSync(args.file_path, "utf8");
  } catch (err) {
    throw new ToolError(
      `Failed to read file_path '${args.file_path}': ${err.message}`,
      "IO_ERROR"
    );
  }
}

function resolveJsonTextArg(val, filePath, label, pathLabel) {
  const hasVal = val !== undefined;
  const hasPath = typeof filePath === "string" && filePath.length > 0;
  if (!hasVal && !hasPath) {
    throw new ToolError(
      `Either '${label}' (object or JSON string) or '${pathLabel}' (string) must be provided`,
      "INVALID_ARG"
    );
  }
  if (hasVal) {
    if (typeof val === "string") return val;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      return JSON.stringify(val);
    }
    throw new ToolError(
      `'${label}' must be a JSON object or JSON string`,
      "INVALID_ARG"
    );
  }
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch (err) {
    throw new ToolError(
      `Failed to read ${pathLabel} '${filePath}': ${err.message}`,
      "IO_ERROR"
    );
  }
}

function expandKindsFilter(kinds) {
  if (kinds == null) return null;
  let tokens;
  if (typeof kinds === "string") {
    tokens = kinds
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  } else if (Array.isArray(kinds)) {
    tokens = kinds;
  } else {
    throw new ToolError(
      "'kinds' must be an array of strings or CSV string",
      "INVALID_ARG"
    );
  }
  if (tokens.length === 0) return null;
  const set = new Set();
  for (const raw of tokens) {
    if (typeof raw !== "string") {
      throw new ToolError("'kinds' entries must be strings", "INVALID_ARG");
    }
    const k = raw.trim();
    if (k === "all") {
      for (const v of ALL_KINDS) set.add(v);
    } else if (k === "strong") {
      for (const v of STRONG_KINDS) set.add(v);
    } else if (k === "standard") {
      for (const v of STANDARD_KINDS) set.add(v);
    } else if (k === "fast") {
      for (const v of FAST_KINDS) set.add(v);
    } else if (VALID_KINDS.has(k)) {
      set.add(k);
    } else {
      throw new ToolError(
        `Unknown mutant kind '${k}' (valid: ${ALL_KINDS.join(", ")}, fast, standard, strong, all)`,
        "INVALID_ARG"
      );
    }
  }
  return set;
}

function applyLimitAndProjection(items, limit, fields) {
  let sliced = items;
  if (limit != null) {
    if (!Number.isInteger(limit) || limit < 0) {
      throw new ToolError(
        "'limit' must be a non-negative integer",
        "INVALID_ARG"
      );
    }
    sliced = items.slice(0, limit);
  }
  if (fields != null) {
    let fieldList;
    if (typeof fields === "string") {
      fieldList = fields
        .split(",")
        .map((f) => f.trim())
        .filter((f) => f.length > 0);
    } else if (Array.isArray(fields) && fields.every((f) => typeof f === "string")) {
      fieldList = fields;
    } else {
      throw new ToolError(
        "'fields' must be an array of strings or CSV string",
        "INVALID_ARG"
      );
    }
    if (fieldList.length > 0) {
      sliced = sliced.map((item) => {
        const out = {};
        for (const f of fieldList) {
          if (Object.prototype.hasOwnProperty.call(item, f)) {
            out[f] = item[f];
          }
        }
        return out;
      });
    }
  }
  return sliced;
}

function pushOptArg(argv, flag, val) {
  if (val != null && String(val).length > 0) {
    argv.push(flag, String(val));
  }
}

// ---------------------------------------------------------------------------
// 4. Twelve Agent-Optimized Tool Handlers
// ---------------------------------------------------------------------------
function handlePitScan(args) {
  const src = resolveSourceArg(args);
  const srcLen = writeScratch(inPtr, IN_CAP, src, "source");
  const rc = ex.pit_wasm_scan_json(inPtr, srcLen, outPtr, OUT_CAP);
  if (rc < 0) {
    throw new ToolError(wasmErrMsg(rc, "pit_wasm_scan_json"), "WASM_ERROR", {
      wasm_code: rc,
    });
  }
  const parsed = JSON.parse(readScratch(outPtr, rc));
  let mutants = parsed.mutants;
  const kindSet = expandKindsFilter(args.kinds);
  if (kindSet) {
    mutants = mutants.filter((m) => kindSet.has(m.kind));
  }
  const total = mutants.length;
  const outMutants = applyLimitAndProjection(mutants, args.limit, args.fields);
  return {
    total,
    returned: outMutants.length,
    mutants: outMutants,
  };
}

function handlePitScanDiff(args) {
  const src = resolveSourceArg(args);
  if (typeof args.diff !== "string") {
    throw new ToolError("'diff' (string) is required", "INVALID_ARG");
  }
  if (args.target_suffix != null && typeof args.target_suffix !== "string") {
    throw new ToolError("'target_suffix' must be a string", "INVALID_ARG");
  }
  const srcLen = writeScratch(inPtr, IN_CAP, src, "source");
  const diffLen = writeScratch(auxPtr, AUX_CAP, args.diff, "diff");
  let sPtr = 0;
  let sLen = 0;
  if (args.target_suffix && args.target_suffix.length > 0) {
    sLen = writeScratch(sfxPtr, SFX_CAP, args.target_suffix, "target_suffix");
    sPtr = sfxPtr;
  }
  const rc = ex.pit_wasm_scan_diff_json(
    inPtr,
    srcLen,
    auxPtr,
    diffLen,
    sPtr,
    sLen,
    outPtr,
    OUT_CAP
  );
  if (rc < 0) {
    throw new ToolError(
      wasmErrMsg(rc, "pit_wasm_scan_diff_json"),
      "WASM_ERROR",
      { wasm_code: rc }
    );
  }
  const parsed = JSON.parse(readScratch(outPtr, rc));
  let mutants = parsed.mutants;
  const kindSet = expandKindsFilter(args.kinds);
  if (kindSet) {
    mutants = mutants.filter((m) => kindSet.has(m.kind));
  }
  const total = mutants.length;
  const outMutants = applyLimitAndProjection(mutants, args.limit, args.fields);
  return {
    total,
    returned: outMutants.length,
    mutants: outMutants,
  };
}

function handlePitApplyMutant(args) {
  const src = resolveSourceArg(args);
  if (
    typeof args.mutant_id !== "number" ||
    !Number.isInteger(args.mutant_id)
  ) {
    throw new ToolError(
      "'mutant_id' must be an integer (1-based)",
      "INVALID_ARG"
    );
  }
  const srcLen = writeScratch(inPtr, IN_CAP, src, "source");
  const rc = ex.pit_wasm_apply_mutant(
    inPtr,
    srcLen,
    args.mutant_id,
    outPtr,
    OUT_CAP
  );
  if (rc < 0) {
    throw new ToolError(
      wasmErrMsg(rc, "pit_wasm_apply_mutant"),
      "WASM_ERROR",
      { wasm_code: rc, mutant_id: args.mutant_id }
    );
  }
  return {
    mutant_id: args.mutant_id,
    patched_source: readScratch(outPtr, rc),
  };
}

function handlePitEmitSchemata(args) {
  const src = resolveSourceArg(args);
  const idExpr =
    args.id_expr === undefined ? "(pit-active-id)" : args.id_expr;
  if (typeof idExpr !== "string" || idExpr.length === 0) {
    throw new ToolError(
      "'id_expr' must be a non-empty string",
      "INVALID_ARG"
    );
  }
  const idBytes = enc.encode(idExpr);
  if (idBytes.length > 256) {
    throw new ToolError(
      `'id_expr' exceeds 256-byte limit (${idBytes.length} bytes)`,
      "INVALID_ARG"
    );
  }
  const srcLen = writeScratch(inPtr, IN_CAP, src, "source");
  new Uint8Array(ex.memory.buffer, auxPtr, idBytes.length).set(idBytes);
  const rc = ex.pit_wasm_emit_schemata(
    inPtr,
    srcLen,
    auxPtr,
    idBytes.length,
    outPtr,
    OUT_CAP
  );
  if (rc < 0) {
    throw new ToolError(
      wasmErrMsg(rc, "pit_wasm_emit_schemata"),
      "WASM_ERROR",
      { wasm_code: rc }
    );
  }
  return {
    id_expr: idExpr,
    schemata_source: readScratch(outPtr, rc),
  };
}

function handlePitScore(args) {
  const killed = args.killed;
  const timeout = args.timeout === undefined ? 0 : args.timeout;
  const survived = args.survived;
  const minScoreBps = args.min_score_bps === undefined ? 0 : args.min_score_bps;

  for (const [k, v] of [
    ["killed", killed],
    ["timeout", timeout],
    ["survived", survived],
  ]) {
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > INT32_MAX) {
      throw new ToolError(
        `'${k}' must be an integer in 0..${INT32_MAX}`,
        "INVALID_ARG"
      );
    }
  }
  if (
    typeof minScoreBps !== "number" ||
    !Number.isInteger(minScoreBps) ||
    minScoreBps < 0 ||
    minScoreBps > 10000
  ) {
    throw new ToolError(
      "'min_score_bps' must be an integer between 0 and 10000",
      "INVALID_ARG"
    );
  }
  const bps = ex.pit_wasm_score_bps(killed, timeout, survived);
  if (bps < 0) {
    throw new ToolError(wasmErrMsg(bps, "pit_wasm_score_bps"), "WASM_ERROR", {
      wasm_code: bps,
    });
  }
  return {
    score_bps: bps,
    mutation_score_pct: Number((bps / 100).toFixed(2)),
    meets_threshold: bps >= minScoreBps,
  };
}

function handlePitEquivalents(args) {
  const equivFn = requireWasmExport("pit_wasm_equivalents_json");
  const src = resolveSourceArg(args);
  const srcLen = writeScratch(inPtr, IN_CAP, src, "source");
  const rc = equivFn(inPtr, srcLen, outPtr, OUT_CAP);
  if (rc < 0) {
    throw new ToolError(
      wasmErrMsg(rc, "pit_wasm_equivalents_json"),
      "WASM_ERROR",
      { wasm_code: rc }
    );
  }
  const parsed = JSON.parse(readScratch(outPtr, rc));
  let equivalents = parsed.equivalents;
  const kindSet = expandKindsFilter(args.kinds);
  if (kindSet) {
    equivalents = equivalents.filter((e) => kindSet.has(e.kind));
  }
  const total = equivalents.length;
  const outEquivs = applyLimitAndProjection(
    equivalents,
    args.limit,
    args.fields
  );
  return {
    total,
    returned: outEquivs.length,
    equivalents: outEquivs,
  };
}

function handlePitCoverage(args) {
  const src = resolveSourceArg(args);
  const hasCovJson = args.coverage_json !== undefined;
  const hasCovMap = args.coverage_map !== undefined;
  if (hasCovJson || hasCovMap) {
    const covRaw = resolveJsonTextArg(
      args.coverage_json,
      args.coverage_map,
      "coverage_json",
      "coverage_map"
    );
    let parsedCov;
    try {
      parsedCov = JSON.parse(covRaw);
    } catch (err) {
      throw new ToolError(`Invalid coverage JSON: ${err.message}`, "INVALID_ARG");
    }
    let entries;
    if (Array.isArray(parsedCov)) {
      entries = parsedCov;
    } else if (
      parsedCov &&
      typeof parsedCov === "object" &&
      Array.isArray(parsedCov.entries)
    ) {
      entries = parsedCov.entries;
    } else {
      throw new ToolError(
        "Coverage JSON must be an array or an object with an 'entries' array",
        "INVALID_ARG"
      );
    }
    for (const e of entries) {
      if (!e || typeof e !== "object" || Array.isArray(e)) {
        throw new ToolError(
          "Coverage entries must be JSON objects",
          "INVALID_ARG"
        );
      }
      if (e.fn !== undefined && typeof e.fn !== "string") {
        throw new ToolError("Coverage entry 'fn' must be a string", "INVALID_ARG");
      }
      if (e.line !== undefined && (typeof e.line !== "number" || !Number.isInteger(e.line) || e.line < 0)) {
        throw new ToolError("Coverage entry 'line' must be a non-negative integer", "INVALID_ARG");
      }
      if (
        e.tests !== undefined &&
        (!Array.isArray(e.tests) || !e.tests.every((t) => typeof t === "string"))
      ) {
        throw new ToolError("Coverage entry 'tests' must be an array of strings", "INVALID_ARG");
      }
    }
    const srcLen = writeScratch(inPtr, IN_CAP, src, "source");
    const rc = ex.pit_wasm_scan_json(inPtr, srcLen, outPtr, OUT_CAP);
    if (rc < 0) {
      throw new ToolError(wasmErrMsg(rc, "pit_wasm_scan_json"), "WASM_ERROR", {
        wasm_code: rc,
      });
    }
    const scanParsed = JSON.parse(readScratch(outPtr, rc));
    let covered = 0;
    let noCoverage = 0;
    for (const m of scanParsed.mutants) {
      const hit = entries.some((e) => {
        const efn = typeof e.fn === "string" ? e.fn : "";
        const eln = Number.isInteger(e.line) && e.line > 0 ? e.line : 0;
        const tests = Array.isArray(e.tests)
          ? e.tests.filter((t) => t.length > 0)
          : [];
        if (tests.length === 0) return false;
        if (eln > 0) return eln === m.line && (efn === m.fn || efn === "");
        return efn.length > 0 && efn === m.fn;
      });
      if (hit) covered++;
      else noCoverage++;
    }
    const total = covered + noCoverage;
    const bps = total <= 0 ? 10000 : Math.floor((covered * 10000) / total);
    return {
      mode: "summary",
      total_mutants: total,
      covered,
      no_coverage: noCoverage,
      coverage_bps: bps,
      coverage_pct: Number((bps / 100).toFixed(2)),
    };
  }

  const covFn = requireWasmExport("pit_wasm_instrument_cov");
  const probeFn = args.probe_fn === undefined ? "pit-cov-hit" : args.probe_fn;
  if (
    typeof probeFn !== "string" ||
    probeFn.length === 0 ||
    probeFn.length > PROBE_FN_MAX_LEN ||
    !PROBE_FN_RE.test(probeFn)
  ) {
    throw new ToolError(
      `'probe_fn' must match ${PROBE_FN_RE} (max ${PROBE_FN_MAX_LEN} chars)`,
      "INVALID_ARG"
    );
  }
  const probeBytes = enc.encode(probeFn);
  const srcLen = writeScratch(inPtr, IN_CAP, src, "source");
  new Uint8Array(ex.memory.buffer, auxPtr, probeBytes.length).set(probeBytes);
  const rc = covFn(inPtr, srcLen, auxPtr, probeBytes.length, outPtr, OUT_CAP);
  if (rc < 0) {
    throw new ToolError(
      wasmErrMsg(rc, "pit_wasm_instrument_cov"),
      "WASM_ERROR",
      { wasm_code: rc }
    );
  }
  return {
    probe_fn: probeFn,
    bytes: rc,
    instrumented_source: readScratch(outPtr, rc),
  };
}

function triageTier(entry) {
  if (entry.status === "no_coverage") return 1;
  if (TRIAGE_P1_KINDS.has(entry.kind)) return 2;
  return 3;
}

function triagePriorityLabel(tier) {
  if (tier === 1) return "P0";
  if (tier === 2) return "P1";
  return "P2";
}

function parseTriageUintField(obj, fieldName, fallback = 0) {
  if (obj[fieldName] === undefined) return fallback;
  const val = obj[fieldName];
  if (typeof val !== "number" || !Number.isInteger(val) || val < 0) {
    throw new ToolError(
      `survived_mutants entry field '${fieldName}' must be a non-negative integer`,
      "INVALID_ARG"
    );
  }
  return val;
}

function handlePitTriage(args) {
  const hasReportJson = args.report_json !== undefined;
  const raw = resolveJsonTextArg(
    hasReportJson ? args.report_json : args.report,
    args.report_path,
    hasReportJson ? "report_json" : "report",
    "report_path"
  );
  let sourceLines = null;
  if (args.source !== undefined || args.file_path !== undefined) {
    sourceLines = resolveSourceArg(args).split(/\r?\n/);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new ToolError(
      `Invalid report JSON: ${err.message}`,
      "INVALID_ARG"
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ToolError("Report JSON must be an object", "INVALID_ARG");
  }
  if (!Array.isArray(parsed.survived_mutants)) {
    throw new ToolError(
      "Report JSON must contain a 'survived_mutants' array",
      "INVALID_ARG"
    );
  }

  // Match lib/pit_core.aln triage ranking: P0=no_coverage, P1=core control/boundary/eq/return/branch, P2=rest.
  const actionable = parsed.survived_mutants
    .filter((m) => {
      if (!m || typeof m !== "object" || Array.isArray(m)) return false;
      const st = m.status || "survived";
      return st === "survived" || st === "no_coverage";
    })
    .map((m) => {
      const status = m.status || "survived";
      const tier = triageTier({ status, kind: m.kind });
      const id = parseTriageUintField(m, "id", 0);
      const line = parseTriageUintField(m, "line", 0);
      const col = parseTriageUintField(m, "col", 0);
      const kind = typeof m.kind === "string" ? m.kind : "";
      const rawSourceLine =
        typeof m.source_line === "string" ? m.source_line : "";
      const sourceLine =
        rawSourceLine.length > 0
          ? rawSourceLine
          : sourceLines && line >= 1 && line <= sourceLines.length
            ? sourceLines[line - 1]
            : "";
      return {
        tier,
        id,
        status,
        kind,
        fn: typeof m.fn === "string" ? m.fn : "",
        line,
        col,
        orig: typeof m.orig === "string" ? m.orig : "",
        repl: typeof m.repl === "string" ? m.repl : "",
        source_line: sourceLine,
        repro_hint:
          typeof m.repro_hint === "string"
            ? m.repro_hint
            : `--lines ${line} --kinds ${kind}`,
        suggested_assert:
          typeof m.suggested_assert === "string" ? m.suggested_assert : null,
      };
    });

  actionable.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.line !== b.line) return a.line - b.line;
    if (a.col !== b.col) return a.col - b.col;
    return a.id - b.id;
  });

  const ranked = actionable.map((item, idx) => ({
    rank: idx + 1,
    id: item.id,
    priority: triagePriorityLabel(item.tier),
    status: item.status,
    kind: item.kind,
    fn: item.fn,
    line: item.line,
    col: item.col,
    orig: item.orig,
    repl: item.repl,
    source_line: item.source_line,
    repro_hint: item.repro_hint,
    suggested_assert: item.suggested_assert,
  }));

  const outItems = applyLimitAndProjection(ranked, args.limit, args.fields);
  return {
    target: typeof parsed.target === "string" ? parsed.target : "",
    total_actionable: ranked.length,
    returned: outItems.length,
    items: outItems,
  };
}

function handlePitDiffReport(args) {
  const diffFn = requireWasmExport("pit_wasm_diff_reports_json");
  const hasPrevJson = args.prev_json !== undefined;
  const hasCurrJson = args.curr_json !== undefined;
  const prevRaw = resolveJsonTextArg(
    hasPrevJson ? args.prev_json : args.prev_report,
    args.prev_path,
    hasPrevJson ? "prev_json" : "prev_report",
    "prev_path"
  );
  const currRaw = resolveJsonTextArg(
    hasCurrJson ? args.curr_json : args.curr_report,
    args.curr_path,
    hasCurrJson ? "curr_json" : "curr_report",
    "curr_path"
  );
  const prevLen = writeScratch(inPtr, IN_CAP, prevRaw, "prev_report");
  const currLen = writeScratch(auxPtr, AUX_CAP, currRaw, "curr_report");
  const rc = diffFn(inPtr, prevLen, auxPtr, currLen, outPtr, OUT_CAP);
  if (rc < 0) {
    throw new ToolError(
      wasmErrMsg(rc, "pit_wasm_diff_reports_json"),
      "WASM_ERROR",
      { wasm_code: rc }
    );
  }
  return JSON.parse(readScratch(outPtr, rc));
}

function handlePitShardPlan(args) {
  const shardFn = requireWasmExport("pit_wasm_shard_count");
  const src = resolveSourceArg(args);
  const hasShards = args.shards !== undefined;
  const hasShardTotal = args.shard_total !== undefined;
  if (hasShards && hasShardTotal && args.shards !== args.shard_total) {
    throw new ToolError(
      "Conflicting 'shards' and 'shard_total' values",
      "INVALID_ARG"
    );
  }
  const shardTotal = hasShards ? args.shards : args.shard_total;
  const shardLabel = hasShards ? "shards" : "shard_total";
  if (
    typeof shardTotal !== "number" ||
    !Number.isInteger(shardTotal) ||
    shardTotal < 1 ||
    shardTotal > 4096
  ) {
    throw new ToolError(
      `'${shardLabel}' must be an integer in 1..4096`,
      "INVALID_ARG"
    );
  }
  if (
    args.prune_equivalents !== undefined &&
    typeof args.prune_equivalents !== "boolean"
  ) {
    throw new ToolError(
      "'prune_equivalents' must be a boolean",
      "INVALID_ARG"
    );
  }
  const hasIndex = args.shard_index !== undefined && args.shard_index !== null;
  if (hasIndex) {
    if (
      typeof args.shard_index !== "number" ||
      !Number.isInteger(args.shard_index) ||
      args.shard_index < 0 ||
      args.shard_index >= shardTotal
    ) {
      throw new ToolError(
        `'shard_index' must be an integer in 0..${shardTotal - 1}`,
        "INVALID_ARG"
      );
    }
  }

  const srcLen = writeScratch(inPtr, IN_CAP, src, "source");
  const kindSet = expandKindsFilter(args.kinds);
  const doPrune = args.prune_equivalents === true;
  const shards = [];
  let totalMutants = 0;
  let equivalentPruned = 0;

  if (kindSet || doPrune) {
    const rc = ex.pit_wasm_scan_json(inPtr, srcLen, outPtr, OUT_CAP);
    if (rc < 0) {
      throw new ToolError(wasmErrMsg(rc, "pit_wasm_scan_json"), "WASM_ERROR", {
        wasm_code: rc,
      });
    }
    const parsed = JSON.parse(readScratch(outPtr, rc));
    let filtered = kindSet
      ? parsed.mutants.filter((m) => kindSet.has(m.kind))
      : parsed.mutants;
    if (doPrune) {
      const equivFn = requireWasmExport("pit_wasm_equivalents_json");
      const eqRc = equivFn(inPtr, srcLen, outPtr, OUT_CAP);
      if (eqRc < 0) {
        throw new ToolError(
          wasmErrMsg(eqRc, "pit_wasm_equivalents_json"),
          "WASM_ERROR",
          { wasm_code: eqRc }
        );
      }
      const eqParsed = JSON.parse(readScratch(outPtr, eqRc));
      const eqIds = new Set(eqParsed.equivalents.map((e) => e.id));
      const kept = filtered.filter((m) => !eqIds.has(m.id));
      equivalentPruned = filtered.length - kept.length;
      filtered = kept;
    }
    totalMutants = filtered.length;
    const counts = new Array(shardTotal).fill(0);
    for (let i = 0; i < filtered.length; i++) {
      counts[i % shardTotal]++;
    }
    for (let s = 0; s < shardTotal; s++) {
      shards.push({
        index: s,
        count: counts[s],
        spec: `${s}/${shardTotal}`,
      });
    }
  } else {
    for (let s = 0; s < shardTotal; s++) {
      const cnt = shardFn(inPtr, srcLen, s, shardTotal);
      if (cnt < 0) {
        throw new ToolError(
          wasmErrMsg(cnt, "pit_wasm_shard_count"),
          "WASM_ERROR",
          { wasm_code: cnt, shard_index: s, shard_total: shardTotal }
        );
      }
      totalMutants += cnt;
      shards.push({
        index: s,
        count: cnt,
        spec: `${s}/${shardTotal}`,
      });
    }
  }

  return {
    shard_total: shardTotal,
    total_mutants: totalMutants,
    equivalent_pruned: equivalentPruned,
    shards,
    selected_shard: hasIndex ? shards[args.shard_index] : null,
  };
}

function handlePitScanDir(args) {
  if (typeof args.dir !== "string" || args.dir.length === 0) {
    throw new ToolError("'dir' (non-empty string) is required", "INVALID_ARG");
  }
  const bin = resolveNativeBin();
  const argv = ["scan", args.dir, "--json"];
  if (args.top != null) {
    if (!Number.isInteger(args.top) || args.top < 0) {
      throw new ToolError("'top' must be a non-negative integer", "INVALID_ARG");
    }
    argv.push("--top", String(args.top));
  }
  if (args.exclude != null) {
    if (typeof args.exclude !== "string") {
      throw new ToolError("'exclude' must be a string", "INVALID_ARG");
    }
    argv.push("--exclude", args.exclude);
  }
  if (args.kinds != null) {
    if (typeof args.kinds !== "string") {
      throw new ToolError("'kinds' must be a string", "INVALID_ARG");
    }
    argv.push("--kinds", args.kinds);
  }
  if (args.fn != null) {
    if (typeof args.fn !== "string") {
      throw new ToolError("'fn' must be a string", "INVALID_ARG");
    }
    argv.push("--fn", args.fn);
  }

  try {
    const out = execFileSync(bin, argv, {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    return JSON.parse(out.trim());
  } catch (err) {
    const detail =
      (typeof err.stderr === "string" && err.stderr.trim()) ||
      (typeof err.stdout === "string" && err.stdout.trim()) ||
      err.message;
    throw new ToolError(
      `alien-pit scan failed: ${detail}`,
      "CLI_ERROR",
      { exit_code: typeof err.status === "number" ? err.status : 1 }
    );
  }
}

function handlePitRun(args) {
  const hasTarget = typeof args.target === "string" && args.target.length > 0;
  const hasFilePath =
    typeof args.file_path === "string" && args.file_path.length > 0;
  const hasSource = typeof args.source === "string";
  if (!hasTarget && !hasFilePath && !hasSource) {
    throw new ToolError(
      "One of 'target', 'file_path', or 'source' must be provided",
      "INVALID_ARG"
    );
  }
  if (typeof args.test_cmd !== "string" || args.test_cmd.length === 0) {
    throw new ToolError(
      "'test_cmd' (non-empty string) is required",
      "INVALID_ARG"
    );
  }
  if (
    args.mode != null &&
    args.mode !== "parallel-stage" &&
    args.mode !== "schemata" &&
    args.mode !== "patch"
  ) {
    throw new ToolError(
      "'mode' must be 'parallel-stage', 'schemata', or 'patch'",
      "INVALID_ARG"
    );
  }
  for (const bKey of [
    "in_process",
    "prune_equivalents",
    "kill_first",
    "fail_fast",
    "fail_on_no_coverage",
    "history_prune",
    "history_stats",
    "report_v3",
    "schema_v3",
  ]) {
    if (args[bKey] != null && typeof args[bKey] !== "boolean") {
      throw new ToolError(`'${bKey}' must be a boolean`, "INVALID_ARG");
    }
  }
  if (
    args.report_v3 !== undefined &&
    args.schema_v3 !== undefined &&
    args.report_v3 !== args.schema_v3
  ) {
    throw new ToolError(
      "Conflicting 'report_v3' and 'schema_v3' values",
      "INVALID_ARG"
    );
  }

  const bin = resolveNativeBin();
  const argv = [
    "run",
    "--target",
    hasTarget ? args.target : hasFilePath ? args.file_path : "",
    "--test-cmd",
    args.test_cmd,
    "--json-stdout",
  ];

  pushOptArg(argv, "--build-cmd", args.build_cmd);

  let addedStageDir = false;
  if (args.mode === "schemata") {
    argv.push("--schemata");
  } else if (args.mode === "parallel-stage") {
    argv.push("--stage-dir", args.stage_dir || ".");
    addedStageDir = true;
    if (args.jobs == null) {
      argv.push("--jobs", "4");
    }
  }

  if (args.jobs != null) {
    if (typeof args.jobs === "number") {
      if (!Number.isInteger(args.jobs) || args.jobs < 1) {
        throw new ToolError("'jobs' must be a positive integer or 'auto'", "INVALID_ARG");
      }
      argv.push("--jobs", String(args.jobs));
    } else if (args.jobs === "auto") {
      argv.push("--jobs", "auto");
    } else {
      throw new ToolError("'jobs' must be a positive integer or 'auto'", "INVALID_ARG");
    }
  }
  if (!addedStageDir) pushOptArg(argv, "--stage-dir", args.stage_dir);
  pushOptArg(argv, "--diff-base", args.diff_base);
  pushOptArg(argv, "--diff", args.diff_file);
  if (args.diff_expand_callers != null) {
    if (!Number.isInteger(args.diff_expand_callers) || args.diff_expand_callers < 0 || args.diff_expand_callers > 2) {
      throw new ToolError("'diff_expand_callers' must be 0, 1, or 2", "INVALID_ARG");
    }
    argv.push("--diff-expand-callers", String(args.diff_expand_callers));
  }
  pushOptArg(argv, "--lines", args.lines);
  pushOptArg(argv, "--fn", args.fn);
  pushOptArg(argv, "--kinds", args.kinds);
  if (args.max != null) {
    if (!Number.isInteger(args.max) || args.max < 1) {
      throw new ToolError("'max' must be a positive integer", "INVALID_ARG");
    }
    argv.push("--max", String(args.max));
  }
  if (args.timeout != null) {
    if (!Number.isInteger(args.timeout) || args.timeout < 1) {
      throw new ToolError(
        "'timeout' must be a positive integer (seconds)",
        "INVALID_ARG"
      );
    }
    argv.push("--timeout", String(args.timeout));
  }
  if (args.adaptive_timeout != null) {
    if (
      typeof args.adaptive_timeout !== "number" ||
      !Number.isInteger(args.adaptive_timeout) ||
      args.adaptive_timeout < 0 ||
      args.adaptive_timeout > 100
    ) {
      throw new ToolError(
        "'adaptive_timeout' must be an integer in 0..100",
        "INVALID_ARG"
      );
    }
    argv.push("--adaptive-timeout", String(args.adaptive_timeout));
  }
  if (args.prune_equivalents === true) argv.push("--prune-equivalents");
  if (args.prune_equivalents === false) argv.push("--no-prune-equivalents");
  if (args.kill_first === true) argv.push("--kill-first");
  if (args.fail_fast === true) argv.push("--fail-fast");
  pushOptArg(argv, "--coverage-map", args.coverage_map);
  pushOptArg(argv, "--shard", args.shard);

  for (const [key, flag] of [
    ["min_score_bps", "--min-score"],
    ["min_test_strength", "--min-test-strength"],
    ["max_unviable_rate_bps", "--max-unviable-rate-bps"],
  ]) {
    if (args[key] != null) {
      if (!Number.isInteger(args[key]) || args[key] < 0 || args[key] > 10000) {
        throw new ToolError(`'${key}' must be an integer in 0..10000`, "INVALID_ARG");
      }
      argv.push(flag, String(args[key]));
    }
  }
  pushOptArg(argv, "--min-family-score", args.min_family_score);
  if (args.max_survivors != null) {
    if (!Number.isInteger(args.max_survivors) || args.max_survivors < 0) {
      throw new ToolError("'max_survivors' must be a non-negative integer", "INVALID_ARG");
    }
    argv.push("--max-survivors", String(args.max_survivors));
  }
  if (args.fail_on_no_coverage === true) argv.push("--fail-on-no-coverage");

  pushOptArg(argv, "--baseline", args.baseline);
  if (args.max_drop_bps != null) {
    if (!Number.isInteger(args.max_drop_bps) || args.max_drop_bps < 0) {
      throw new ToolError(
        "'max_drop_bps' must be a non-negative integer",
        "INVALID_ARG"
      );
    }
    argv.push("--max-drop-bps", String(args.max_drop_bps));
  }
  pushOptArg(argv, "--sarif", args.sarif_out);
  pushOptArg(argv, "--html", args.html_out);
  pushOptArg(argv, "--junit", args.junit_out);
  pushOptArg(argv, "--lcov", args.lcov_out);
  pushOptArg(argv, "--badge", args.badge_out);
  pushOptArg(argv, "--pr-comment", args.pr_comment_out);
  pushOptArg(argv, "--history-file", args.history_file);
  if (args.history_prune === true) argv.push("--history-prune");
  if (args.history_stats === true) argv.push("--history-stats");
  pushOptArg(argv, "--test-file", args.test_file);
  if (args.report_v3 === true || args.schema_v3 === true) argv.push("--report-v3");
  if (args.in_process === true) argv.push("--in-process");
  pushOptArg(argv, "--id-expr", args.id_expr);
  pushOptArg(argv, "--env-var", args.env_var);

  const execOpts = {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  };
  if (args.cwd != null && args.cwd.length > 0) {
    execOpts.cwd = String(args.cwd);
  }

  let tmpDir = null;
  try {
    if (!hasTarget && !hasFilePath && hasSource) {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alien-pit-mcp-src-"));
      const tmpTarget = path.join(tmpDir, "target.aln");
      fs.writeFileSync(tmpTarget, args.source, "utf8");
      argv[2] = tmpTarget;
    }
    const stdout = execFileSync(bin, argv, execOpts);
    const report = JSON.parse(stdout.trim());
    return { ...report, exit_code: 0 };
  } catch (err) {
    const exitCode = typeof err.status === "number" ? err.status : 1;
    const stdout = typeof err.stdout === "string" ? err.stdout.trim() : "";
    const stderr = typeof err.stderr === "string" ? err.stderr.trim() : "";

    // Exit code 2 means quality gate / baseline / all_unviable failed,
    // while still producing a complete machine-readable JSON v2/v3 report.
    if (exitCode === 2 && stdout.startsWith("{")) {
      try {
        const report = JSON.parse(stdout);
        return { ...report, exit_code: 2 };
      } catch {
        // Fall through to error return if stdout was not valid JSON.
      }
    }
    throw new ToolError(
      `alien-pit run failed (exit ${exitCode}): ${stderr || stdout || err.message}`,
      "CLI_ERROR",
      { exit_code: exitCode }
    );
  } finally {
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}

// ---------------------------------------------------------------------------
// 5. MCP Tool, Resource, and Prompt Definitions (12 tools / 5 resources / 3 prompts)
// ---------------------------------------------------------------------------
const TOOLS = [
  {
    name: "pit_scan",
    description:
      "Scan Alien (.aln) source for mutation sites across all 15 families via zero-import WASM v3. Supports token-saving 'kinds' filtering (fast|standard|strong|all or family names), 'limit', and 'fields' projection.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        source: { type: "string", description: "Inline Alien source code." },
        file_path: {
          type: "string",
          description: "Path to an Alien .aln file (used if source is omitted).",
        },
        kinds: {
          type: "array",
          items: { type: "string" },
          description: `Optional family filter across all 15 families (${ALL_KINDS.join(", ")}) or presets (fast=2, standard=6, strong=9, all=15).`,
        },
        limit: {
          type: "integer",
          minimum: 0,
          description: "Maximum number of mutants to return.",
        },
        fields: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional projection of mutant keys (e.g. ['id','line','kind','fn','orig','repl']).",
        },
      },
    },
  },
  {
    name: "pit_scan_diff",
    description:
      "Scan Alien (.aln) source restricted to lines added/modified in a unified diff via zero-import WASM v3, with strict path-suffix boundary matching, optional 'kinds', 'limit', and 'fields' projection.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["diff"],
      properties: {
        source: { type: "string", description: "Inline Alien source code." },
        file_path: {
          type: "string",
          description: "Path to an Alien .aln file (used if source is omitted).",
        },
        diff: { type: "string", description: "Unified diff text." },
        target_suffix: {
          type: "string",
          description:
            "Optional path suffix to match diff file headers (e.g. 'demo.aln'). Omit to match all files.",
        },
        kinds: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional family filter across all 15 families or presets (fast|standard|strong|all).",
        },
        limit: {
          type: "integer",
          minimum: 0,
          description: "Maximum number of mutants to return.",
        },
        fields: {
          type: "array",
          items: { type: "string" },
          description: "Optional projection of mutant keys.",
        },
      },
    },
  },
  {
    name: "pit_apply_mutant",
    description:
      "Apply a 1-based mutant_id to Alien source via zero-import WASM v3 and return the exact patched source.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["mutant_id"],
      properties: {
        source: { type: "string", description: "Inline Alien source code." },
        file_path: {
          type: "string",
          description: "Path to an Alien .aln file (used if source is omitted).",
        },
        mutant_id: {
          type: "integer",
          minimum: 1,
          description: "1-based mutant ID from pit_scan.",
        },
      },
    },
  },
  {
    name: "pit_emit_schemata",
    description:
      "Emit 1-compile Balanced O(log K) Full-Call Mutant Schemata wrapping eligible mutants via zero-import WASM v3.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        source: { type: "string", description: "Inline Alien source code." },
        file_path: {
          type: "string",
          description: "Path to an Alien .aln file (used if source is omitted).",
        },
        id_expr: {
          type: "string",
          description:
            "Alien expression returning active mutant ID (default: '(pit-active-id)').",
        },
      },
    },
  },
  {
    name: "pit_score",
    description:
      "Compute PITest mutation score in basis points (0..10000; timeout counts as killed) and threshold status via zero-import WASM v3.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["killed", "survived"],
      properties: {
        killed: { type: "integer", minimum: 0 },
        timeout: { type: "integer", minimum: 0, default: 0 },
        survived: { type: "integer", minimum: 0 },
        min_score_bps: {
          type: "integer",
          minimum: 0,
          maximum: 10000,
          default: 0,
        },
      },
    },
  },
  {
    name: "pit_equivalents",
    description:
      "Detect provably equivalent mutants in Alien (.aln) source with static proof reason tags via zero-import WASM v3. Supports 'kinds', 'limit', and 'fields' projection.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        source: { type: "string", description: "Inline Alien source code." },
        file_path: {
          type: "string",
          description: "Path to an Alien .aln file (used if source is omitted).",
        },
        kinds: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional family filter across all 15 families or presets (fast|standard|strong|all).",
        },
        limit: {
          type: "integer",
          minimum: 0,
          description: "Maximum number of equivalent mutants to return.",
        },
        fields: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional projection of equivalent mutant keys (e.g. ['id','line','kind','reason']).",
        },
      },
    },
  },
  {
    name: "pit_coverage",
    description:
      "Instrument every executable def/def- body in Alien (.aln) source with coverage probe calls (<probe_fn> <fn-id>), preserving line numbers verbatim via zero-import WASM v3, or summarize coverage_json/coverage_map against discovered mutants.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        source: { type: "string", description: "Inline Alien source code." },
        file_path: {
          type: "string",
          description: "Path to an Alien .aln file (used if source is omitted).",
        },
        probe_fn: {
          type: "string",
          default: "pit-cov-hit",
          description:
            "Coverage probe function identifier matching /^[A-Za-z_][A-Za-z0-9_\\-/?!]*$/ (default: 'pit-cov-hit', max 64 chars).",
        },
        coverage_json: {
          description: "Inline coverage map JSON object or JSON string (switches to summary mode).",
        },
        coverage_map: {
          type: "string",
          description: "Path to a coverage map JSON file (used if coverage_json is omitted; switches to summary mode).",
        },
      },
    },
  },
  {
    name: "pit_triage",
    description:
      "Rank surviving and NO_COVERAGE mutants from a JSON v2/v3 mutation report by remediation priority (P0=no_coverage, P1=cond_neg/boundary/eq_neg/return_val/branch, P2=rest). Supports 'limit' and 'fields' projection.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        report_json: {
          description: "Inline JSON v2/v3 report object or JSON string (canonical name).",
        },
        report: {
          description: "Alias for report_json: inline JSON v2/v3 report object or JSON string.",
        },
        report_path: {
          type: "string",
          description: "Path to a JSON v2/v3 report file (used if report_json/report is omitted).",
        },
        source: {
          type: "string",
          description: "Optional inline Alien source code used to populate missing source_line excerpts.",
        },
        file_path: {
          type: "string",
          description: "Optional path to Alien .aln file used to populate missing source_line excerpts.",
        },
        limit: {
          type: "integer",
          minimum: 0,
          description: "Maximum number of prioritized items to return.",
        },
        fields: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional projection of triage item keys (e.g. ['rank','priority','kind','line','repro_hint']).",
        },
      },
    },
  },
  {
    name: "pit_diff_report",
    description:
      "Compare two JSON v2/v3 mutation reports (prev vs curr) via zero-import WASM v3, returning score_delta_bps, survived_delta, new/fixed survivor counts, and fail-closed regressed status.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        prev_json: {
          description: "Previous JSON v2/v3 report object or JSON string (canonical name).",
        },
        prev_report: {
          description: "Alias for prev_json.",
        },
        prev_path: {
          type: "string",
          description: "Path to previous JSON report (used if prev_json/prev_report is omitted).",
        },
        curr_json: {
          description: "Current JSON v2/v3 report object or JSON string (canonical name).",
        },
        curr_report: {
          description: "Alias for curr_json.",
        },
        curr_path: {
          type: "string",
          description: "Path to current JSON report (used if curr_json/curr_report is omitted).",
        },
      },
    },
  },
  {
    name: "pit_shard_plan",
    description:
      "Compute deterministic round-robin CI shard counts (K/N) over discovered mutation sites in Alien (.aln) source via zero-import WASM v3.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        source: { type: "string", description: "Inline Alien source code." },
        file_path: {
          type: "string",
          description: "Path to an Alien .aln file (used if source is omitted).",
        },
        shards: {
          type: "integer",
          minimum: 1,
          maximum: 4096,
          description: "Total number of CI shards (N; canonical name, alias: shard_total).",
        },
        shard_total: {
          type: "integer",
          minimum: 1,
          maximum: 4096,
          description: "Alias for shards: total number of CI shards (N).",
        },
        shard_index: {
          type: "integer",
          minimum: 0,
          description: "Optional 0-based shard index (0..shards-1) to highlight.",
        },
        prune_equivalents: {
          type: "boolean",
          description: "Optional boolean; when true, excludes provably equivalent mutants before sharding.",
        },
        kinds: {
          type: "array",
          items: { type: "string" },
          description:
            "Optional family filter across all 15 families or presets (fast|standard|strong|all).",
        },
      },
    },
  },
  {
    name: "pit_scan_dir",
    description:
      "Rank mutation hotspots across a directory of Alien (.aln) files using native alien-pit CLI (auto-skips build/.git/etc.).",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["dir"],
      properties: {
        dir: { type: "string", description: "Directory path to scan." },
        top: {
          type: "integer",
          minimum: 0,
          description: "Maximum number of ranked files to return.",
        },
        exclude: {
          type: "string",
          description: "Comma-separated extra directory names to exclude.",
        },
        kinds: {
          type: "string",
          description: `Family filter (fast, standard, strong, all, or CSV of all 15 families: ${ALL_KINDS.join(", ")}).`,
        },
        fn: {
          type: "string",
          description: "Comma-separated function names to include.",
        },
      },
    },
  },
  {
    name: "pit_run",
    description:
      "Execute native alien-pit v2.0.0 mutation testing with --json-stdout (15 families, equivalent pruning, coverage selection, sharding, Merkle history cache, interactive HTML/JUnit/LCOV/SVG badge/PR comment/SARIF outputs, JSON v2/v3), returning report plus exit_code (0=pass, 1=error, 2=gate failed).",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["test_cmd"],
      properties: {
        target: {
          type: "string",
          description: "Target .aln source file (or provide file_path / source).",
        },
        file_path: {
          type: "string",
          description: "Alias for target .aln source file path.",
        },
        source: {
          type: "string",
          description: "Inline Alien source code (written to a temporary .aln target file).",
        },
        test_cmd: {
          type: "string",
          description: "Test command to execute per mutant (supports {ID} or {IDS} with in_process).",
        },
        build_cmd: {
          type: "string",
          description: "Optional build command before running tests.",
        },
        mode: {
          type: "string",
          enum: ["parallel-stage", "schemata", "patch"],
          description: "Execution mode.",
        },
        jobs: {
          description: "Positive integer worker count or 'auto'.",
        },
        stage_dir: { type: "string" },
        diff_base: { type: "string" },
        diff_file: { type: "string" },
        diff_expand_callers: { type: "integer", minimum: 0, maximum: 2 },
        lines: { type: "string" },
        fn: { type: "string" },
        kinds: {
          type: "string",
          description: `Family filter (fast, standard, strong, all, or CSV of all 15 families: ${ALL_KINDS.join(", ")}).`,
        },
        max: { type: "integer", minimum: 1 },
        timeout: { type: "integer", minimum: 1 },
        adaptive_timeout: { type: "integer", minimum: 0, maximum: 100 },
        prune_equivalents: { type: "boolean" },
        kill_first: { type: "boolean" },
        fail_fast: { type: "boolean" },
        coverage_map: { type: "string" },
        shard: { type: "string", description: "Shard spec 'K/N' (0-based)." },
        min_score_bps: { type: "integer", minimum: 0, maximum: 10000 },
        min_family_score: { type: "string" },
        min_test_strength: { type: "integer", minimum: 0, maximum: 10000 },
        max_survivors: { type: "integer", minimum: 0 },
        fail_on_no_coverage: { type: "boolean" },
        max_unviable_rate_bps: { type: "integer", minimum: 0, maximum: 10000 },
        baseline: { type: "string" },
        max_drop_bps: { type: "integer", minimum: 0 },
        sarif_out: { type: "string" },
        html_out: {
          type: "string",
          description: "Output path for interactive zero-CDN HTML report (--html).",
        },
        junit_out: { type: "string", description: "Output path for JUnit XML (--junit)." },
        lcov_out: { type: "string", description: "Output path for LCOV info (--lcov)." },
        badge_out: { type: "string", description: "Output path for SVG badge (--badge)." },
        pr_comment_out: {
          type: "string",
          description: "Output path for GitHub PR comment Markdown (--pr-comment).",
        },
        history_file: {
          type: "string",
          description: "Path to Merkle incremental history cache JSON (--history-file).",
        },
        history_prune: { type: "boolean" },
        history_stats: { type: "boolean" },
        test_file: {
          type: "string",
          description: "Path to test file hashed into incremental history cache fingerprint (--test-file).",
        },
        report_v3: {
          type: "boolean",
          description: "Emit JSON report conforming to report-v3.schema.json (--report-v3).",
        },
        schema_v3: {
          type: "boolean",
          description: "Alias for report_v3 (--report-v3).",
        },
        in_process: {
          type: "boolean",
          description: "Enable in-process schemata wave execution using {IDS} placeholder (--in-process).",
        },
        id_expr: { type: "string" },
        env_var: { type: "string" },
        cwd: {
          type: "string",
          description: "Working directory for running alien-pit.",
        },
      },
    },
  },
];

const TOOL_HANDLERS = {
  pit_scan: handlePitScan,
  pit_scan_diff: handlePitScanDiff,
  pit_apply_mutant: handlePitApplyMutant,
  pit_emit_schemata: handlePitEmitSchemata,
  pit_score: handlePitScore,
  pit_equivalents: handlePitEquivalents,
  pit_coverage: handlePitCoverage,
  pit_triage: handlePitTriage,
  pit_diff_report: handlePitDiffReport,
  pit_shard_plan: handlePitShardPlan,
  pit_scan_dir: handlePitScanDir,
  pit_run: handlePitRun,
};

const RESOURCES = [
  {
    uri: "alien-pit://llms.txt",
    name: "llms.txt",
    mimeType: "text/plain",
    description:
      "Compact LLM overview of alien-pit CLI, C-ABI v3, WASM v3 exports, and JSON v2/v3.",
    filePath: path.join(REPO_ROOT, "llms.txt"),
  },
  {
    uri: "alien-pit://agents.md",
    name: "AGENTS.md",
    mimeType: "text/markdown",
    description:
      "Coding agent playbook: invariants, exit codes, 7-step loop, and repo recipes.",
    filePath: path.join(REPO_ROOT, "AGENTS.md"),
  },
  {
    uri: "alien-pit://skill.md",
    name: "SKILL.md",
    mimeType: "text/markdown",
    description:
      "Agent Skill operational guide for all 12 alien-pit MCP tools and CLI fallback.",
    filePath: path.join(REPO_ROOT, "skills", "alien-pit", "SKILL.md"),
  },
  {
    uri: "alien-pit://schema/report-v2.json",
    name: "report-v2.schema.json",
    mimeType: "application/schema+json",
    description:
      "Draft 2020-12 JSON Schema for alien-pit JSON v2 mutation reports.",
    filePath: path.join(REPO_ROOT, "docs", "schema", "report-v2.schema.json"),
  },
  {
    uri: "alien-pit://schema/report-v3.json",
    name: "report-v3.schema.json",
    mimeType: "application/schema+json",
    description:
      "Draft 2020-12 JSON Schema for alien-pit JSON v3 mutation reports (15 families, equivalents, coverage, sharding, attestation).",
    filePath: path.join(REPO_ROOT, "docs", "schema", "report-v3.schema.json"),
  },
];

const PROMPTS = [
  {
    name: "kill-survivors",
    description:
      "Closed-loop v2.0.0 workflow to scan, prune equivalents, triage survivors (P0/P1/P2), kill with targeted tests or scoped ; pit:ignore directives, re-verify via repro_hint, and ratchet baseline.",
    arguments: [
      {
        name: "target",
        description: "Target .aln file path (optional).",
        required: false,
      },
      {
        name: "test_cmd",
        description: "Test command (optional).",
        required: false,
      },
      {
        name: "build_cmd",
        description: "Build command (optional).",
        required: false,
      },
    ],
  },
  {
    name: "pr-diff-gate",
    description:
      "PR incremental mutation quality gate using --diff-base origin/main, report-v3, regression diffing, SARIF, JUnit, LCOV, SVG badge, and PR comment Markdown.",
    arguments: [
      {
        name: "target",
        description: "Target .aln file path (optional).",
        required: false,
      },
      {
        name: "diff_base",
        description: "Git base ref (default: origin/main).",
        required: false,
      },
      {
        name: "min_score_bps",
        description: "Minimum mutation score in bps (default: 8000).",
        required: false,
      },
    ],
  },
  {
    name: "coverage-audit",
    description:
      "Instrument coverage probes, eliminate NO_COVERAGE blind spots (P0), enforce --min-test-strength and --fail-on-no-coverage, and compute a deterministic CI shard plan.",
    arguments: [
      {
        name: "target",
        description: "Target .aln file path (optional).",
        required: false,
      },
      {
        name: "probe_fn",
        description: "Coverage probe function name (default: pit-cov-hit).",
        required: false,
      },
      {
        name: "shard_total",
        description: "Number of CI shards (default: 4).",
        required: false,
      },
    ],
  },
];

function buildPrompt(name, args = {}) {
  if (name === "kill-survivors") {
    const target = args.target || "<target.aln>";
    const testCmd = args.test_cmd || "<test-cmd>";
    const buildLine = args.build_cmd
      ? ` with build_cmd="${args.build_cmd}"`
      : "";
    return {
      description: PROMPTS[0].description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Kill surviving mutants in ${target} (alien-pit v2.0.0):`,
              `1. Scan with pit_scan (fields: ["id","line","kind","fn","orig","repl"], kinds: ["fast"]) and inspect provably equivalent sites via pit_equivalents.`,
              `2. Run pit_run on ${target}${buildLine} with test_cmd="${testCmd}", kinds="fast" (escalate standard -> strong -> all across all 15 families), report_v3=true, prune_equivalents=true, history_file=".pit-history.json".`,
              `3. Call pit_triage on the JSON report to rank actionable survivors (P0=no_coverage, P1=cond_neg/boundary/eq_neg/return_val/branch, P2=rest).`,
              `4. Add a targeted unit test for each survivor; only if provably equivalent, add a narrow anchored directive ("; pit:ignore[kind]", "; pit:ignore-next-line[kind]", "; pit:ignore-file[kind]", "; pit:ignore-start/end", or "; pit:ignore-fn <name>").`,
              `5. Re-verify each fix fast using repro_hint (--lines L --kinds K), then confirm non-regression with pit_diff_report.`,
              `6. Once green (exit_code == 0), save the report as baseline JSON and ratchet with --baseline <file> --max-drop-bps 0.`,
            ].join("\n"),
          },
        },
      ],
    };
  }
  if (name === "pr-diff-gate") {
    const target = args.target || "<target.aln>";
    const diffBase = args.diff_base || "origin/main";
    const minScore = args.min_score_bps || "8000";
    return {
      description: PROMPTS[1].description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Run an incremental PR mutation gate on ${target} (alien-pit v2.0.0):`,
              `1. Inspect diff-scoped mutants first via pit_scan_diff (fields: ["id","line","kind","fn","orig","repl"]) to confirm non-zero PR coverage.`,
              `2. Execute pit_run with mode="parallel-stage", diff_base="${diffBase}", jobs=8, stage_dir=".", report_v3=true, min_score_bps=${minScore}, sarif_out="build/pit-pr.sarif", junit_out="build/pit-junit.xml", lcov_out="build/pit.info", badge_out="build/pit-badge.svg", pr_comment_out="build/pit-pr.md" (CLI: --diff-base ${diffBase} --jobs 8 --stage-dir . --report-v3 --min-score ${minScore} --json-stdout --sarif build/pit-pr.sarif).`,
              `3. Compare against the previous baseline using pit_diff_report to verify regressed == false.`,
              `4. Enforce exit code contract: 0=pass, 1=fail-closed setup/baseline error, 2=score/baseline/all_unviable gate failure.`,
              `5. If exit_code == 2, triage survivors with pit_triage, add tests for changed lines, and re-run until exit_code == 0.`,
            ].join("\n"),
          },
        },
      ],
    };
  }
  if (name === "coverage-audit") {
    const target = args.target || "<target.aln>";
    const probeFn = args.probe_fn || "pit-cov-hit";
    const shardTotal = args.shard_total || "4";
    return {
      description: PROMPTS[2].description,
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Audit test coverage and shard CI execution for ${target} (alien-pit v2.0.0):`,
              `1. Instrument ${target} with pit_coverage (probe_fn="${probeFn}") to preserve line numbers while capturing executed function IDs.`,
              `2. Run your test suite to produce cov.json mapping tests to covered functions/lines.`,
              `3. Run pit_run with coverage_map="cov.json", report_v3=true, min_test_strength=8000, fail_on_no_coverage=true.`,
              `4. Call pit_triage on the resulting report and prioritize all P0 NO_COVERAGE items before P1/P2 survivors.`,
              `5. Plan deterministic CI sharding with pit_shard_plan (shard_total=${shardTotal}) and run matrix jobs with --shard K/${shardTotal}.`,
            ].join("\n"),
          },
        },
      ],
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 6. JSON-RPC 2.0 Request Dispatcher
// ---------------------------------------------------------------------------
function makeResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function makeError(id, code, message, data = undefined) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  return { jsonrpc: "2.0", id, error };
}

function handleMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return makeError(null, -32600, "Invalid Request");
  }
  const { id, method, params } = msg;
  const isNotification = id === undefined;

  if (typeof method !== "string") {
    return isNotification ? null : makeError(id, -32600, "Missing method");
  }

  // Notifications require no response per JSON-RPC 2.0 & MCP spec
  if (method === "notifications/initialized" || method.startsWith("notifications/")) {
    return null;
  }

  try {
    switch (method) {
      case "initialize":
        return makeResult(id, {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {
            tools: {},
            resources: {},
            prompts: {},
          },
          serverInfo: SERVER_INFO,
        });

      case "ping":
        return makeResult(id, {});

      case "tools/list":
        return makeResult(id, { tools: TOOLS });

      case "tools/call": {
        const name = params && params.name;
        const args = (params && params.arguments) || {};
        if (
          typeof name !== "string" ||
          !Object.prototype.hasOwnProperty.call(TOOL_HANDLERS, name)
        ) {
          return makeError(id, -32602, `Unknown tool: ${String(name)}`);
        }
        if (typeof args !== "object" || args === null || Array.isArray(args)) {
          return makeResult(id, {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  error: "Tool arguments must be a JSON object",
                  code: "INVALID_ARG",
                }),
              },
            ],
          });
        }
        try {
          const payload = TOOL_HANDLERS[name](args);
          return makeResult(id, {
            content: [{ type: "text", text: JSON.stringify(payload) }],
          });
        } catch (err) {
          const errPayload = {
            error: err.message || String(err),
            code: err.code || "TOOL_ERROR",
            ...(err.extra || {}),
          };
          return makeResult(id, {
            isError: true,
            content: [{ type: "text", text: JSON.stringify(errPayload) }],
          });
        }
      }

      case "resources/list":
        return makeResult(id, {
          resources: RESOURCES.map(({ uri, name, mimeType, description }) => ({
            uri,
            name,
            mimeType,
            description,
          })),
        });

      case "resources/read": {
        const uri = params && params.uri;
        const res = RESOURCES.find((r) => r.uri === uri);
        if (!res) {
          return makeError(id, -32002, `Resource not found: ${String(uri)}`);
        }
        if (!fs.existsSync(res.filePath)) {
          return makeError(
            id,
            -32002,
            `Resource file missing on disk: ${res.uri}`
          );
        }
        const text = fs.readFileSync(res.filePath, "utf8");
        return makeResult(id, {
          contents: [{ uri: res.uri, mimeType: res.mimeType, text }],
        });
      }

      case "prompts/list":
        return makeResult(id, { prompts: PROMPTS });

      case "prompts/get": {
        const name = params && params.name;
        const pArgs = (params && params.arguments) || {};
        const prompt = buildPrompt(name, pArgs);
        if (!prompt) {
          return makeError(id, -32602, `Unknown prompt: ${String(name)}`);
        }
        return makeResult(id, prompt);
      }

      default:
        return isNotification
          ? null
          : makeError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    return isNotification
      ? null
      : makeError(id, -32603, err.message || "Internal error");
  }
}

// ---------------------------------------------------------------------------
// 7. Stdio Transport: supports standard MCP NDJSON AND Content-Length framing
// ---------------------------------------------------------------------------
let buffer = Buffer.alloc(0);
let responseFraming = "ndjson";
let discardBytesRemaining = 0;
let discardUntilNewline = false;

function writeMessage(obj) {
  const json = JSON.stringify(obj);
  if (responseFraming === "content-length") {
    const body = Buffer.from(json, "utf8");
    const header = `Content-Length: ${body.length}\r\n\r\n`;
    process.stdout.write(header);
    process.stdout.write(body);
  } else {
    process.stdout.write(json + "\n");
  }
}

function dispatchRawJson(rawText) {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    writeMessage(makeError(null, -32700, `Parse error: ${err.message}`));
    return;
  }
  const resp = handleMessage(parsed);
  if (resp !== null) {
    writeMessage(resp);
  }
}

function resyncAfterInvalidHeader() {
  const nl = buffer.indexOf(0x0a);
  if (nl !== -1) {
    buffer = buffer.subarray(nl + 1);
    discardUntilNewline = false;
  } else {
    buffer = Buffer.alloc(0);
    discardUntilNewline = true;
  }
}

function isHeaderBlockPrefix(buf) {
  const prefix = buf
    .subarray(0, Math.min(buf.length, 32))
    .toString("ascii")
    .toLowerCase();
  return (
    prefix.startsWith("content-length:") ||
    prefix.startsWith("content-type:")
  );
}

function drainBuffer() {
  while (buffer.length > 0) {
    if (discardBytesRemaining > 0) {
      const drop = Math.min(discardBytesRemaining, buffer.length);
      buffer = buffer.subarray(drop);
      discardBytesRemaining -= drop;
      if (buffer.length === 0) return;
      continue;
    }
    if (discardUntilNewline) {
      const nl = buffer.indexOf(0x0a);
      if (nl === -1) {
        buffer = Buffer.alloc(0);
        return;
      }
      buffer = buffer.subarray(nl + 1);
      discardUntilNewline = false;
      continue;
    }

    // Trim leading blank CR/LF between messages
    let skip = 0;
    while (
      skip < buffer.length &&
      (buffer[skip] === 0x0a || buffer[skip] === 0x0d)
    ) {
      skip++;
    }
    if (skip > 0) {
      buffer = buffer.subarray(skip);
      if (buffer.length === 0) return;
    }

    // Detect Content-Length / Content-Type header framing vs NDJSON
    if (isHeaderBlockPrefix(buffer)) {
      const sepCrlf = buffer.indexOf("\r\n\r\n");
      const sepLf = buffer.indexOf("\n\n");
      let headerEnd = -1;
      let sepLen = 0;
      if (sepCrlf !== -1 && (sepLf === -1 || sepCrlf < sepLf)) {
        headerEnd = sepCrlf;
        sepLen = 4;
      } else if (sepLf !== -1) {
        headerEnd = sepLf;
        sepLen = 2;
      }
      if (headerEnd === -1) {
        if (buffer.length > MAX_HEADER_BYTES) {
          responseFraming = "content-length";
          writeMessage(makeError(null, -32600, "Header block exceeds maximum size"));
          resyncAfterInvalidHeader();
          continue;
        }
        return; // Wait for complete headers
      }
      if (headerEnd > MAX_HEADER_BYTES) {
        responseFraming = "content-length";
        writeMessage(makeError(null, -32600, "Header block exceeds maximum size"));
        buffer = buffer.subarray(headerEnd + sepLen);
        resyncAfterInvalidHeader();
        continue;
      }

      const headerText = buffer.subarray(0, headerEnd).toString("ascii");
      const clValues = [];
      let headerErr = null;
      for (const rawLine of headerText.split(/\r?\n/)) {
        const colon = rawLine.indexOf(":");
        if (colon <= 0) {
          headerErr = "Malformed header line";
          break;
        }
        const hName = rawLine.slice(0, colon);
        if (!/^[A-Za-z0-9-]+$/.test(hName)) {
          headerErr = "Malformed header name";
          break;
        }
        const hVal = rawLine.slice(colon + 1).trim();
        if (hName.toLowerCase() === "content-length") {
          if (!/^\d+$/.test(hVal)) {
            headerErr = "Invalid Content-Length header";
            break;
          }
          const parsedLen = Number.parseInt(hVal, 10);
          if (!Number.isSafeInteger(parsedLen)) {
            headerErr = "Content-Length exceeds safe integer range";
            break;
          }
          clValues.push(parsedLen);
        }
      }
      if (!headerErr && clValues.length === 0) {
        headerErr = "Missing Content-Length header";
      }
      if (!headerErr && clValues.some((v) => v !== clValues[0])) {
        headerErr = "Conflicting duplicate Content-Length headers";
      }
      if (headerErr) {
        responseFraming = "content-length";
        buffer = buffer.subarray(headerEnd + sepLen);
        writeMessage(makeError(null, -32600, headerErr));
        resyncAfterInvalidHeader();
        continue;
      }

      const contentLen = clValues[0];
      if (contentLen > MAX_FRAME_BYTES) {
        responseFraming = "content-length";
        buffer = buffer.subarray(headerEnd + sepLen);
        writeMessage(
          makeError(
            null,
            -32600,
            `Message exceeds maximum frame size (${contentLen} > ${MAX_FRAME_BYTES} bytes)`
          )
        );
        discardBytesRemaining = contentLen;
        continue;
      }

      const totalNeeded = headerEnd + sepLen + contentLen;
      if (buffer.length < totalNeeded) return; // Wait for full body

      responseFraming = "content-length";
      const body = buffer
        .subarray(headerEnd + sepLen, totalNeeded)
        .toString("utf8");
      buffer = buffer.subarray(totalNeeded);
      dispatchRawJson(body);
    } else {
      const nl = buffer.indexOf(0x0a);
      if (nl === -1) {
        if (buffer.length > MAX_FRAME_BYTES) {
          buffer = Buffer.alloc(0);
          discardUntilNewline = true;
          writeMessage(
            makeError(
              null,
              -32600,
              `Message exceeds maximum frame size (> ${MAX_FRAME_BYTES} bytes)`
            )
          );
        }
        return; // Wait for newline
      }
      if (nl > MAX_FRAME_BYTES) {
        buffer = buffer.subarray(nl + 1);
        writeMessage(
          makeError(
            null,
            -32600,
            `Message exceeds maximum frame size (${nl} > ${MAX_FRAME_BYTES} bytes)`
          )
        );
        continue;
      }
      const line = buffer.subarray(0, nl).toString("utf8");
      buffer = buffer.subarray(nl + 1);
      dispatchRawJson(line);
    }
  }
}

process.stdin.on("data", (chunk) => {
  let rem = chunk;
  while (rem.length > 0) {
    if (discardBytesRemaining > 0) {
      const drop = Math.min(discardBytesRemaining, rem.length);
      rem = rem.subarray(drop);
      discardBytesRemaining -= drop;
      continue;
    }
    if (discardUntilNewline) {
      const nl = rem.indexOf(0x0a);
      if (nl === -1) return;
      rem = rem.subarray(nl + 1);
      discardUntilNewline = false;
      continue;
    }
    const maxBuf = MAX_FRAME_BYTES + MAX_HEADER_BYTES + 64;
    if (buffer.length + rem.length > maxBuf) {
      const nl = rem.indexOf(0x0a);
      if (nl !== -1 && buffer.length + nl <= maxBuf && !isHeaderBlockPrefix(buffer)) {
        buffer = Buffer.concat([buffer, rem.subarray(0, nl + 1)]);
        rem = rem.subarray(nl + 1);
        drainBuffer();
        continue;
      }
      if (isHeaderBlockPrefix(buffer)) {
        // Let drainBuffer inspect complete headers up to headerEnd; reject oversized payload cleanly.
        const avail = Math.max(0, maxBuf - buffer.length);
        if (avail > 0) {
          buffer = Buffer.concat([buffer, rem.subarray(0, avail)]);
          rem = rem.subarray(avail);
          drainBuffer();
          if (discardBytesRemaining > 0 || discardUntilNewline) continue;
        }
      }
      if (buffer.length + rem.length > maxBuf) {
        buffer = Buffer.alloc(0);
        writeMessage(
          makeError(
            null,
            -32600,
            `Message exceeds maximum frame size (> ${MAX_FRAME_BYTES} bytes)`
          )
        );
        if (nl !== -1) {
          rem = rem.subarray(nl + 1);
          discardUntilNewline = false;
        } else {
          discardUntilNewline = true;
          return;
        }
        continue;
      }
    }
    buffer = buffer.length === 0 ? rem : Buffer.concat([buffer, rem]);
    rem = Buffer.alloc(0);
    drainBuffer();
  }
});

process.stdin.on("end", () => {
  if (discardBytesRemaining > 0 || discardUntilNewline) {
    buffer = Buffer.alloc(0);
    discardBytesRemaining = 0;
    discardUntilNewline = false;
    return;
  }
  if (buffer.length > 0) {
    if (buffer.length > MAX_FRAME_BYTES) {
      buffer = Buffer.alloc(0);
      writeMessage(
        makeError(
          null,
          -32600,
          `Message exceeds maximum frame size (> ${MAX_FRAME_BYTES} bytes)`
        )
      );
      return;
    }
    const tail = buffer.toString("utf8").trim();
    const isHeaderTail = isHeaderBlockPrefix(buffer);
    buffer = Buffer.alloc(0);
    if (tail.length > 0 && !isHeaderTail) {
      dispatchRawJson(tail);
    }
  }
});
