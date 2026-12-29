// examples/node/wasm_embed.mjs -- Minimal zero-import WASM embedder example.
// Run from anywhere:
//   node examples/node/wasm_embed.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const builtWasm = path.join(here, "..", "..", "build", "alien-pit.wasm");
const wasmPath = fs.existsSync(builtWasm)
  ? builtWasm
  : path.join(here, "..", "..", "site", "alien-pit.wasm");

const wasmBytes = fs.readFileSync(wasmPath);
const mod = new WebAssembly.Module(wasmBytes);
const imports = WebAssembly.Module.imports(mod);
if (imports.length !== 0) {
  throw new Error(`Expected 0 host imports, got ${imports.length}`);
}

const ex = new WebAssembly.Instance(mod).exports;
const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

// Pre-allocate fixed scratch buffers once so repeated calls keep 0 B linear memory growth.
const IN_CAP = 64 * 1024;
const DIFF_CAP = 16 * 1024;
const SFX_CAP = 1024;
const ID_CAP = 256;
const OUT_CAP = 64 * 1024;

const inPtr = ex.alien_wasm_alloc(IN_CAP);
const diffPtr = ex.alien_wasm_alloc(DIFF_CAP);
const sfxPtr = ex.alien_wasm_alloc(SFX_CAP);
const idPtr = ex.alien_wasm_alloc(ID_CAP);
const outPtr = ex.alien_wasm_alloc(OUT_CAP);

function writeUtf8(ptr, cap, text) {
  const bytes = enc.encode(text);
  if (bytes.length > cap) {
    throw new Error(`Input (${bytes.length} B) exceeds buffer (${cap} B)`);
  }
  new Uint8Array(ex.memory.buffer, ptr, bytes.length).set(bytes);
  return bytes.length;
}

function readUtf8(ptr, len) {
  return dec.decode(new Uint8Array(ex.memory.buffer, ptr, len));
}

const src =
  ";; comment (fx+ 1 2)\n" +
  "(module sample\n" +
  "  (export bounded)\n" +
  "  (def bounded ((x i64) (n i64)) -> bool\n" +
  "    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";

const diffMatch =
  "--- a/lib/sample.aln\n" +
  "+++ b/lib/sample.aln\n" +
  "@@ -5 +5 @@\n" +
  "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";

const diffCollision =
  "--- a/lib/bar_sample.aln\n" +
  "+++ b/lib/bar_sample.aln\n" +
  "@@ -5 +5 @@\n" +
  "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";

const abi = ex.pit_wasm_abi_version();
const srcLen = writeUtf8(inPtr, IN_CAP, src);
const count = ex.pit_wasm_count_mutants(inPtr, srcLen);

const scanLen = ex.pit_wasm_scan_json(inPtr, srcLen, outPtr, OUT_CAP);
if (scanLen < 0) throw new Error(`pit_wasm_scan_json failed: ${scanLen}`);
const scan = JSON.parse(readUtf8(outPtr, scanLen));

const patchLen = ex.pit_wasm_apply_mutant(inPtr, srcLen, 1, outPtr, OUT_CAP);
if (patchLen < 0) throw new Error(`pit_wasm_apply_mutant failed: ${patchLen}`);
const patched = readUtf8(outPtr, patchLen);

const idLen = writeUtf8(idPtr, ID_CAP, "(pit-active-id)");
const schemataLen = ex.pit_wasm_emit_schemata(inPtr, srcLen, idPtr, idLen, outPtr, OUT_CAP);
if (schemataLen < 0) throw new Error(`pit_wasm_emit_schemata failed: ${schemataLen}`);

const sfxLen = writeUtf8(sfxPtr, SFX_CAP, "sample.aln");
const diffLen = writeUtf8(diffPtr, DIFF_CAP, diffMatch);
const diffScanLen = ex.pit_wasm_scan_diff_json(inPtr, srcLen, diffPtr, diffLen, sfxPtr, sfxLen, outPtr, OUT_CAP);
if (diffScanLen < 0) throw new Error(`pit_wasm_scan_diff_json(match) failed: ${diffScanLen}`);
const diffScan = JSON.parse(readUtf8(outPtr, diffScanLen));

