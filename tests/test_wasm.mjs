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
assert.equal(ex.pit_wasm_abi_version(), 2);

const enc = new TextEncoder();
const dec = new TextDecoder();

function withStr(s, fn) {
  const raw = enc.encode(s);
  const ptr = ex.alien_wasm_alloc(Math.max(1, raw.length));
  new Uint8Array(ex.memory.buffer, ptr, raw.length).set(raw);
  try {
    return fn(ptr, raw.length);
  } finally {
    ex.alien_wasm_free(ptr);
  }
}

const sample = `;; comment (fx+ 1 2)
(module demo
  (def ok ((x i64) (hi i64)) -> bool
    (if (and (fx>= x 0) (fx< x hi)) t nil)))
`;

const count = withStr(sample, (p, n) => ex.pit_wasm_count_mutants(p, n));
assert.ok(count >= 7, `expected >= 7 mutants, got ${count}`);

const outCap = 32768;
const outPtr = ex.alien_wasm_alloc(outCap);
try {
  const jlen = withStr(sample, (p, n) => ex.pit_wasm_scan_json(p, n, outPtr, outCap));
  assert.ok(jlen > 20);
  const scan = JSON.parse(dec.decode(new Uint8Array(ex.memory.buffer, outPtr, jlen)));
  assert.equal(scan.total, count);
  assert.equal(scan.mutants.length, count);

  const plen = withStr(sample, (p, n) => ex.pit_wasm_apply_mutant(p, n, 1, outPtr, outCap));
  assert.ok(plen > 0);
  const patched = dec.decode(new Uint8Array(ex.memory.buffer, outPtr, plen));
  assert.notEqual(patched, sample);

  const idExpr = "(pit-id)";
  const sclen = withStr(sample, (sp, sn) =>
    withStr(idExpr, (ip, inLen) => ex.pit_wasm_emit_schemata(sp, sn, ip, inLen, outPtr, outCap))
  );
  assert.ok(sclen > sample.length);
  const schemata = dec.decode(new Uint8Array(ex.memory.buffer, outPtr, sclen));
  assert.ok(schemata.includes("(fx= (pit-id)"));
  assert.ok(schemata.includes("(or (fx>= x 0)"));

  // Unified-diff incremental scan in zero-import WASM!
  const udiff = `--- a/lib/demo.aln\n+++ b/lib/demo.aln\n@@ -4 +4 @@\n+    (if (and (fx>= x 0) (fx< x hi)) t nil)))\n`;
  const dlen = withStr(sample, (sp, sn) =>
    withStr(udiff, (dp, dn) =>
      withStr("demo.aln", (xp, xn) =>
        ex.pit_wasm_scan_diff_json(sp, sn, dp, dn, xp, xn, outPtr, outCap)
      )
    )
  );
  assert.ok(dlen > 20);
  const diffScan = JSON.parse(dec.decode(new Uint8Array(ex.memory.buffer, outPtr, dlen)));
  assert.equal(diffScan.total, count);

  const dlen0 = withStr(sample, (sp, sn) =>
    withStr(udiff, (dp, dn) =>
      withStr("untouched.aln", (xp, xn) =>
        ex.pit_wasm_scan_diff_json(sp, sn, dp, dn, xp, xn, outPtr, outCap)
      )
    )
  );
  assert.ok(dlen0 > 0);
  const diffScan0 = JSON.parse(dec.decode(new Uint8Array(ex.memory.buffer, outPtr, dlen0)));
  assert.equal(diffScan0.total, 0);

  // Adversarial bounds
  assert.equal(withStr(sample, (p, n) => ex.pit_wasm_apply_mutant(p, n, 0, outPtr, outCap)), -4);
  assert.equal(withStr(sample, (p, n) => ex.pit_wasm_apply_mutant(p, n, count + 1, outPtr, outCap)), -4);
} finally {
  ex.alien_wasm_free(outPtr);
}

console.log(
  `ALIEN_PIT_WASM PASS: ${bytes.byteLength} B, 0 imports, ${count} mutants scanned/patched/schemata OK`
);
