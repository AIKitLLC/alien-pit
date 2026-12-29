import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const wasmPath = path.join(here, "..", "build", "alien-pit.wasm");

const bytes = fs.readFileSync(wasmPath);
assert.ok(bytes.byteLength < 128 * 1024, `alien-pit.wasm exceeds 128 KiB: ${bytes.byteLength}`);

const mod = new WebAssembly.Module(bytes);
const imports = WebAssembly.Module.imports(mod);
assert.equal(imports.length, 0, `expected 0 host imports, got ${imports.length}`);

const inst = new WebAssembly.Instance(mod);
const ex = inst.exports;

let checks = 0;
function check(label, cond) {
  assert.ok(cond, `FAIL: ${label}`);
  checks++;
}
function checkEq(label, got, want) {
  assert.equal(got, want, `FAIL: ${label} (got ${got}, want ${want})`);
  checks++;
}
function noTrap(label, fn) {
  try {
    return fn();
  } catch (err) {
    assert.fail(`TRAP in ${label}: ${err}`);
  }
}

checkEq("pit_wasm_abi_version == 3", ex.pit_wasm_abi_version(), 3);
const pitWasmExports = Object.keys(ex).filter((k) => k.startsWith("pit_wasm_"));
checkEq("exactly 12 pit_wasm_* exports", pitWasmExports.length, 12);

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

// NOTE on Alien's WASM FFI allocator:
// `alien_wasm_alloc` / `alien_wasm_free` uses a linear bump-style FFI arena without
// coalescing freed regions back to the OS/WASM memory page count. Callers invoking
// `pit_wasm_*` repeatedly in loops MUST pre-allocate and reuse fixed scratch buffers
// (inPtr / outPtr) to maintain 0 KiB linear memory growth (verified below!).
function writeInto(ptr, raw) {
  new Uint8Array(ex.memory.buffer, ptr, raw.length).set(raw);
  return raw.length;
}
function readStr(ptr, len) {
  return dec.decode(new Uint8Array(ex.memory.buffer, ptr, len));
}

const IN_CAP = 131072;
const DIFF_CAP = 16384;
const SFX_CAP = 1024;
const ID_CAP = 256;
const OUT_CAP = 131072;

const inPtr = ex.alien_wasm_alloc(IN_CAP);
const diffPtr = ex.alien_wasm_alloc(DIFF_CAP);
const sfxPtr = ex.alien_wasm_alloc(SFX_CAP);
const idPtr = ex.alien_wasm_alloc(ID_CAP);
const outPtr = ex.alien_wasm_alloc(OUT_CAP);

const sample = `;; comment (fx+ 1 2)
(module sample
  (export bounded)
  (def bounded ((x i64) (n i64)) -> bool
    (if (and (fx>= x 0) (fx< x n)) t nil)))
`;
const sampleLen = writeInto(inPtr, enc.encode(sample));

// 1. Core scan / apply / schemata / diff functionality
const count = ex.pit_wasm_count_mutants(inPtr, sampleLen);
check("count_mutants >= 7", count >= 7);

const jlen = ex.pit_wasm_scan_json(inPtr, sampleLen, outPtr, OUT_CAP);
check("scan_json > 20", jlen > 20);
const scan = JSON.parse(readStr(outPtr, jlen));
checkEq("scan.total == count", scan.total, count);
checkEq("scan.mutants.length == count", scan.mutants.length, count);

// Exact-len and exact-len-1 buffer boundaries
checkEq("scan_json exact_len fits", ex.pit_wasm_scan_json(inPtr, sampleLen, outPtr, jlen), jlen);
checkEq("scan_json exact_len-1 -> -3", ex.pit_wasm_scan_json(inPtr, sampleLen, outPtr, jlen - 1), -3);
checkEq("scan_json out_cap=0 -> -3", ex.pit_wasm_scan_json(inPtr, sampleLen, outPtr, 0), -3);

const plen = ex.pit_wasm_apply_mutant(inPtr, sampleLen, 1, outPtr, OUT_CAP);
check("apply_mutant > 0", plen > 0);
const patched = readStr(outPtr, plen);
check("patched differs from original", patched !== sample);
checkEq("apply_mutant exact_len-1 -> -3", ex.pit_wasm_apply_mutant(inPtr, sampleLen, 1, outPtr, plen - 1), -3);

const idLen = writeInto(idPtr, enc.encode("(pit-active-id)"));
const sclen = ex.pit_wasm_emit_schemata(inPtr, sampleLen, idPtr, idLen, outPtr, OUT_CAP);
check("emit_schemata > sampleLen", sclen > sampleLen);
const schemata = readStr(outPtr, sclen);
check("schemata contains (fx= (pit-active-id)", schemata.includes("(fx= (pit-active-id)"));
check("schemata contains (or (fx>= x 0)", schemata.includes("(or (fx>= x 0)"));

// Unified-diff incremental scan + NULL sfx (0,0) + suffix collision + in-hunk +++
const udiff =
  "--- a/lib/sample.aln\n" +
  "+++ b/lib/sample.aln\n" +
  "@@ -5 +5 @@\n" +
  "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
const udiffLen = writeInto(diffPtr, enc.encode(udiff));
const sfxLen = writeInto(sfxPtr, enc.encode("sample.aln"));

const dlen = ex.pit_wasm_scan_diff_json(inPtr, sampleLen, diffPtr, udiffLen, sfxPtr, sfxLen, outPtr, OUT_CAP);
check("scan_diff_json > 20", dlen > 20);
const diffScan = JSON.parse(readStr(outPtr, dlen));
checkEq("scan_diff_json total == count", diffScan.total, count);

// sfx_ptr=0, sfx_len=0 matches all files (parity with native C-ABI!)
const dlenAll = ex.pit_wasm_scan_diff_json(inPtr, sampleLen, diffPtr, udiffLen, 0, 0, outPtr, OUT_CAP);
checkEq("scan_diff_json sfx=(0,0) matches all files", dlenAll, dlen);

// Untouched file -> 0 mutants
const otherLen = writeInto(sfxPtr, enc.encode("untouched.aln"));
const dlen0 = ex.pit_wasm_scan_diff_json(inPtr, sampleLen, diffPtr, udiffLen, sfxPtr, otherLen, outPtr, OUT_CAP);
checkEq("scan_diff_json untouched total == 0", JSON.parse(readStr(outPtr, dlen0)).total, 0);

// Suffix boundary collision: bar_sample.aln MUST NOT match sample.aln!
const collDiff =
  "--- a/lib/bar_sample.aln\n" +
  "+++ b/lib/bar_sample.aln\n" +
  "@@ -5 +5 @@\n" +
  "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
