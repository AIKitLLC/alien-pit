/* examples/c/basic_scan.c -- Minimal C99 embedder example for libpit.a.
 * Build from repo root:
 *   cc -std=c99 -Wall -Wextra -Werror -pedantic -Iinclude \
 *      examples/c/basic_scan.c build/libpit.a -lm -o /tmp/basic_scan
 */
#include "alien_pit.h"

#include <stdint.h>
#include <stdio.h>
#include <string.h>

int main(void) {
  const char *src =
      ";; comment (fx+ 1 2)\n"
      "(module sample\n"
      "  (export bounded)\n"
      "  (def bounded ((x i64) (n i64)) -> bool\n"
      "    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
  const char *diff_ok =
      "--- a/lib/sample.aln\n"
      "+++ b/lib/sample.aln\n"
      "@@ -5 +5 @@\n"
      "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
  const char *diff_other =
      "--- a/lib/bar_sample.aln\n"
      "+++ b/lib/bar_sample.aln\n"
      "@@ -5 +5 @@\n"
      "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
  const char *id_expr = "(pit-active-id)";
  const char *sfx = "sample.aln";

  const char *eq_src = "(def eqp ((x i64)) -> i64 (fx+ x 0))\n";
  const char *probe = "cov-hit";
  const char *rep_prev = "{\"score_bps\":8000,\"survived\":1,\"killed\":4,\"total\":5,"
                         "\"survived_mutants\":[{\"fn\":\"f\",\"line\":10,\"kind\":\"boundary\"}]}";
  const char *rep_curr = "{\"score_bps\":6000,\"survived\":2,\"killed\":3,\"total\":5,"
                         "\"survived_mutants\":[{\"fn\":\"f\",\"line\":10,\"kind\":\"boundary\"},"
                         "{\"fn\":\"g\",\"line\":20,\"kind\":\"arith\"}]}";
  char ver[16];
  char out[32768];
  int32_t abi = pit_abi_version();
  int32_t src_len = (int32_t)strlen(src);
  int32_t cnt;
  int32_t eq_cnt;
  int32_t s0, s1;
  int32_t n;
  int32_t emitted = 0;
  int32_t bps;

  if (abi != ALIEN_PIT_ABI_VERSION) {
    fprintf(stderr, "ABI mismatch: got %d, expected %d\n", abi, ALIEN_PIT_ABI_VERSION);
    return 1;
  }

  n = pit_version_str(ver, (int32_t)sizeof(ver) - 1);
  if (n <= 0) {
    fprintf(stderr, "pit_version_str failed: %d\n", n);
    return 1;
  }
  ver[n] = '\0';
  printf("version=%s\n", ver);

  cnt = pit_count_mutants(src, src_len);
  if (cnt <= 0) {
    fprintf(stderr, "pit_count_mutants failed: %d\n", cnt);
    return 1;
  }

  n = pit_scan_json(src, src_len, out, (int32_t)sizeof(out) - 1);
  if (n <= 0) {
    fprintf(stderr, "pit_scan_json failed: %d\n", n);
    return 1;
  }
  out[n] = '\0';
  printf("abi=%d count=%d scan_json_bytes=%d\n", abi, cnt, n);

  n = pit_apply_mutant_at(src, src_len, 1, out, (int32_t)sizeof(out) - 1);
  if (n <= 0) {
    fprintf(stderr, "pit_apply_mutant_at failed: %d\n", n);
    return 1;
  }
  out[n] = '\0';
  printf("applied_mutant_1_bytes=%d differs=%s\n", n, strcmp(out, src) != 0 ? "true" : "false");

  n = pit_emit_schemata_src(src, src_len, id_expr, (int32_t)strlen(id_expr),
                            out, (int32_t)sizeof(out) - 1, &emitted);
  if (n <= 0) {
    fprintf(stderr, "pit_emit_schemata_src failed: %d\n", n);
    return 1;
  }
  out[n] = '\0';
  printf("schemata_bytes=%d emitted=%d\n", n, emitted);

  n = pit_scan_diff_json(src, src_len, diff_ok, (int32_t)strlen(diff_ok),
                         sfx, (int32_t)strlen(sfx), out, (int32_t)sizeof(out) - 1);
  if (n <= 0) {
    fprintf(stderr, "pit_scan_diff_json(match) failed: %d\n", n);
    return 1;
  }
  out[n] = '\0';
  printf("diff_match_bytes=%d\n", n);

  n = pit_scan_diff_json(src, src_len, diff_other, (int32_t)strlen(diff_other),
                         sfx, (int32_t)strlen(sfx), out, (int32_t)sizeof(out) - 1);
  if (n <= 0) {
    fprintf(stderr, "pit_scan_diff_json(collision) failed: %d\n", n);
    return 1;
  }
  out[n] = '\0';
  printf("diff_collision_json=%s\n", out);

  bps = pit_score_bps(7, 1, 2);
  if (bps != 8000) {
    fprintf(stderr, "pit_score_bps unexpected: %d\n", bps);
    return 1;
  }
  printf("score_bps(7,1,2)=%d\n", bps);

  eq_cnt = pit_count_equivalents(eq_src, (int32_t)strlen(eq_src));
  n = pit_equivalents_json(eq_src, (int32_t)strlen(eq_src), out, (int32_t)sizeof(out) - 1);
  if (eq_cnt <= 0 || n <= 0) {
    fprintf(stderr, "equivalents failed: cnt=%d n=%d\n", eq_cnt, n);
    return 1;
  }
  out[n] = '\0';
  printf("equiv_count=%d equiv_json=%s\n", eq_cnt, out);

  n = pit_instrument_cov(src, src_len, probe, (int32_t)strlen(probe), out, (int32_t)sizeof(out) - 1);
  if (n <= src_len) {
    fprintf(stderr, "pit_instrument_cov failed: %d\n", n);
    return 1;
  }
  printf("instrumented_cov_bytes=%d\n", n);

  n = pit_diff_reports_json(rep_prev, (int32_t)strlen(rep_prev),
                            rep_curr, (int32_t)strlen(rep_curr),
                            out, (int32_t)sizeof(out) - 1);
  if (n <= 0) {
    fprintf(stderr, "pit_diff_reports_json failed: %d\n", n);
    return 1;
  }
  out[n] = '\0';
  printf("diff_reports_json=%s\n", out);

  s0 = pit_shard_count(src, src_len, 0, 2);
  s1 = pit_shard_count(src, src_len, 1, 2);
  if (s0 < 0 || s1 < 0 || s0 + s1 != cnt) {
    fprintf(stderr, "pit_shard_count mismatch: %d + %d != %d\n", s0, s1, cnt);
    return 1;
  }
  printf("shards_2=%d+%d=%d\n", s0, s1, s0 + s1);
  return 0;
}
