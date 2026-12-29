import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "..");
const SERVER_PATH = path.join(REPO_ROOT, "mcp", "server.mjs");

function hasNativePitBin() {
  if (process.env.ALIEN_PIT_BIN) {
    return fs.existsSync(process.env.ALIEN_PIT_BIN);
  }
  const localBin = path.join(REPO_ROOT, "build", "alien-pit");
  if (fs.existsSync(localBin)) return true;
  const probe = spawnSync("alien-pit", ["version"], { stdio: "ignore" });
  return probe.status === 0;
}

const NATIVE_PIT_AVAILABLE = hasNativePitBin();

let checks = 0;
function check(label, cond) {
  assert.ok(cond, `FAIL: ${label}`);
  checks++;
}
function checkEq(label, got, want) {
  assert.equal(got, want, `FAIL: ${label} (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`);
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
    const t = schema.type;
    if (t === "null" && value !== null) {
      return [`${loc}: expected null, got ${typeof value}`];
    }
    if (t === "boolean" && typeof value !== "boolean") {
      return [`${loc}: expected boolean, got ${typeof value}`];
    }
    if (t === "string" && typeof value !== "string") {
      return [`${loc}: expected string, got ${typeof value}`];
    }
    if (t === "number" && (typeof value !== "number" || Number.isNaN(value))) {
      return [`${loc}: expected number, got ${typeof value}`];
    }
    if (t === "integer" && (typeof value !== "number" || !Number.isInteger(value))) {
      return [`${loc}: expected integer, got ${value}`];
    }
    if (t === "array" && !Array.isArray(value)) {
      return [`${loc}: expected array, got ${typeof value}`];
    }
    if (t === "object" && (typeof value !== "object" || value === null || Array.isArray(value))) {
      return [`${loc}: expected object, got ${typeof value}`];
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
  constructor() {
    this.proc = spawn(process.execPath, [SERVER_PATH], {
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
          new Error(`Server exited prematurely (code=${code}, signal=${signal}, stderr=${this.stderr})`)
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
const sample = `;; comment (fx+ 1 2)
(module demo
  (export bounded)
  (def bounded ((x i64) (n i64)) -> bool
    (if (and (fx>= x 0) (fx< x n)) t nil)))
`;

const client = new McpStdioClient();

try {
  // 1. initialize + notifications/initialized + ping
  const initResp = await client.request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test-mcp", version: "1.0.0" },
  });
  checkEq("initialize protocolVersion", initResp.result.protocolVersion, "2024-11-05");
  checkEq("initialize serverInfo.name", initResp.result.serverInfo.name, "alien-pit-mcp");
  checkEq("initialize serverInfo.version", initResp.result.serverInfo.version, "1.0.0");
  check("initialize capabilities has tools/resources/prompts",
    Boolean(initResp.result.capabilities.tools && initResp.result.capabilities.resources && initResp.result.capabilities.prompts));
  client.notify("notifications/initialized");

  const pingResp = await client.request("ping");
  checkEq("ping returns {}", JSON.stringify(pingResp.result), "{}");

  // 2. tools/list (7 tools)
  const toolsResp = await client.request("tools/list");
  const toolNames = toolsResp.result.tools.map((t) => t.name);
  checkEq("tools/list count == 7", toolNames.length, 7);
  for (const expected of [
    "pit_scan",
    "pit_scan_diff",
    "pit_apply_mutant",
    "pit_emit_schemata",
    "pit_score",
    "pit_scan_dir",
    "pit_run",
  ]) {
    check(`tools/list contains ${expected}`, toolNames.includes(expected));
  }

  // 3. resources/list (4 resources) & resources/read
  const resListResp = await client.request("resources/list");
  const resUris = resListResp.result.resources.map((r) => r.uri);
  checkEq("resources/list count == 4", resUris.length, 4);
  for (const uri of [
    "alien-pit://llms.txt",
    "alien-pit://agents.md",
    "alien-pit://skill.md",
    "alien-pit://schema/report-v2.json",
  ]) {
    check(`resources/list contains ${uri}`, resUris.includes(uri));
  }

  const llmsRead = await client.request("resources/read", { uri: "alien-pit://llms.txt" });
  check("read alien-pit://llms.txt contains alien-pit",
    llmsRead.result.contents[0].text.includes("alien-pit"));
  checkEq("llms.txt mimeType", llmsRead.result.contents[0].mimeType, "text/plain");

  const skillRead = await client.request("resources/read", { uri: "alien-pit://skill.md" });
  check("read alien-pit://skill.md has frontmatter",
    skillRead.result.contents[0].text.includes("name: alien-pit"));

  const agentsRead = await client.request("resources/read", { uri: "alien-pit://agents.md" });
  check("read alien-pit://agents.md non-empty",
    agentsRead.result.contents[0].text.includes("Hard Invariants"));

  const schemaRead = await client.request("resources/read", { uri: "alien-pit://schema/report-v2.json" });
  const schemaObj = JSON.parse(schemaRead.result.contents[0].text);
  checkEq("schema $schema Draft 2020-12", schemaObj.$schema, "https://json-schema.org/draft/2020-12/schema");
  checkEq("schema mimeType", schemaRead.result.contents[0].mimeType, "application/schema+json");

  // 4. prompts/list (2 prompts) & prompts/get
  const promptsResp = await client.request("prompts/list");
  const promptNames = promptsResp.result.prompts.map((p) => p.name);
  checkEq("prompts/list count == 2", promptNames.length, 2);
  check("prompts/list has kill-survivors & pr-diff-gate",
    promptNames.includes("kill-survivors") && promptNames.includes("pr-diff-gate"));

  const pKill = await client.request("prompts/get", {
    name: "kill-survivors",
    arguments: { target: "lib/demo.aln", test_cmd: "./test_demo" },
  });
  check("prompts/get kill-survivors mentions repro_hint & pit:ignore",
    pKill.result.messages[0].content.text.includes("repro_hint") &&
    pKill.result.messages[0].content.text.includes("pit:ignore"));

  const pPr = await client.request("prompts/get", {
    name: "pr-diff-gate",
    arguments: { target: "lib/demo.aln" },
  });
  check("prompts/get pr-diff-gate mentions --diff-base & --sarif",
    pPr.result.messages[0].content.text.includes("--diff-base origin/main") &&
    pPr.result.messages[0].content.text.includes("--sarif"));

  // 5. pit_scan: full + fields projection + limit + kinds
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
  checkEq("pit_scan projection keys exact",
    Object.keys(scanProj.data.mutants[0]).sort().join(","),
    "id,kind,line");

  const scanKinds = await client.callTool("pit_scan", {
    source: sample,
    kinds: ["boundary"],
  });
  check("pit_scan kinds=[boundary] non-empty", scanKinds.data.total >= 2);
  check("pit_scan kinds=[boundary] all boundary",
    scanKinds.data.mutants.every((m) => m.kind === "boundary"));

  // 6. pit_scan_diff: matching suffix + non-matching bar_demo.aln suffix collision guard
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
  const applied = await client.callTool("pit_apply_mutant", {
    source: sample,
    mutant_id: 1,
  });
  check("pit_apply_mutant id=1 succeeds", !applied.isError);
  checkEq("pit_apply_mutant id=1 echoes mutant_id", applied.data.mutant_id, 1);
  check("pit_apply_mutant patched_source differs", applied.data.patched_source !== sample);

  const appliedOob = await client.callTool("pit_apply_mutant", {
    source: sample,
    mutant_id: 99999,
  });
  check("pit_apply_mutant OOB returns isError: true", appliedOob.isError === true);

  const appliedZero = await client.callTool("pit_apply_mutant", {
    source: sample,
    mutant_id: 0,
  });
  check("pit_apply_mutant id=0 returns isError: true", appliedZero.isError === true);

  // 8. pit_emit_schemata: verifies Full-Call wrapping
  const schem = await client.callTool("pit_emit_schemata", {
    source: sample,
    id_expr: "(pit-active-id)",
  });
  check("pit_emit_schemata succeeds", !schem.isError);
  check("pit_emit_schemata wraps with (fx= (pit-active-id)",
    schem.data.schemata_source.includes("(fx= (pit-active-id)"));
  check("pit_emit_schemata Full-Call wraps (or (fx>= x 0)",
    schem.data.schemata_source.includes("(or (fx>= x 0)"));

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

  const scNeg = await client.callTool("pit_score", {
    killed: -1,
    survived: 0,
  });
  check("pit_score negative returns isError: true", scNeg.isError === true);

  // 10 & 11. Native CLI tools (`pit_scan_dir`, `pit_run`) — full live E2E when native binary exists,
  // or structured `isError: true` graceful degradation when running in WASM-only CI without `alien`.
  if (NATIVE_PIT_AVAILABLE) {
    // 10. pit_scan_dir against lib/
    const dirScan = await client.callTool("pit_scan_dir", { dir: "lib", top: 5 });
    check("pit_scan_dir(lib) succeeds", !dirScan.isError);
    check("pit_scan_dir(lib) finds >= 1 file", dirScan.data.total_files >= 1);
    check("pit_scan_dir(lib) finds > 1000 mutants", dirScan.data.total_mutants > 1000);
    checkEq("pit_scan_dir(lib) top file is pit_core.aln", dirScan.data.files[0].path, "pit_core.aln");

    // 11. pit_run: live temp-dir mutation test -> JSON v2 with elapsed_ms > 0 & exit_code == 0
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "alien-pit-mcp-e2e-"));
    try {
      const modPath = path.join(tmpDir, "demo.aln");
      const origPath = path.join(tmpDir, "demo.orig");
      const modSrc = `(export check-x)\n(def check-x ((x i64)) -> bool (fx< x 10))\n`;
      fs.writeFileSync(modPath, modSrc, "utf8");
      fs.writeFileSync(origPath, modSrc, "utf8");

      const runRes = await client.callTool("pit_run", {
        target: "demo.aln",
        test_cmd: 'sleep 0.01; if cmp -s demo.aln demo.orig; then exit 0; else exit 1; fi',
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

      // Validate live pit_run JSON v2 payload (minus MCP's exit_code wrapper field) against report-v2.schema.json
      const { exit_code: _ec, ...liveReportV2 } = runRes.data;
      const liveSchemaErrs = validateSchema(schemaObj, schemaObj, liveReportV2);
      checkEq("live pit_run JSON v2 conforms to report-v2.schema.json", liveSchemaErrs.length, 0);

      // Also verify exit_code == 2 quality gate returns parsed JSON v2 cleanly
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
      check("pit_run gate fail lists survivors with repro_hint",
        gateFail.data.survived_mutants.length >= 2 &&
        gateFail.data.survived_mutants[0].repro_hint.includes("--lines"));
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

  // 13. Structural conformance: benchmarks/self_mutation_pit_core.json & benchmarks/demo_alien_candle_ac_shape.json
  const selfBench = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "benchmarks", "self_mutation_pit_core.json"), "utf8")
  );
  const selfErrs = validateSchema(schemaObj, schemaObj, selfBench);
  checkEq(`self_mutation_pit_core.json conforms to report-v2.schema.json (${selfErrs.slice(0, 3).join("; ")})`,
    selfErrs.length, 0);

  const candleBench = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "benchmarks", "demo_alien_candle_ac_shape.json"), "utf8")
  );
  const candleErrs = validateSchema(schemaObj, schemaObj, candleBench);
  checkEq(`demo_alien_candle_ac_shape.json conforms to report-v2.schema.json (${candleErrs.slice(0, 3).join("; ")})`,
    candleErrs.length, 0);

  // 14. Validate docs/mcp-configs.json parses cleanly and has all 5 clients
  const mcpCfgs = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "docs", "mcp-configs.json"), "utf8")
  );
  for (const c of ["claude_code", "antigravity", "cursor", "codex", "windsurf"]) {
    check(`mcp-configs.json includes ${c}`, Boolean(mcpCfgs.clients && mcpCfgs.clients[c]));
  }

  // 15. Verify Content-Length framing support on a fresh server invocation (shebang ./mcp/server.mjs)
  const clOut = await new Promise((resolve, reject) => {
    const p = spawn(SERVER_PATH, [], { cwd: REPO_ROOT, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d.toString("utf8")));
    p.stderr.on("data", (d) => (err += d.toString("utf8")));
    p.on("error", reject);
    p.on("exit", (code) => {
      if (code !== 0) reject(new Error(`Content-Length server exited ${code}: ${err}`));
      else resolve(out);
    });
    const body = JSON.stringify({ jsonrpc: "2.0", id: 42, method: "ping" });
    p.stdin.end(`Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}`);
  });
  check("Content-Length framing replies with Content-Length header & id=42",
    clOut.startsWith("Content-Length:") && clOut.includes('"id":42') && clOut.includes('"result":{}'));

  // 16. Verify 0 host home path leaks across all 6 owned files
  const leakNeedle = "/" + "Users" + "/";
  const ownedFiles = [
    "package.json",
    "mcp/server.mjs",
    "tests/test_mcp.mjs",
    "skills/alien-pit/SKILL.md",
    "docs/schema/report-v2.schema.json",
    "docs/mcp-configs.json",
  ];
  for (const rel of ownedFiles) {
    const txt = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    check(`0 host path leaks in ${rel}`, !txt.includes(leakNeedle));
  }

  console.log(
    `ALIEN_PIT_MCP PASS: ${checks} checks, 7 tools, 4 resources, 2 prompts, ${NATIVE_PIT_AVAILABLE ? "native-cli=live" : "native-cli=graceful-skip"}, 100x rapid scan (${dt.toFixed(1)}ms), schema & benchmarks valid`
  );
} finally {
  await client.close();
}