const collLen = writeInto(diffPtr, enc.encode(collDiff));
const sfxLen2 = writeInto(sfxPtr, enc.encode("sample.aln"));
const cdiffLen = ex.pit_wasm_scan_diff_json(inPtr, sampleLen, diffPtr, collLen, sfxPtr, sfxLen2, outPtr, OUT_CAP);
checkEq("bar_sample.aln does NOT match sample.aln", JSON.parse(readStr(outPtr, cdiffLen)).total, 0);

// In-hunk +++ line does NOT truncate hunk!
const inhunkSrc =
  "(def f ((x i64)) -> i64\n" +
  "  (let ((s \"+++ not a header\"))\n" +
  "    (fx+ x 1)))\n";
const inhunkDiff =
  "--- a/lib/hunk.aln\n" +
  "+++ b/lib/hunk.aln\n" +
  "@@ -1,3 +1,3 @@\n" +
  " (def f ((x i64)) -> i64\n" +
  "++++ not a header\n" +
  "+    (fx+ x 1)))\n";
const ihSrcLen = writeInto(inPtr, enc.encode(inhunkSrc));
const ihDiffLen = writeInto(diffPtr, enc.encode(inhunkDiff));
const ihSfxLen = writeInto(sfxPtr, enc.encode("hunk.aln"));
const ihLen = ex.pit_wasm_scan_diff_json(inPtr, ihSrcLen, diffPtr, ihDiffLen, sfxPtr, ihSfxLen, outPtr, OUT_CAP);
const ihScan = JSON.parse(readStr(outPtr, ihLen));
check("in-hunk +++ does not truncate line 3 mutant",
  ihScan.mutants.some((m) => m.line === 3 && m.orig === "fx+"));

// Inline ; pit:ignore and ; pit:ignore[boundary] + f64< -> <=/>=
const ignSrc =
  "(def g ((x i64) (y i64)) -> bool\n" +
  "  (and\n" +
  "    (fx< x y) ; pit:ignore\n" +
  "    (fx< x 10))) ; pit:ignore[boundary]\n";
const ignLen = writeInto(inPtr, enc.encode(ignSrc));
const ignOut = ex.pit_wasm_scan_json(inPtr, ignLen, outPtr, OUT_CAP);
const ignJson = JSON.parse(readStr(outPtr, ignOut));
check("pit:ignore suppresses line 3", !ignJson.mutants.some((m) => m.line === 3));
check("pit:ignore[boundary] suppresses boundary on line 4",
  !ignJson.mutants.some((m) => m.line === 4 && m.kind === "boundary"));
check("pit:ignore[boundary] keeps cond_neg on line 4",
  ignJson.mutants.some((m) => m.line === 4 && m.kind === "cond_neg"));

const f64Src = "(def flt ((a f64) (b f64)) -> bool (f64< a b))\n";
const f64Len = writeInto(inPtr, enc.encode(f64Src));
const f64Out = ex.pit_wasm_scan_json(inPtr, f64Len, outPtr, OUT_CAP);
const f64Str = readStr(outPtr, f64Out);
check("f64< emits <= and >=", f64Str.includes('"repl":"<="') && f64Str.includes('"repl":">="'));
check("f64< never emits f64<= or f64>=", !f64Str.includes("f64<=") && !f64Str.includes("f64>="));

// 1b. v1.1.0 new mutator families: eq_neg, const_num (with (at tup 0) guard), return_val (with !strbuf guard)
const eqSrc =
  "(def is-zero ((x i64)) -> bool\n" +
  "  (if (fx= x 0) t nil))\n" +
  "(def not-zero ((x i64)) -> bool\n" +
  "  (not (fx= x 0)))\n";
const eqLen = writeInto(inPtr, enc.encode(eqSrc));
const eqOut = ex.pit_wasm_scan_json(inPtr, eqLen, outPtr, OUT_CAP);
const eqJson = JSON.parse(readStr(outPtr, eqOut));
const eqNegSite = eqJson.mutants.find(
  (m) => m.kind === "eq_neg" && m.orig === "(fx= x 0)" && m.repl === "(not (fx= x 0))"
);
check("v1.1.0 eq_neg discovers (fx= x 0) -> (not (fx= x 0))", Boolean(eqNegSite));
check(
  "v1.1.0 eq_neg discovers (not (fx= x 0)) -> (fx= x 0)",
  eqJson.mutants.some(
    (m) => m.kind === "eq_neg" && m.orig === "(not (fx= x 0))" && m.repl === "(fx= x 0)"
  )
);
const eqPatchedLen = ex.pit_wasm_apply_mutant(inPtr, eqLen, eqNegSite.id, outPtr, OUT_CAP);
check(
  "v1.1.0 eq_neg mutant applies cleanly in WASM",
  eqPatchedLen > 0 && readStr(outPtr, eqPatchedLen).includes("(if (not (fx= x 0)) t nil)")
);

const cnumSrc =
  "(def pick ((tup (tuple i64 i64)) (x i64)) -> i64\n" +
  "  (let ((a (at tup 0))\n" +
  "        (b (fx+ x 0)))\n" +
  "    (fx+ a b)))\n";
const cnumLen = writeInto(inPtr, enc.encode(cnumSrc));
const cnumOut = ex.pit_wasm_scan_json(inPtr, cnumLen, outPtr, OUT_CAP);
const cnumJson = JSON.parse(readStr(outPtr, cnumOut));
check(
  "v1.1.0 const_num skips (at tup 0) fixed index on line 2",
  !cnumJson.mutants.some((m) => m.kind === "const_num" && m.line === 2)
);
check(
  "v1.1.0 const_num mutates 0 -> 1 on line 3",
  cnumJson.mutants.some(
    (m) => m.kind === "const_num" && m.line === 3 && m.orig === "0" && m.repl === "1"
  )
);

const rvSrc =
  "(def rv-i64 ((x i64)) -> i64 (fx+ x 2))\n" +
  '(def rv-str ((s str)) -> str (cat s "!"))\n' +
  "(def rv-bool ((x i64)) -> bool (fx> x 5))\n" +
  "(def rv-lin ((sb !strbuf)) -> str (strbuf-to-str sb))\n";
