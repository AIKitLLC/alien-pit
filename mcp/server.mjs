#!/usr/bin/env node
/**
 * alien-pit-mcp — Zero-dependency MCP server (JSON-RPC 2.0 over stdio)
 * Powered by alien-pit zero-import WASM runtime + native alien-pit CLI.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..");

const SERVER_INFO = { name: "alien-pit-mcp", version: "1.1.0" };
const PROTOCOL_VERSION = "2024-11-05";

const STANDARD_KINDS = [
  "boundary",
  "cond_neg",
  "arith",
  "bitwise",
  "bool_const",
  "branch",
];

const VALID_KINDS = new Set([
  ...STANDARD_KINDS,
  "eq_neg",
  "const_num",
  "return_val",
]);

const WASM_ERR_NAMES = {
  [-1]: "ALIEN_PIT_ERR_INVALID_ARG",
  [-2]: "ALIEN_PIT_ERR_NULL_PTR",
  [-3]: "ALIEN_PIT_ERR_BUF_TOO_SMALL",
  [-4]: "ALIEN_PIT_ERR_OUT_OF_RANGE",
  [-5]: "ALIEN_PIT_ERR_INTERNAL",
};

// ---------------------------------------------------------------------------
// 1. Zero-import WASM engine with fixed pre-allocated scratch buffers (0 KiB growth)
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

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

// Fixed scratch capacities — allocated once at startup, reused across all calls.
// Zero per-call alien_wasm_alloc -> 0 KiB linear memory growth across 1,000+ calls.
const IN_CAP = 1024 * 1024; // 1 MiB source buffer
const AUX_CAP = 512 * 1024; // 512 KiB diff / id_expr buffer
const SFX_CAP = 1024; // 1 KiB target_suffix buffer (WASM max)
const OUT_CAP = 2 * 1024 * 1024; // 2 MiB output JSON / schemata buffer

const inPtr = ex.alien_wasm_alloc(IN_CAP);
const auxPtr = ex.alien_wasm_alloc(AUX_CAP);
const sfxPtr = ex.alien_wasm_alloc(SFX_CAP);
const outPtr = ex.alien_wasm_alloc(OUT_CAP);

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

class ToolError extends Error {
  constructor(message, code = "TOOL_ERROR", extra = undefined) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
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

function expandKindsFilter(kinds) {
  if (kinds == null) return null;
  if (!Array.isArray(kinds)) {
    throw new ToolError("'kinds' must be an array of strings", "INVALID_ARG");
  }
  if (kinds.length === 0) return null;
  const set = new Set();
  for (const raw of kinds) {
    if (typeof raw !== "string") {
      throw new ToolError("'kinds' entries must be strings", "INVALID_ARG");
    }
    const k = raw.trim();
    if (k === "all" || k === "strong") {
      for (const v of VALID_KINDS) set.add(v);
    } else if (k === "standard") {
      for (const v of STANDARD_KINDS) set.add(v);
    } else if (k === "fast") {
      set.add("boundary");
      set.add("cond_neg");
    } else if (VALID_KINDS.has(k)) {
      set.add(k);
    } else {
      throw new ToolError(
        `Unknown mutant kind '${k}' (valid: boundary, cond_neg, arith, bitwise, bool_const, branch, eq_neg, const_num, return_val, fast, standard, strong, all)`,
        "INVALID_ARG"
      );
    }
  }
  return set;
}

function applyLimitAndProjection(mutants, limit, fields) {
  let sliced = mutants;
  if (limit != null) {
    if (!Number.isInteger(limit) || limit < 0) {
      throw new ToolError(
        "'limit' must be a non-negative integer",
        "INVALID_ARG"
      );
    }
    sliced = mutants.slice(0, limit);
  }
  if (fields != null) {
    if (!Array.isArray(fields) || !fields.every((f) => typeof f === "string")) {
      throw new ToolError(
        "'fields' must be an array of strings",
        "INVALID_ARG"
      );
    }
    if (fields.length > 0) {
      sliced = sliced.map((m) => {
        const out = {};
        for (const f of fields) {
          if (Object.prototype.hasOwnProperty.call(m, f)) {
            out[f] = m[f];
          }
        }
        return out;
      });
    }
  }
  return sliced;
}

// ---------------------------------------------------------------------------
// 4. Seven Agent-Optimized Tool Handlers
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
  const total = parsed.total;
  const outMutants = applyLimitAndProjection(
    parsed.mutants,
    args.limit,
    args.fields
  );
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
    ["min_score_bps", minScoreBps],
  ]) {
    if (typeof v !== "number" || !Number.isInteger(v)) {
      throw new ToolError(`'${k}' must be an integer`, "INVALID_ARG");
    }
  }
  if (minScoreBps < 0 || minScoreBps > 10000) {
    throw new ToolError(
      "'min_score_bps' must be between 0 and 10000",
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
  if (args.in_process != null && typeof args.in_process !== "boolean") {
    throw new ToolError("'in_process' must be a boolean", "INVALID_ARG");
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

  if (args.build_cmd != null && args.build_cmd.length > 0) {
    argv.push("--build-cmd", String(args.build_cmd));
  }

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
    if (!Number.isInteger(args.jobs) || args.jobs < 1) {
      throw new ToolError("'jobs' must be a positive integer", "INVALID_ARG");
    }
    argv.push("--jobs", String(args.jobs));
  }
  if (!addedStageDir && args.stage_dir != null && args.stage_dir.length > 0) {
    argv.push("--stage-dir", String(args.stage_dir));
  }
  if (args.diff_base != null && args.diff_base.length > 0) {
    argv.push("--diff-base", String(args.diff_base));
  }
  if (args.diff_file != null && args.diff_file.length > 0) {
    argv.push("--diff", String(args.diff_file));
  }
  if (args.lines != null && args.lines.length > 0) {
    argv.push("--lines", String(args.lines));
  }
  if (args.fn != null && args.fn.length > 0) {
    argv.push("--fn", String(args.fn));
  }
  if (args.kinds != null && args.kinds.length > 0) {
    argv.push("--kinds", String(args.kinds));
  }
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
  if (args.min_score_bps != null) {
    if (
      !Number.isInteger(args.min_score_bps) ||
      args.min_score_bps < 0 ||
      args.min_score_bps > 10000
    ) {
      throw new ToolError(
        "'min_score_bps' must be an integer in 0..10000",
        "INVALID_ARG"
      );
    }
    argv.push("--min-score", String(args.min_score_bps));
  }
  if (args.baseline != null && args.baseline.length > 0) {
    argv.push("--baseline", String(args.baseline));
  }
  if (args.max_drop_bps != null) {
    if (!Number.isInteger(args.max_drop_bps) || args.max_drop_bps < 0) {
      throw new ToolError(
        "'max_drop_bps' must be a non-negative integer",
        "INVALID_ARG"
      );
    }
    argv.push("--max-drop-bps", String(args.max_drop_bps));
  }
  if (args.sarif_out != null && args.sarif_out.length > 0) {
    argv.push("--sarif", String(args.sarif_out));
  }
  if (args.html_out != null && args.html_out.length > 0) {
    argv.push("--html", String(args.html_out));
  }
  if (args.history_file != null && args.history_file.length > 0) {
    argv.push("--history-file", String(args.history_file));
  }
  if (args.test_file != null && args.test_file.length > 0) {
    argv.push("--test-file", String(args.test_file));
  }
  if (args.in_process === true) {
    argv.push("--in-process");
  }
  if (args.id_expr != null && args.id_expr.length > 0) {
    argv.push("--id-expr", String(args.id_expr));
  }
  if (args.env_var != null && args.env_var.length > 0) {
    argv.push("--env-var", String(args.env_var));
  }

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
    // while still producing a complete machine-readable JSON v2 report.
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
// 5. MCP Tool, Resource, and Prompt Definitions
// ---------------------------------------------------------------------------
const TOOLS = [
  {
    name: "pit_scan",
    description:
      "Scan Alien (.aln) source for mutation sites via zero-import WASM. Supports token-saving 'kinds' filtering, 'limit', and 'fields' projection.",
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
            "Optional family filter across all 9 families (boundary, cond_neg, arith, bitwise, bool_const, branch, eq_neg, const_num, return_val) or presets (fast, standard, strong, all).",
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
      "Scan Alien (.aln) source restricted to lines added/modified in a unified diff via zero-import WASM, with strict path-suffix boundary matching.",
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
      "Apply a 1-based mutant_id to Alien source via zero-import WASM and return the exact patched source.",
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
      "Emit 1-compile Full-Call Mutant Schemata wrapping eligible mutants with (if (fx= <id_expr> <id>) <mut> <orig>) via zero-import WASM.",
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
      "Compute PITest mutation score in basis points (0..10000; timeout counts as killed) and threshold status via zero-import WASM.",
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
          description:
            "Family filter (fast, standard, strong, all, or CSV of the 9 families: boundary, cond_neg, arith, bitwise, bool_const, branch, eq_neg, const_num, return_val).",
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
      "Execute native alien-pit v1.1.0 mutation testing with --json-stdout (9 families, --history-file cache, --html report, --in-process schemata), returning JSON v2 report plus exit_code (0=pass, 1=error, 2=gate failed).",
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
        jobs: { type: "integer", minimum: 1 },
        stage_dir: { type: "string" },
        diff_base: { type: "string" },
        diff_file: { type: "string" },
        lines: { type: "string" },
        fn: { type: "string" },
        kinds: {
          type: "string",
          description:
            "Family filter (fast, standard, strong, all, or CSV of boundary, cond_neg, arith, bitwise, bool_const, branch, eq_neg, const_num, return_val).",
        },
        max: { type: "integer", minimum: 1 },
        timeout: { type: "integer", minimum: 1 },
        min_score_bps: { type: "integer", minimum: 0, maximum: 10000 },
        baseline: { type: "string" },
        max_drop_bps: { type: "integer", minimum: 0 },
        sarif_out: { type: "string" },
        html_out: {
          type: "string",
          description: "Output path for self-contained annotated HTML report (--html).",
        },
        history_file: {
          type: "string",
          description: "Path to content-hash incremental history cache JSON (--history-file).",
        },
        test_file: {
          type: "string",
          description: "Path to test file hashed into incremental history cache fingerprint (--test-file).",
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
  pit_scan_dir: handlePitScanDir,
  pit_run: handlePitRun,
};

const RESOURCES = [
  {
    uri: "alien-pit://llms.txt",
    name: "llms.txt",
    mimeType: "text/plain",
    description:
      "Compact LLM overview of alien-pit CLI, C-ABI v2, WASM exports, and JSON v2.",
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
      "Agent Skill operational guide for alien-pit MCP tools and CLI fallback.",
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
];

const PROMPTS = [
  {
    name: "kill-survivors",
    description:
      "Closed-loop workflow to scan, run fast mutation families, kill surviving mutants with targeted tests or scoped ignores, re-verify via repro_hint, and ratchet baseline.",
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
      "PR incremental mutation quality gate using --diff-base origin/main --jobs 8 --stage-dir . --sarif.",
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
              `Kill surviving mutants in ${target}:`,
              `1. Scan with pit_scan (fields: ["id","line","kind","fn","orig","repl"], kinds: ["fast"]) or pit_scan_dir to inspect hotspots.`,
              `2. Run pit_run on ${target}${buildLine} with test_cmd="${testCmd}", kinds="fast" (CLI equivalent: --kinds fast --json-stdout).`,
              `3. Read survived_mutants[].{fn,line,kind,orig,repl,source_line,repro_hint} from the JSON v2 report.`,
              `4. For each survivor, add a targeted unit test that kills it; only if provably equivalent, add a narrow inline "; pit:ignore[kind] <reason>".`,
              `5. Re-verify each fixed survivor fast using its repro_hint (--lines L --kinds K).`,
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
              `Run an incremental PR mutation gate on ${target}:`,
              `1. Inspect diff-scoped mutants first via pit_scan_diff (fields: ["id","line","kind","fn","orig","repl"]) to confirm non-zero PR coverage.`,
              `2. Execute pit_run with mode="parallel-stage", diff_base="${diffBase}", jobs=8, stage_dir=".", min_score_bps=${minScore}, sarif_out="build/pit-pr.sarif" (CLI: --diff-base ${diffBase} --jobs 8 --stage-dir . --min-score ${minScore} --json-stdout --sarif build/pit-pr.sarif).`,
              `3. Enforce exit code contract: 0=pass, 1=fail-closed setup/baseline error, 2=score/baseline/all_unviable gate failure.`,
              `4. If exit_code == 2, inspect survived_mutants[].{source_line,repro_hint}, add tests for changed lines, and re-run the PR gate until exit_code == 0.`,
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
        if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(TOOL_HANDLERS, name)) {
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

function drainBuffer() {
  while (buffer.length > 0) {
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

    // Detect Content-Length header framing vs NDJSON
    const prefix = buffer
      .subarray(0, Math.min(buffer.length, 32))
      .toString("ascii")
      .toLowerCase();
    if (prefix.startsWith("content-length:")) {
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
      if (headerEnd === -1) return; // Wait for complete headers

      const headerText = buffer.subarray(0, headerEnd).toString("ascii");
      const match = /content-length:\s*(\d+)/i.exec(headerText);
      if (!match) {
        buffer = buffer.subarray(headerEnd + sepLen);
        writeMessage(makeError(null, -32700, "Invalid Content-Length header"));
        continue;
      }
      const contentLen = Number.parseInt(match[1], 10);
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
      if (nl === -1) return; // Wait for newline
      const line = buffer.subarray(0, nl).toString("utf8");
      buffer = buffer.subarray(nl + 1);
      dispatchRawJson(line);
    }
  }
}

process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  drainBuffer();
});

process.stdin.on("end", () => {
  if (buffer.length > 0) {
    const tail = buffer.toString("utf8").trim();
    buffer = Buffer.alloc(0);
    if (tail.length > 0 && !tail.toLowerCase().startsWith("content-length:")) {
      dispatchRawJson(tail);
    }
  }
});