const collLen = writeUtf8(diffPtr, DIFF_CAP, diffCollision);
const collScanLen = ex.pit_wasm_scan_diff_json(inPtr, srcLen, diffPtr, collLen, sfxPtr, sfxLen, outPtr, OUT_CAP);
if (collScanLen < 0) throw new Error(`pit_wasm_scan_diff_json(collision) failed: ${collScanLen}`);
const collScan = JSON.parse(readUtf8(outPtr, collScanLen));

const score = ex.pit_wasm_score_bps(20, 1, 3);

// v3 exports: equivalents, coverage instrumentation, report diff, shard count
const eqSrc = "(def eqp ((x i64)) -> i64 (fx+ x 0))\n";
const eqLen = writeUtf8(inPtr, IN_CAP, eqSrc);
const eqCount = ex.pit_wasm_count_equivalents(inPtr, eqLen);
const eqJsonLen = ex.pit_wasm_equivalents_json(inPtr, eqLen, outPtr, OUT_CAP);
if (eqJsonLen < 0) throw new Error(`pit_wasm_equivalents_json failed: ${eqJsonLen}`);
const eqJson = JSON.parse(readUtf8(outPtr, eqJsonLen));

const probeLen = writeUtf8(idPtr, ID_CAP, "cov-hit");
const covLen = ex.pit_wasm_instrument_cov(inPtr, eqLen, idPtr, probeLen, outPtr, OUT_CAP);
if (covLen < 0) throw new Error(`pit_wasm_instrument_cov failed: ${covLen}`);

const prevRep = '{"score_bps":8000,"survived":1,"killed":4,"total":5,"survived_mutants":[{"fn":"f","line":10,"kind":"boundary"}]}';
const currRep = '{"score_bps":6000,"survived":2,"killed":3,"total":5,"survived_mutants":[{"fn":"f","line":10,"kind":"boundary"},{"fn":"g","line":20,"kind":"arith"}]}';
const prevLen = writeUtf8(inPtr, IN_CAP, prevRep);
const currLen = writeUtf8(diffPtr, DIFF_CAP, currRep);
const repDiffLen = ex.pit_wasm_diff_reports_json(inPtr, prevLen, diffPtr, currLen, outPtr, OUT_CAP);
if (repDiffLen < 0) throw new Error(`pit_wasm_diff_reports_json failed: ${repDiffLen}`);
const repDiff = JSON.parse(readUtf8(outPtr, repDiffLen));

writeUtf8(inPtr, IN_CAP, src);
const shard0 = ex.pit_wasm_shard_count(inPtr, srcLen, 0, 2);
const shard1 = ex.pit_wasm_shard_count(inPtr, srcLen, 1, 2);

// Steady-state buffer reuse check (0 B growth).
const memBefore = ex.memory.buffer.byteLength;
for (let i = 0; i < 50; i++) {
  const n = ex.pit_wasm_scan_json(inPtr, srcLen, outPtr, OUT_CAP);
  if (n !== scanLen) throw new Error(`Unexpected scanLen on iter ${i}: ${n}`);
}
const memDelta = ex.memory.buffer.byteLength - memBefore;

console.log(
  JSON.stringify(
    {
      wasm_bytes: wasmBytes.byteLength,
      host_imports: imports.length,
      abi_version: abi,
      count,
      scan_total: scan.total,
      patched_differs: patched !== src,
      schemata_bytes: schemataLen,
      diff_match_total: diffScan.total,
      diff_collision_total: collScan.total,
      score_bps_20_1_3: score,
      equiv_count: eqCount,
      equiv_total: eqJson.total,
      cov_bytes: covLen,
      rep_diff_regressed: repDiff.regressed,
      shards_2: [shard0, shard1],
      mem_delta_bytes_50x: memDelta,
    },
    null,
    2
  )
);