const rvLen = writeInto(inPtr, enc.encode(rvSrc));
const rvOut = ex.pit_wasm_scan_json(inPtr, rvLen, outPtr, OUT_CAP);
const rvJson = JSON.parse(readStr(outPtr, rvOut));
check(
  "v1.1.0 return_val mutates i64 body -> 0",
  rvJson.mutants.some(
    (m) => m.kind === "return_val" && m.fn === "rv-i64" && m.orig === "(fx+ x 2)" && m.repl === "0"
  )
);
check(
  'v1.1.0 return_val mutates str body -> ""',
  rvJson.mutants.some(
    (m) => m.kind === "return_val" && m.fn === "rv-str" && m.orig === '(cat s "!")' && m.repl === '""'
  )
);
check(
  "v1.1.0 return_val mutates bool body -> nil",
  rvJson.mutants.some(
    (m) => m.kind === "return_val" && m.fn === "rv-bool" && m.orig === "(fx> x 5)" && m.repl === "nil"
  )
);
check(
  "v1.1.0 return_val skips linear !strbuf param",
  !rvJson.mutants.some((m) => m.kind === "return_val" && m.fn === "rv-lin")
);

// 1c. v2.0.0: all 15 mutator families + block/file suppressions
const all15Src =
  "(def all15 ((x i64) (y i64) (f f64) (s str)) -> i64\n" +
  "  (let ((a (if (and (fx< x y) (fx= x 0)) (fx+ x 2) (fx- 0 y)))\n" +
  "        (b (fxand x 0))\n" +
  "        (c (cond ((fx> x 1) 1) ((fx< x 0) 2) (t 0)))\n" +
  "        (d (f64+ f 0.0))\n" +
  '        (e (if (equal s "hi") 1 0)))\n' +
  "    (if t (fx+ a (fx+ b (fx+ c (fx+ e (if (f64< d 1.0) 1 0))))) 0)))\n";
const all15Len = writeInto(inPtr, enc.encode(all15Src));
const all15Out = ex.pit_wasm_scan_json(inPtr, all15Len, outPtr, OUT_CAP);
const all15Json = JSON.parse(readStr(outPtr, all15Out));
const all15Kinds = new Set(all15Json.mutants.map((m) => m.kind));
const expected15 = [
  "boundary", "cond_neg", "arith", "bitwise", "bool_const",
  "branch", "eq_neg", "const_num", "return_val", "incr_decr",
  "negate_arith", "arg_swap", "str_const", "float_const", "cond_drop",
];
check(
  "v2.0.0 WASM scan_json emits all 15 mutator families",
  expected15.every((k) => all15Kinds.has(k))
);

const ignFileLen = writeInto(inPtr, enc.encode("; pit:ignore-file\n(def f ((x i64)) -> i64 (fx+ x 1))\n"));
checkEq("pit:ignore-file suppresses entire file", ex.pit_wasm_count_mutants(inPtr, ignFileLen), 0);

const ignBlkSrc =
  "(def f ((x i64)) -> i64\n" +
  "  ; pit:ignore-start\n" +
  "  (let ((a (fx+ x 1)))\n" +
  "  ; pit:ignore-end\n" +
  "    (fx+ a 2)))\n";
const ignBlkLen = writeInto(inPtr, enc.encode(ignBlkSrc));
const ignBlkJson = JSON.parse(readStr(outPtr, ex.pit_wasm_scan_json(inPtr, ignBlkLen, outPtr, OUT_CAP)));
check("pit:ignore-start/end suppresses line 3", !ignBlkJson.mutants.some((m) => m.line === 3));
check("pit:ignore-start/end keeps line 5", ignBlkJson.mutants.some((m) => m.line === 5));

const ignFnSrc =
  "; pit:ignore-fn skipped-fn\n" +
  "(def skipped-fn ((x i64)) -> i64 (fx+ x 1))\n" +
  "(def kept-fn ((x i64)) -> i64 (fx+ x 2))\n";
const ignFnLen = writeInto(inPtr, enc.encode(ignFnSrc));
const ignFnJson = JSON.parse(readStr(outPtr, ex.pit_wasm_scan_json(inPtr, ignFnLen, outPtr, OUT_CAP)));
check("pit:ignore-fn skips skipped-fn", !ignFnJson.mutants.some((m) => m.fn === "skipped-fn"));
check("pit:ignore-fn keeps kept-fn", ignFnJson.mutants.some((m) => m.fn === "kept-fn"));

// 1d. WASM v3 exports: count_equivalents, equivalents_json, instrument_cov, diff_reports_json, shard_count
const eqPosSrc = "(def eqp ((x i64)) -> i64\n  (fx+ (fx* (fxshl x 0) 1) 0))\n";
const eqPosLen = writeInto(inPtr, enc.encode(eqPosSrc));
const eqPosCnt = ex.pit_wasm_count_equivalents(inPtr, eqPosLen);
check("wasm count_equivalents positive >= 3", eqPosCnt >= 3);
const eqPosJlen = ex.pit_wasm_equivalents_json(inPtr, eqPosLen, outPtr, OUT_CAP);
check("wasm equivalents_json positive > 28", eqPosJlen > 28);
const eqPosParsed = JSON.parse(readStr(outPtr, eqPosJlen));
checkEq("wasm equivalents_json.total == count", eqPosParsed.total, eqPosCnt);
check(
  "wasm equivalents_json includes identity reasons",
  eqPosParsed.equivalents.some((e) => e.reason === "identity-add-sub-zero") &&
  eqPosParsed.equivalents.some((e) => e.reason === "identity-mul-div-one") &&
  eqPosParsed.equivalents.some((e) => e.reason === "noop-shift-zero")
);
checkEq("wasm equivalents_json exact_len fits", ex.pit_wasm_equivalents_json(inPtr, eqPosLen, outPtr, eqPosJlen), eqPosJlen);
checkEq("wasm equivalents_json exact_len-1 -> -3", ex.pit_wasm_equivalents_json(inPtr, eqPosLen, outPtr, eqPosJlen - 1), -3);

const eqNegLen = writeInto(inPtr, enc.encode("(def eqn ((x i64)) -> i64 (fx+ 0 x))\n"));
checkEq("wasm count_equivalents negative (fx+ 0 x) == 0", ex.pit_wasm_count_equivalents(inPtr, eqNegLen), 0);
const eqNegJlen = ex.pit_wasm_equivalents_json(inPtr, eqNegLen, outPtr, OUT_CAP);
checkEq("wasm equivalents_json negative (fx+ 0 x) == 28 B", eqNegJlen, 28);
checkEq("wasm equivalents_json negative payload", readStr(outPtr, eqNegJlen), '{"total":0,"equivalents":[]}');

const covSrc =
  "(def c1 ((x i64)) -> i64\n" +
  '  "doc"\n' +
  "  (fx+ x 1))\n" +
  "(def- c2 ((y i64)) -> i64\n" +
  "  (fx* y 2))\n";
const covSrcLen = writeInto(inPtr, enc.encode(covSrc));
const probeLen = writeInto(idPtr, enc.encode("cov-hit"));
const covOutLen = ex.pit_wasm_instrument_cov(inPtr, covSrcLen, idPtr, probeLen, outPtr, OUT_CAP);
check("wasm instrument_cov grows output", covOutLen > covSrcLen);
const covOutStr = readStr(outPtr, covOutLen);
checkEq(
  "wasm instrument_cov preserves line count",
  covOutStr.split("\n").length,
  covSrc.split("\n").length
);
check(
  "wasm instrument_cov inserts probe 0 & 1",
  covOutStr.includes("(let ((_pit_cov (cov-hit 0)))") &&
  covOutStr.includes("(let ((_pit_cov (cov-hit 1)))")
);
checkEq("wasm instrument_cov exact_len-1 -> -3", ex.pit_wasm_instrument_cov(inPtr, covSrcLen, idPtr, probeLen, outPtr, covOutLen - 1), -3);

const repGood =
  '{"score_bps":8000,"survived":1,"killed":4,"total":5,' +
  '"survived_mutants":[{"fn":"f","line":10,"kind":"boundary"}]}';
const repBad =
  '{"score_bps":6000,"survived":2,"killed":3,"total":5,' +
  '"survived_mutants":[{"fn":"f","line":10,"kind":"boundary"},' +
  '{"fn":"g","line":20,"kind":"arith"}]}';
const rgLen = writeInto(inPtr, enc.encode(repGood));
const rbLen = writeInto(diffPtr, enc.encode(repBad));
const drLen = ex.pit_wasm_diff_reports_json(inPtr, rgLen, diffPtr, rbLen, outPtr, OUT_CAP);
check("wasm diff_reports_json regression > 20", drLen > 20);
const drObj = JSON.parse(readStr(outPtr, drLen));
check(
  "wasm diff_reports_json regression fields",
  drObj.valid === true && drObj.regressed === true &&
  drObj.score_delta_bps === -2000 && drObj.survived_delta === 1 &&
  drObj.new_survivors_count === 1 && drObj.fixed_survivors_count === 0
);
checkEq("wasm diff_reports_json exact_len-1 -> -3", ex.pit_wasm_diff_reports_json(inPtr, rgLen, diffPtr, rbLen, outPtr, drLen - 1), -3);
const diLen = ex.pit_wasm_diff_reports_json(diffPtr, rbLen, inPtr, rgLen, outPtr, OUT_CAP);
const diObj = JSON.parse(readStr(outPtr, diLen));
check("wasm diff_reports_json improvement", diObj.valid === true && diObj.regressed === false && diObj.score_delta_bps === 2000 && diObj.fixed_survivors_count === 1);
const badRepLen = writeInto(inPtr, enc.encode("not-json"));
const dfLen = ex.pit_wasm_diff_reports_json(inPtr, badRepLen, diffPtr, rbLen, outPtr, OUT_CAP);
const dfObj = JSON.parse(readStr(outPtr, dfLen));
check("wasm diff_reports_json malformed fails closed", dfObj.valid === false && dfObj.regressed === true);

writeInto(inPtr, enc.encode(sample));
for (const total of [1, 3, 4, count + 2]) {
  let sum = 0;
  for (let idx = 0; idx < total; idx++) {
    const sc = ex.pit_wasm_shard_count(inPtr, sampleLen, idx, total);
    check(`wasm shard_count(${idx},${total}) >= 0`, sc >= 0);
    sum += sc;
  }
  checkEq(`wasm shard_count sum == total (${total})`, sum, count);
}

// 2. pit_wasm_score_bps parity with native pit_score_bps
checkEq("score_bps(2,1,1) == 7500", ex.pit_wasm_score_bps(2, 1, 1), 7500);
checkEq("score_bps(0,0,0) == 10000", ex.pit_wasm_score_bps(0, 0, 0), 10000);
checkEq("score_bps(INT32_MAX x3) == 6666", ex.pit_wasm_score_bps(2147483647, 2147483647, 2147483647), 6666);
checkEq("score_bps(-1,0,0) == -1", ex.pit_wasm_score_bps(-1, 0, 0), -1);
checkEq("score_bps(0,-1,0) == -1", ex.pit_wasm_score_bps(0, -1, 0), -1);
checkEq("score_bps(0,0,-1) == -1", ex.pit_wasm_score_bps(0, 0, -1), -1);
checkEq("score_bps(INT32_MIN,0,0) == -1", ex.pit_wasm_score_bps(-2147483648, 0, 0), -1);

// 3. Adversarial CRIT-3 & MED-12: negative lengths, OOB pointers, parity — ZERO traps!
writeInto(inPtr, enc.encode(sample));
const memLen = ex.memory.buffer.byteLength;
const INT32_MIN = -2147483648;
const INT32_MAX = 2147483647;

// C-ABI parity checks
checkEq("count(0,0) == -2", noTrap("count(0,0)", () => ex.pit_wasm_count_mutants(0, 0)), -2);
checkEq("count(0,-1) == -2", noTrap("count(0,-1)", () => ex.pit_wasm_count_mutants(0, -1)), -2);
checkEq("count(inPtr,0) == 0", noTrap("count(inPtr,0)", () => ex.pit_wasm_count_mutants(inPtr, 0)), 0);
checkEq("count(inPtr,-1) == -1", noTrap("count(inPtr,-1)", () => ex.pit_wasm_count_mutants(inPtr, -1)), -1);
checkEq("count(inPtr,INT32_MIN) == -1", noTrap("count(INT32_MIN)", () => ex.pit_wasm_count_mutants(inPtr, INT32_MIN)), -1);
checkEq("count(inPtr,INT32_MAX) == -1", noTrap("count(INT32_MAX)", () => ex.pit_wasm_count_mutants(inPtr, INT32_MAX)), -1);
checkEq("count(-1,10) == -2", noTrap("count(-1,10)", () => ex.pit_wasm_count_mutants(-1, 10)), -2);
checkEq("count(0x7fffffff,10) == -2", noTrap("count(0x7fffffff,10)", () => ex.pit_wasm_count_mutants(0x7fffffff, 10)), -2);
checkEq("count(memLen,10) == -2", noTrap("count(memLen,10)", () => ex.pit_wasm_count_mutants(memLen, 10)), -2);
checkEq("count(memLen,0) == -2", noTrap("count(memLen,0)", () => ex.pit_wasm_count_mutants(memLen, 0)), -2);
checkEq("count(memLen-4,10) == -2", noTrap("count(memLen-4,10)", () => ex.pit_wasm_count_mutants(memLen - 4, 10)), -2);

checkEq("scan(0,0,out,1024) == -2", noTrap("scan(0,0)", () => ex.pit_wasm_scan_json(0, 0, outPtr, 1024)), -2);
checkEq("scan(0,-1,out,1024) == -2", noTrap("scan(0,-1)", () => ex.pit_wasm_scan_json(0, -1, outPtr, 1024)), -2);
checkEq("scan(in,-1,out,1024) == -1", noTrap("scan(in,-1)", () => ex.pit_wasm_scan_json(inPtr, -1, outPtr, 1024)), -1);
checkEq("scan(in,INT32_MIN,out,1024) == -1", noTrap("scan(INT32_MIN)", () => ex.pit_wasm_scan_json(inPtr, INT32_MIN, outPtr, 1024)), -1);
checkEq("scan(in,len,out,-1) == -1", noTrap("scan(cap=-1)", () => ex.pit_wasm_scan_json(inPtr, sampleLen, outPtr, -1)), -1);
checkEq("scan(in,len,out,INT32_MIN) == -1", noTrap("scan(cap=INT32_MIN)", () => ex.pit_wasm_scan_json(inPtr, sampleLen, outPtr, INT32_MIN)), -1);
checkEq("scan(in,len,0,1024) == -2", noTrap("scan(out=0)", () => ex.pit_wasm_scan_json(inPtr, sampleLen, 0, 1024)), -2);
checkEq("scan(in,len,-1,1024) == -2", noTrap("scan(out=-1)", () => ex.pit_wasm_scan_json(inPtr, sampleLen, -1, 1024)), -2);
checkEq("scan(in,len,0x7fffffff,1024) == -2", noTrap("scan(out=0x7fffffff)", () => ex.pit_wasm_scan_json(inPtr, sampleLen, 0x7fffffff, 1024)), -2);
checkEq("scan(in,len,memLen,1024) == -2", noTrap("scan(out=memLen)", () => ex.pit_wasm_scan_json(inPtr, sampleLen, memLen, 1024)), -2);
checkEq("scan(in,0,out,1024) == 24", noTrap("scan(in,0)", () => ex.pit_wasm_scan_json(inPtr, 0, outPtr, 1024)), 24);

checkEq("apply(0x7fffffff,10,1,out,1024) == -2",
  noTrap("apply(0x7fffffff)", () => ex.pit_wasm_apply_mutant(0x7fffffff, 10, 1, outPtr, 1024)), -2);
checkEq("apply(in,-1,1,out,1024) == -1",
  noTrap("apply(len=-1)", () => ex.pit_wasm_apply_mutant(inPtr, -1, 1, outPtr, 1024)), -1);
checkEq("apply(in,len,1,out,-1) == -1",
  noTrap("apply(cap=-1)", () => ex.pit_wasm_apply_mutant(inPtr, sampleLen, 1, outPtr, -1)), -1);
checkEq("apply(in,len,0,out,cap) == -4",
  noTrap("apply(id=0)", () => ex.pit_wasm_apply_mutant(inPtr, sampleLen, 0, outPtr, OUT_CAP)), -4);
checkEq("apply(in,len,INT32_MIN,out,cap) == -4",
  noTrap("apply(id=INT32_MIN)", () => ex.pit_wasm_apply_mutant(inPtr, sampleLen, INT32_MIN, outPtr, OUT_CAP)), -4);
checkEq("apply(in,len,count+1,out,cap) == -4",
  noTrap("apply(id=cnt+1)", () => ex.pit_wasm_apply_mutant(inPtr, sampleLen, count + 1, outPtr, OUT_CAP)), -4);
checkEq("apply(in,0,1,out,cap) == -4",
  noTrap("apply(src_len=0)", () => ex.pit_wasm_apply_mutant(inPtr, 0, 1, outPtr, OUT_CAP)), -4);

checkEq("schemata(in,len,0x7fffffff,4,out,1024) == -2",
  noTrap("schemata(id=0x7fffffff)", () => ex.pit_wasm_emit_schemata(inPtr, sampleLen, 0x7fffffff, 4, outPtr, 1024)), -2);
checkEq("schemata(in,-1,id,idLen,out,1024) == -1",
  noTrap("schemata(len=-1)", () => ex.pit_wasm_emit_schemata(inPtr, -1, idPtr, idLen, outPtr, 1024)), -1);
checkEq("schemata(in,len,id,0,out,1024) == -1",
  noTrap("schemata(id_len=0)", () => ex.pit_wasm_emit_schemata(inPtr, sampleLen, idPtr, 0, outPtr, 1024)), -1);
checkEq("schemata(in,len,id,-1,out,1024) == -1",
  noTrap("schemata(id_len=-1)", () => ex.pit_wasm_emit_schemata(inPtr, sampleLen, idPtr, -1, outPtr, 1024)), -1);
checkEq("schemata(in,len,id,idLen,out,-1) == -1",
  noTrap("schemata(cap=-1)", () => ex.pit_wasm_emit_schemata(inPtr, sampleLen, idPtr, idLen, outPtr, -1)), -1);
checkEq("schemata(in,0,id,idLen,out,0) == 0",
  noTrap("schemata(empty)", () => ex.pit_wasm_emit_schemata(inPtr, 0, idPtr, idLen, outPtr, 0)), 0);

checkEq("diff(0,-1,0,-1,0,-1,out,1024) == -2",
  noTrap("diff(all neg)", () => ex.pit_wasm_scan_diff_json(0, -1, 0, -1, 0, -1, outPtr, 1024)), -2);
checkEq("diff(in,len,0,0,0,0,out,1024) == -2",
  noTrap("diff(diff=0,0)", () => ex.pit_wasm_scan_diff_json(inPtr, sampleLen, 0, 0, 0, 0, outPtr, 1024)), -2);
checkEq("diff(in,-1,diff,dlen,0,0,out,1024) == -1",
  noTrap("diff(src=-1)", () => ex.pit_wasm_scan_diff_json(inPtr, -1, diffPtr, udiffLen, 0, 0, outPtr, 1024)), -1);
checkEq("diff(in,len,diff,-1,0,0,out,1024) == -1",
  noTrap("diff(diff=-1)", () => ex.pit_wasm_scan_diff_json(inPtr, sampleLen, diffPtr, -1, 0, 0, outPtr, 1024)), -1);
checkEq("diff(in,len,diff,dlen,0,1,out,1024) == -2",
  noTrap("diff(sfx=0,1)", () => ex.pit_wasm_scan_diff_json(inPtr, sampleLen, diffPtr, udiffLen, 0, 1, outPtr, 1024)), -2);
checkEq("diff(in,len,diff,dlen,0,-1,out,1024) == -1",
  noTrap("diff(sfx=0,-1)", () => ex.pit_wasm_scan_diff_json(inPtr, sampleLen, diffPtr, udiffLen, 0, -1, outPtr, 1024)), -1);
checkEq("diff(in,len,diff,dlen,0x7fffffff,4,out,1024) == -2",
  noTrap("diff(sfx=0x7fffffff)", () => ex.pit_wasm_scan_diff_json(inPtr, sampleLen, diffPtr, udiffLen, 0x7fffffff, 4, outPtr, 1024)), -2);
checkEq("diff(in,len,diff,dlen,0,0,out,-1) == -1",
  noTrap("diff(cap=-1)", () => ex.pit_wasm_scan_diff_json(inPtr, sampleLen, diffPtr, udiffLen, 0, 0, outPtr, -1)), -1);

// Zero-trap fuzz on all 5 new v3 WASM exports
checkEq("equiv_cnt(0,0) == -2", noTrap("equiv_cnt(0,0)", () => ex.pit_wasm_count_equivalents(0, 0)), -2);
checkEq("equiv_cnt(-1,10) == -2", noTrap("equiv_cnt(-1,10)", () => ex.pit_wasm_count_equivalents(-1, 10)), -2);
checkEq("equiv_cnt(0x7fffffff,10) == -2", noTrap("equiv_cnt(0x7fffffff)", () => ex.pit_wasm_count_equivalents(0x7fffffff, 10)), -2);
checkEq("equiv_cnt(memLen,10) == -2", noTrap("equiv_cnt(memLen)", () => ex.pit_wasm_count_equivalents(memLen, 10)), -2);
checkEq("equiv_cnt(memLen-4,10) == -2", noTrap("equiv_cnt(memLen-4)", () => ex.pit_wasm_count_equivalents(memLen - 4, 10)), -2);
checkEq("equiv_cnt(in,-1) == -1", noTrap("equiv_cnt(len=-1)", () => ex.pit_wasm_count_equivalents(inPtr, -1)), -1);
checkEq("equiv_cnt(in,INT32_MIN) == -1", noTrap("equiv_cnt(INT32_MIN)", () => ex.pit_wasm_count_equivalents(inPtr, INT32_MIN)), -1);
checkEq("equiv_cnt(in,0x7fffffff) == -1", noTrap("equiv_cnt(INT32_MAX)", () => ex.pit_wasm_count_equivalents(inPtr, INT32_MAX)), -1);
checkEq("equiv_cnt(in,0) == 0", noTrap("equiv_cnt(0)", () => ex.pit_wasm_count_equivalents(inPtr, 0)), 0);

checkEq("equiv_json(0,0,out,1024) == -2", noTrap("equiv_json(0,0)", () => ex.pit_wasm_equivalents_json(0, 0, outPtr, 1024)), -2);
checkEq("equiv_json(in,-1,out,1024) == -1", noTrap("equiv_json(len=-1)", () => ex.pit_wasm_equivalents_json(inPtr, -1, outPtr, 1024)), -1);
checkEq("equiv_json(in,INT32_MIN,out,1024) == -1", noTrap("equiv_json(INT32_MIN)", () => ex.pit_wasm_equivalents_json(inPtr, INT32_MIN, outPtr, 1024)), -1);
checkEq("equiv_json(memLen,10,out,1024) == -2", noTrap("equiv_json(memLen)", () => ex.pit_wasm_equivalents_json(memLen, 10, outPtr, 1024)), -2);
checkEq("equiv_json(in,len,0x7fffffff,1024) == -2", noTrap("equiv_json(out=0x7fffffff)", () => ex.pit_wasm_equivalents_json(inPtr, sampleLen, 0x7fffffff, 1024)), -2);
checkEq("equiv_json(in,len,memLen,1024) == -2", noTrap("equiv_json(out=memLen)", () => ex.pit_wasm_equivalents_json(inPtr, sampleLen, memLen, 1024)), -2);
checkEq("equiv_json(in,len,out,-1) == -1", noTrap("equiv_json(cap=-1)", () => ex.pit_wasm_equivalents_json(inPtr, sampleLen, outPtr, -1)), -1);
checkEq("equiv_json(in,len,out,0) == -3", noTrap("equiv_json(cap=0)", () => ex.pit_wasm_equivalents_json(inPtr, sampleLen, outPtr, 0)), -3);
checkEq("equiv_json(in,0,out,1024) == 28", noTrap("equiv_json(empty)", () => ex.pit_wasm_equivalents_json(inPtr, 0, outPtr, 1024)), 28);

checkEq("cov(0,0,id,probeLen,out,1024) == -2", noTrap("cov(src=0)", () => ex.pit_wasm_instrument_cov(0, 0, idPtr, probeLen, outPtr, 1024)), -2);
checkEq("cov(in,len,0x7fffffff,4,out,1024) == -2", noTrap("cov(probe=0x7fffffff)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, 0x7fffffff, 4, outPtr, 1024)), -2);
checkEq("cov(in,len,memLen,4,out,1024) == -2", noTrap("cov(probe=memLen)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, memLen, 4, outPtr, 1024)), -2);
checkEq("cov(in,-1,id,probeLen,out,1024) == -1", noTrap("cov(src=-1)", () => ex.pit_wasm_instrument_cov(inPtr, -1, idPtr, probeLen, outPtr, 1024)), -1);
checkEq("cov(in,INT32_MIN,id,probeLen,out,1024) == -1", noTrap("cov(INT32_MIN)", () => ex.pit_wasm_instrument_cov(inPtr, INT32_MIN, idPtr, probeLen, outPtr, 1024)), -1);
checkEq("cov(in,len,id,0,out,1024) == -1", noTrap("cov(probe_len=0)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, idPtr, 0, outPtr, 1024)), -1);
checkEq("cov(in,len,id,-1,out,1024) == -1", noTrap("cov(probe_len=-1)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, idPtr, -1, outPtr, 1024)), -1);
checkEq("cov(in,len,id,257,out,1024) == -1", noTrap("cov(probe_len=257)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, idPtr, 257, outPtr, 1024)), -1);
checkEq("cov(in,len,id,probeLen,out,-1) == -1", noTrap("cov(cap=-1)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, idPtr, probeLen, outPtr, -1)), -1);
checkEq("cov(in,len,id,probeLen,out,0) == -3", noTrap("cov(cap=0)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, idPtr, probeLen, outPtr, 0)), -3);
checkEq("cov(in,0,id,probeLen,out,0) == 0", noTrap("cov(empty)", () => ex.pit_wasm_instrument_cov(inPtr, 0, idPtr, probeLen, outPtr, 0)), 0);

// Round 9 #3: invalid probe_fn rejected at WASM boundary with -1
const badInjLen = writeInto(idPtr, enc.encode('p 0))) (system "x")'));
checkEq("cov injection probe -> -1", noTrap("cov(inj)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, idPtr, badInjLen, outPtr, OUT_CAP)), -1);
checkEq("cov empty src + injection probe -> -1", noTrap("cov(empty+inj)", () => ex.pit_wasm_instrument_cov(inPtr, 0, idPtr, badInjLen, outPtr, 0)), -1);
const badWsLen = writeInto(idPtr, enc.encode("  "));
checkEq("cov whitespace probe -> -1", noTrap("cov(ws)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, idPtr, badWsLen, outPtr, OUT_CAP)), -1);
const bad65Len = writeInto(idPtr, enc.encode("a".repeat(65)));
checkEq("cov len=65 probe -> -1", noTrap("cov(len=65)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, idPtr, bad65Len, outPtr, OUT_CAP)), -1);
const ok64Len = writeInto(idPtr, enc.encode("a".repeat(64)));
const cov64Len = noTrap("cov(len=64)", () => ex.pit_wasm_instrument_cov(inPtr, sampleLen, idPtr, ok64Len, outPtr, OUT_CAP));
check("cov valid len=64 probe succeeds", cov64Len > sampleLen);

// Round 9 #9: self-probe skipped (incl. mod/ prefix) & _pit_cov param collision renamed
const r9CovSrc =
  "(def probe ((id i64)) -> i64\n" +
  "  (fx+ id 0))\n" +
  "(def shadow ((_pit_cov i64)) -> i64\n" +
  "  (fx+ _pit_cov 1000))\n";
const r9SrcLen = writeInto(inPtr, enc.encode(r9CovSrc));
const pNameLen = writeInto(idPtr, enc.encode("probe"));
const r9OutLen = noTrap("cov(r9 self)", () => ex.pit_wasm_instrument_cov(inPtr, r9SrcLen, idPtr, pNameLen, outPtr, OUT_CAP));
const r9OutStr = readStr(outPtr, r9OutLen);
check(
  "wasm instrument_cov skips self-probe and renames _pit_cov to __pit_cov_0",
  r9OutLen > r9SrcLen &&
    r9OutStr.includes("(def probe ((id i64)) -> i64\n  (fx+ id 0))") &&
    r9OutStr.includes("(let ((__pit_cov_0 (probe 0))) (fx+ _pit_cov 1000))") &&
    !r9OutStr.includes("(let ((_pit_cov ")
);
const pmNameLen = writeInto(idPtr, enc.encode("mod/probe"));
const r9mOutLen = noTrap("cov(r9 mod)", () => ex.pit_wasm_instrument_cov(inPtr, r9SrcLen, idPtr, pmNameLen, outPtr, OUT_CAP));
const r9mOutStr = readStr(outPtr, r9mOutLen);
check(
  "wasm instrument_cov mod/probe skips probe and uses __pit_cov_0",
  r9mOutLen > r9SrcLen &&
    r9mOutStr.includes("(def probe ((id i64)) -> i64\n  (fx+ id 0))") &&
    r9mOutStr.includes("(let ((__pit_cov_0 (mod/probe 0))) (fx+ _pit_cov 1000))")
);

// Round 9 #8: 61-bit (2^61+5000) and 64-bit (2^64+5000) uint overflow rejected in diff_reports_json
const ovf61Len = writeInto(inPtr, enc.encode('{"score_bps":2305843009213698952,"survived":0,"killed":1,"total":1}'));
const goodLen = writeInto(diffPtr, enc.encode(repGood));
const o61OutLen = noTrap("diffrep(2^61+5000)", () => ex.pit_wasm_diff_reports_json(inPtr, ovf61Len, diffPtr, goodLen, outPtr, OUT_CAP));
const o61Obj = JSON.parse(readStr(outPtr, o61OutLen));
check("wasm diff_reports_json 2^61+5000 prev overflow -> valid=false", o61Obj.valid === false && o61Obj.regressed === true);
const ovf64Len = writeInto(diffPtr, enc.encode('{"score_bps":18446744073709556616,"survived":0,"killed":1,"total":1}'));
const o64OutLen = noTrap("diffrep(2^64+5000)", () => ex.pit_wasm_diff_reports_json(inPtr, goodLen, diffPtr, ovf64Len, outPtr, OUT_CAP));
const o64Obj = JSON.parse(readStr(outPtr, o64OutLen));
check("wasm diff_reports_json 2^64+5000 curr overflow -> valid=false", o64Obj.valid === false && o64Obj.regressed === true);

checkEq("diffrep(0,0,diff,1,out,1024) == -2", noTrap("diffrep(prev=0)", () => ex.pit_wasm_diff_reports_json(0, 0, diffPtr, 1, outPtr, 1024)), -2);
checkEq("diffrep(in,1,0x7fffffff,1,out,1024) == -2", noTrap("diffrep(curr=0x7fffffff)", () => ex.pit_wasm_diff_reports_json(inPtr, 1, 0x7fffffff, 1, outPtr, 1024)), -2);
checkEq("diffrep(memLen,1,diff,1,out,1024) == -2", noTrap("diffrep(prev=memLen)", () => ex.pit_wasm_diff_reports_json(memLen, 1, diffPtr, 1, outPtr, 1024)), -2);
checkEq("diffrep(in,-1,diff,1,out,1024) == -1", noTrap("diffrep(prev=-1)", () => ex.pit_wasm_diff_reports_json(inPtr, -1, diffPtr, 1, outPtr, 1024)), -1);
checkEq("diffrep(in,1,diff,INT32_MIN,out,1024) == -1", noTrap("diffrep(curr=INT32_MIN)", () => ex.pit_wasm_diff_reports_json(inPtr, 1, diffPtr, INT32_MIN, outPtr, 1024)), -1);
checkEq("diffrep(in,1,diff,INT32_MAX,out,1024) == -1", noTrap("diffrep(curr=INT32_MAX)", () => ex.pit_wasm_diff_reports_json(inPtr, 1, diffPtr, INT32_MAX, outPtr, 1024)), -1);
checkEq("diffrep(in,1,diff,1,out,-1) == -1", noTrap("diffrep(cap=-1)", () => ex.pit_wasm_diff_reports_json(inPtr, 1, diffPtr, 1, outPtr, -1)), -1);
checkEq("diffrep(in,1,diff,1,out,0) == -3", noTrap("diffrep(cap=0)", () => ex.pit_wasm_diff_reports_json(inPtr, 1, diffPtr, 1, outPtr, 0)), -3);

checkEq("shard(0,0,0,1) == -2", noTrap("shard(src=0)", () => ex.pit_wasm_shard_count(0, 0, 0, 1)), -2);
checkEq("shard(0x7fffffff,10,0,1) == -2", noTrap("shard(0x7fffffff)", () => ex.pit_wasm_shard_count(0x7fffffff, 10, 0, 1)), -2);
checkEq("shard(memLen,10,0,1) == -2", noTrap("shard(memLen)", () => ex.pit_wasm_shard_count(memLen, 10, 0, 1)), -2);
checkEq("shard(in,-1,0,1) == -1", noTrap("shard(len=-1)", () => ex.pit_wasm_shard_count(inPtr, -1, 0, 1)), -1);
checkEq("shard(in,INT32_MIN,0,1) == -1", noTrap("shard(INT32_MIN)", () => ex.pit_wasm_shard_count(inPtr, INT32_MIN, 0, 1)), -1);
checkEq("shard(in,INT32_MAX,0,1) == -1", noTrap("shard(INT32_MAX)", () => ex.pit_wasm_shard_count(inPtr, INT32_MAX, 0, 1)), -1);
checkEq("shard(in,len,0,0) == -1", noTrap("shard(total=0)", () => ex.pit_wasm_shard_count(inPtr, sampleLen, 0, 0)), -1);
checkEq("shard(in,len,0,-1) == -1", noTrap("shard(total=-1)", () => ex.pit_wasm_shard_count(inPtr, sampleLen, 0, -1)), -1);
checkEq("shard(in,len,-1,3) == -1", noTrap("shard(idx=-1)", () => ex.pit_wasm_shard_count(inPtr, sampleLen, -1, 3)), -1);
checkEq("shard(in,len,3,3) == -1", noTrap("shard(idx=total)", () => ex.pit_wasm_shard_count(inPtr, sampleLen, 3, 3)), -1);
checkEq("shard(in,len,INT32_MIN,3) == -1", noTrap("shard(idx=INT32_MIN)", () => ex.pit_wasm_shard_count(inPtr, sampleLen, INT32_MIN, 3)), -1);
checkEq("shard(in,len,0,INT32_MIN) == -1", noTrap("shard(total=INT32_MIN)", () => ex.pit_wasm_shard_count(inPtr, sampleLen, 0, INT32_MIN)), -1);
checkEq("shard(in,0,0,4) == 0", noTrap("shard(empty valid)", () => ex.pit_wasm_shard_count(inPtr, 0, 0, 4)), 0);
checkEq("shard(in,0,0,0) == -1", noTrap("shard(empty invalid)", () => ex.pit_wasm_shard_count(inPtr, 0, 0, 0)), -1);

// 4. Deep nesting stress (D = 500, 2000, 10000, 50000 parens) — ZERO traps, fast!
for (const depth of [500, 2000, 10000, 50000]) {
  const nested = "(".repeat(depth) + "fx+ 1 2" + ")".repeat(depth);
  const nLen = writeInto(inPtr, enc.encode(nested));
  const t0 = performance.now();
  const c = noTrap(`deep count D=${depth}`, () => ex.pit_wasm_count_mutants(inPtr, nLen));
  const j = noTrap(`deep scan D=${depth}`, () => ex.pit_wasm_scan_json(inPtr, nLen, outPtr, OUT_CAP));
  const dt = performance.now() - t0;
  check(`deep D=${depth} succeeds fast (${dt.toFixed(1)}ms)`, c >= 0 && j >= 24 && dt < 2000);
}

// 5. Control bytes (0x00..0x1f) + invalid non-UTF-8 bytes (0x80..0xff) -> strict UTF-8 + JSON.parse PASS!
const prefix = enc.encode('(def bad ((x str)) -> i64\n  (if (equal x "');
const suffix = enc.encode('") 1 0))\n');
const badPayload = new Uint8Array([
  0x00, 0x01, 0x07, 0x08, 0x0c, 0x1b, 0x1f,
  0x80, 0x9f, 0xc0, 0xc1, 0xe0, 0xed, 0xfe, 0xff,
]);
const rawSrc = new Uint8Array(prefix.length + badPayload.length + suffix.length);
rawSrc.set(prefix, 0);
rawSrc.set(badPayload, prefix.length);
rawSrc.set(suffix, prefix.length + badPayload.length);
writeInto(inPtr, rawSrc);
const rawJlen = noTrap("non-utf8 scan_json", () => ex.pit_wasm_scan_json(inPtr, rawSrc.length, outPtr, OUT_CAP));
check("non-utf8 scan_json > 20", rawJlen > 20);
const rawOutBytes = new Uint8Array(ex.memory.buffer, outPtr, rawJlen);
check("non-utf8 JSON has zero raw ctrl/NUL bytes", rawOutBytes.every((b) => b >= 0x20));
const rawJsonStr = dec.decode(rawOutBytes); // TextDecoder('utf-8', {fatal: true})!
const rawParsed = JSON.parse(rawJsonStr);
check("non-utf8 JSON.parse succeeds with branch mutants", rawParsed.total >= 2);
check("non-utf8 JSON escapes \\u0000 and \\u00ff",
  rawJsonStr.includes("\\u0000") && rawJsonStr.includes("\\u0080") && rawJsonStr.includes("\\u00ff"));

// 6. Fixed-buffer reuse stress (500 iterations reusing inPtr + outPtr -> 0 KiB linear memory growth!)
writeInto(inPtr, enc.encode(sample));
// Warm up once before measuring steady-state linear memory growth
assert.ok(ex.pit_wasm_scan_json(inPtr, sampleLen, outPtr, OUT_CAP) === jlen);
const memBefore = ex.memory.buffer.byteLength;
for (let i = 0; i < 500; i++) {
  const n = ex.pit_wasm_scan_json(inPtr, sampleLen, outPtr, OUT_CAP);
  if (n !== jlen) {
    assert.fail(`reuse iter ${i}: expected ${jlen}, got ${n}`);
  }
}
const memAfter = ex.memory.buffer.byteLength;
checkEq("500x fixed-buffer reuse memory growth == 0 B", memAfter - memBefore, 0);

console.log(
  `ALIEN_PIT_WASM PASS: ${checks} checks, ${bytes.byteLength} B, 0 imports, 0 traps, 0 KiB reuse delta`
);
