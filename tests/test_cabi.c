#include "../include/alien_pit.h"

#include <assert.h>
#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int g_pass = 0;
static int g_fail = 0;

static void chk(const char *label, int cond) {
  if (cond) {
    g_pass++;
  } else {
    g_fail++;
    fprintf(stderr, "FAIL: %s\n", label);
  }
}

/* Strict RFC 3629 UTF-8 validator (rejects overlongs, surrogates, >U+10FFFF, truncated). */
static int is_valid_utf8(const unsigned char *s, size_t n) {
  size_t i = 0;
  while (i < n) {
    unsigned char c = s[i];
    if (c <= 0x7Fu) {
      i += 1;
    } else if (c >= 0xC2u && c <= 0xDFu) {
      if (i + 1 >= n) return 0;
      if ((s[i + 1] & 0xC0u) != 0x80u) return 0;
      i += 2;
    } else if (c == 0xE0u) {
      if (i + 2 >= n) return 0;
      if (s[i + 1] < 0xA0u || s[i + 1] > 0xBFu) return 0;
      if ((s[i + 2] & 0xC0u) != 0x80u) return 0;
      i += 3;
    } else if ((c >= 0xE1u && c <= 0xECu) || (c >= 0xEEu && c <= 0xEFu)) {
      if (i + 2 >= n) return 0;
      if ((s[i + 1] & 0xC0u) != 0x80u || (s[i + 2] & 0xC0u) != 0x80u) return 0;
      i += 3;
    } else if (c == 0xEDu) {
      if (i + 2 >= n) return 0;
      if (s[i + 1] < 0x80u || s[i + 1] > 0x9Fu) return 0;
      if ((s[i + 2] & 0xC0u) != 0x80u) return 0;
      i += 3;
    } else if (c == 0xF0u) {
      if (i + 3 >= n) return 0;
      if (s[i + 1] < 0x90u || s[i + 1] > 0xBFu) return 0;
      if ((s[i + 2] & 0xC0u) != 0x80u || (s[i + 3] & 0xC0u) != 0x80u) return 0;
      i += 4;
    } else if (c >= 0xF1u && c <= 0xF3u) {
      if (i + 3 >= n) return 0;
      if ((s[i + 1] & 0xC0u) != 0x80u || (s[i + 2] & 0xC0u) != 0x80u ||
          (s[i + 3] & 0xC0u) != 0x80u) return 0;
      i += 4;
    } else if (c == 0xF4u) {
      if (i + 3 >= n) return 0;
      if (s[i + 1] < 0x80u || s[i + 1] > 0x8Fu) return 0;
      if ((s[i + 2] & 0xC0u) != 0x80u || (s[i + 3] & 0xC0u) != 0x80u) return 0;
      i += 4;
    } else {
      return 0;
    }
  }
  return 1;
}

static int has_no_raw_ctrl(const unsigned char *s, size_t n) {
  size_t i;
  for (i = 0; i < n; i++) {
    if (s[i] < 0x20u) return 0;
  }
  return 1;
}

static void test_deep_nesting(int depth, const char *label) {
  const char *mid = "fx+ 1 2";
  size_t mid_len = strlen(mid);
  size_t total = (size_t)depth * 2u + mid_len;
  char *src = (char *)malloc(total + 1u);
  assert(src != NULL);
  memset(src, '(', (size_t)depth);
  memcpy(src + depth, mid, mid_len);
  memset(src + depth + mid_len, ')', (size_t)depth);
  src[total] = '\0';

  int32_t cnt = pit_count_mutants(src, (int32_t)total);
  char out[4096];
  int32_t jlen = pit_scan_json(src, (int32_t)total, out, (int32_t)sizeof(out) - 1);
  chk(label, cnt >= 0 && jlen > 20 && jlen < (int32_t)sizeof(out));
  free(src);
}

int main(void) {
  const char *src =
      ";; comment (fx+ 1 2)\n"
      "(module sample\n"
      "  (export bounded)\n"
      "  (def bounded ((x i64) (n i64)) -> bool\n"
      "    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
  int32_t slen = (int32_t)strlen(src);
  char buf[32768];

  chk("abi_version == 2", pit_abi_version() == 2);

  int32_t cnt = pit_count_mutants(src, slen);
  chk("count_mutants >= 7", cnt >= 7);

  int32_t jlen = pit_scan_json(src, slen, buf, (int32_t)sizeof(buf) - 1);
  chk("scan_json succeeds", jlen > 20 && jlen < (int32_t)sizeof(buf));
  if (jlen > 0) {
    buf[jlen] = '\0';
    chk("scan_json has total & mutants",
        strstr(buf, "\"total\":") != NULL && strstr(buf, "\"mutants\":[") != NULL);
    chk("scan_json is valid UTF-8 with no raw ctrl",
        is_valid_utf8((const unsigned char *)buf, (size_t)jlen) &&
        has_no_raw_ctrl((const unsigned char *)buf, (size_t)jlen));
  }

  /* Exact-length and exact-length-1 ASan heap boundary tests */
  if (jlen > 1) {
    char *exact_buf = (char *)malloc((size_t)jlen);
    char *short_buf = (char *)malloc((size_t)(jlen - 1));
    assert(exact_buf != NULL && short_buf != NULL);
    chk("scan_json exact_len heap fit", pit_scan_json(src, slen, exact_buf, jlen) == jlen);
    chk("scan_json exact_len-1 -> ERR_BUF_TOO_SMALL",
        pit_scan_json(src, slen, short_buf, jlen - 1) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
    free(exact_buf);
    free(short_buf);
  }
  chk("scan_json out_cap=0 -> ERR_BUF_TOO_SMALL",
      pit_scan_json(src, slen, buf, 0) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
  chk("scan_json empty src -> 24B JSON",
      pit_scan_json(src, 0, buf, (int32_t)sizeof(buf)) == 24);

  /* Apply every discovered mutant and confirm clean patch + exact boundary */
  int applied_ok = 1;
  int32_t first_plen = 0;
  for (int32_t id = 1; id <= cnt; id++) {
    int32_t plen = pit_apply_mutant_at(src, slen, id, buf, (int32_t)sizeof(buf) - 1);
    if (plen <= 0) {
      applied_ok = 0;
      break;
    }
    if (id == 1) first_plen = plen;
    buf[plen] = '\0';
    if (strcmp(buf, src) == 0) {
      applied_ok = 0;
      break;
    }
  }
  chk("all discovered mutants apply cleanly and differ from original", applied_ok);
  if (first_plen > 1) {
    char *eb = (char *)malloc((size_t)first_plen);
    char *sb = (char *)malloc((size_t)(first_plen - 1));
    assert(eb != NULL && sb != NULL);
    chk("apply_mutant exact_len heap fit",
        pit_apply_mutant_at(src, slen, 1, eb, first_plen) == first_plen);
    chk("apply_mutant exact_len-1 -> ERR_BUF_TOO_SMALL",
        pit_apply_mutant_at(src, slen, 1, sb, first_plen - 1) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
    free(eb);
    free(sb);
  }

  /* Full-Call Schemata emission (wraps all 6 families!) */
  const char *id_expr = "(pit-active-id)";
  int32_t id_len = (int32_t)strlen(id_expr);
  int32_t emitted = -1;
  int32_t sclen = pit_emit_schemata_src(src, slen, id_expr, id_len,
                                        buf, (int32_t)sizeof(buf) - 1, &emitted);
  chk("schemata succeeds with >= 4 wrapped sites", sclen > slen && emitted >= 4);
  if (sclen > 0) {
    buf[sclen] = '\0';
    chk("schemata contains (fx= (pit-active-id) and full-call mutation",
        strstr(buf, "(fx= (pit-active-id)") != NULL && strstr(buf, "(or (fx>= x 0)") != NULL);
  }
  chk("schemata with NULL out_emitted_ptr succeeds",
      pit_emit_schemata_src(src, slen, id_expr, id_len, buf, (int32_t)sizeof(buf) - 1, NULL) == sclen);
  chk("schemata empty src + cap=0 -> 0",
      pit_emit_schemata_src(src, 0, id_expr, id_len, buf, 0, NULL) == 0);
  chk("schemata id_len=0 -> ERR_INVALID_ARG",
      pit_emit_schemata_src(src, slen, id_expr, 0, buf, 1024, NULL) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("schemata id_len=-1 -> ERR_INVALID_ARG",
      pit_emit_schemata_src(src, slen, id_expr, -1, buf, 1024, NULL) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("schemata id_len=257 -> ERR_INVALID_ARG",
      pit_emit_schemata_src(src, slen, id_expr, 257, buf, 1024, NULL) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("schemata out_cap=-1 -> ERR_INVALID_ARG",
      pit_emit_schemata_src(src, slen, id_expr, id_len, buf, -1, NULL) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("schemata out_cap=0 -> ERR_BUF_TOO_SMALL",
      pit_emit_schemata_src(src, slen, id_expr, id_len, buf, 0, NULL) == ALIEN_PIT_ERR_BUF_TOO_SMALL);

  /* Unified-diff incremental filtering via C-ABI */
  const char *udiff =
      "--- a/lib/sample.aln\n"
      "+++ b/lib/sample.aln\n"
      "@@ -5 +5 @@\n"
      "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
  int32_t udiff_len = (int32_t)strlen(udiff);
  const char *sfx = "sample.aln";
  int32_t sfx_len = (int32_t)strlen(sfx);
  int32_t dlen = pit_scan_diff_json(src, slen, udiff, udiff_len,
                                    sfx, sfx_len,
                                    buf, (int32_t)sizeof(buf) - 1);
  chk("scan_diff_json succeeds on matching line 5", dlen > 20);
  if (dlen > 0) {
    buf[dlen] = '\0';
    chk("scan_diff_json finds line 5 mutants", strstr(buf, "\"line\":5") != NULL);
  }
  const char *other_sfx = "other.aln";
  int32_t dlen0 = pit_scan_diff_json(src, slen, udiff, udiff_len,
                                     other_sfx, (int32_t)strlen(other_sfx),
                                     buf, (int32_t)sizeof(buf) - 1);
  chk("scan_diff_json returns 0 mutants for untouched file",
      dlen0 > 0 && (buf[dlen0] = '\0', strstr(buf, "\"total\":0") != NULL));

  /* sfx_ptr=NULL with sfx_len=0 (match all files) vs sfx_len=1 (-2) vs sfx_len=-1 (-1) */
  int32_t dlen_all = pit_scan_diff_json(src, slen, udiff, udiff_len,
                                        NULL, 0, buf, (int32_t)sizeof(buf) - 1);
  chk("scan_diff_json allows NULL sfx_ptr with sfx_len=0 (match all)",
      dlen_all == dlen && dlen_all > 20);
  chk("scan_diff_json rejects NULL sfx_ptr with sfx_len=1 -> ERR_NULL_PTR",
      pit_scan_diff_json(src, slen, udiff, udiff_len, NULL, 1, buf, 1024) == ALIEN_PIT_ERR_NULL_PTR);
  chk("scan_diff_json rejects NULL sfx_ptr with sfx_len=-1 -> ERR_INVALID_ARG",
      pit_scan_diff_json(src, slen, udiff, udiff_len, NULL, -1, buf, 1024) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("scan_diff_json rejects NULL diff_ptr",
      pit_scan_diff_json(src, slen, NULL, 10, sfx, sfx_len, buf, 100) == ALIEN_PIT_ERR_NULL_PTR);
  chk("scan_diff_json rejects NULL diff_ptr even with diff_len=0",
      pit_scan_diff_json(src, slen, NULL, 0, NULL, 0, buf, 100) == ALIEN_PIT_ERR_NULL_PTR);

  /* Suffix boundary collision: bar_sample.aln MUST NOT match sample.aln! */
  const char *coll_diff =
      "--- a/lib/bar_sample.aln\n"
      "+++ b/lib/bar_sample.aln\n"
      "@@ -5 +5 @@\n"
      "+    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
  int32_t cdiff_len = pit_scan_diff_json(src, slen, coll_diff, (int32_t)strlen(coll_diff),
                                         sfx, sfx_len, buf, (int32_t)sizeof(buf) - 1);
  chk("scan_diff_json bar_sample.aln does NOT match sample.aln",
      cdiff_len > 0 && (buf[cdiff_len] = '\0', strstr(buf, "\"total\":0") != NULL));

  /* In-hunk '+++ ' line MUST NOT truncate the hunk! */
  const char *inhunk_src =
      "(def f ((x i64)) -> i64\n"
      "  (let ((s \"+++ not a header\"))\n"
      "    (fx+ x 1)))\n";
  const char *inhunk_diff =
      "--- a/lib/hunk.aln\n"
      "+++ b/lib/hunk.aln\n"
      "@@ -1,3 +1,3 @@\n"
      " (def f ((x i64)) -> i64\n"
      "++++ not a header\n"
      "+    (fx+ x 1)))\n";
  int32_t hlen = pit_scan_diff_json(inhunk_src, (int32_t)strlen(inhunk_src),
                                    inhunk_diff, (int32_t)strlen(inhunk_diff),
                                    "hunk.aln", 8, buf, (int32_t)sizeof(buf) - 1);
  chk("scan_diff_json in-hunk +++ does not truncate line 3 mutant",
      hlen > 20 && (buf[hlen] = '\0', strstr(buf, "\"line\":3") != NULL &&
                    strstr(buf, "\"orig\":\"fx+\"") != NULL));

  /* Inline ; pit:ignore and ; pit:ignore[boundary] */
  const char *ign_src =
      "(def g ((x i64) (y i64)) -> bool\n"
      "  (and\n"
      "    (fx< x y) ; pit:ignore\n"
      "    (fx< x 10))) ; pit:ignore[boundary]\n";
  int32_t ign_jlen = pit_scan_json(ign_src, (int32_t)strlen(ign_src), buf, (int32_t)sizeof(buf) - 1);
  chk("pit:ignore and pit:ignore[boundary] filtering", ign_jlen > 20);
  if (ign_jlen > 0) {
    buf[ign_jlen] = '\0';
    chk("pit:ignore suppresses all mutants on line 3", strstr(buf, "\"line\":3") == NULL);
    chk("pit:ignore[boundary] suppresses boundary on line 4",
        strstr(buf, "\"kind\":\"boundary\",\"line\":4") == NULL);
    chk("pit:ignore[boundary] keeps cond_neg on line 4",
        strstr(buf, "\"kind\":\"cond_neg\",\"line\":4") != NULL);
  }

  /* f64< -> <= / >= (never invalid f64<= or f64>=!) */
  const char *f64_src =
      "(def flt ((a f64) (b f64)) -> bool\n"
      "  (f64< a b))\n";
  int32_t f64_jlen = pit_scan_json(f64_src, (int32_t)strlen(f64_src), buf, (int32_t)sizeof(buf) - 1);
  chk("f64< scan succeeds", f64_jlen > 20);
  if (f64_jlen > 0) {
    buf[f64_jlen] = '\0';
    chk("f64< emits <= and >= replacements",
        strstr(buf, "\"repl\":\"<=\"") != NULL && strstr(buf, "\"repl\":\">=\"") != NULL);
    chk("f64< NEVER emits invalid f64<= or f64>=",
        strstr(buf, "f64<=") == NULL && strstr(buf, "f64>=") == NULL);
  }

  /* v1.1.0 new mutator family #7: eq_neg ((fx= x 0) -> (not (fx= x 0)), (not (fx= x 0)) -> (fx= x 0)) */
  const char *eq_src =
      "(def is-zero ((x i64)) -> bool\n"
      "  (if (fx= x 0) t nil))\n"
      "(def not-zero ((x i64)) -> bool\n"
      "  (not (fx= x 0)))\n";
  int32_t eq_slen = (int32_t)strlen(eq_src);
  int32_t eq_jlen = pit_scan_json(eq_src, eq_slen, buf, (int32_t)sizeof(buf) - 1);
  chk("v1.1.0 eq_neg scan succeeds", eq_jlen > 20);
  if (eq_jlen > 0) {
    buf[eq_jlen] = '\0';
    chk("v1.1.0 eq_neg emits (fx= x 0) -> (not (fx= x 0))",
        strstr(buf, "\"kind\":\"eq_neg\"") != NULL &&
        strstr(buf, "\"orig\":\"(fx= x 0)\",\"repl\":\"(not (fx= x 0))\"") != NULL);
    chk("v1.1.0 eq_neg emits (not (fx= x 0)) -> (fx= x 0)",
        strstr(buf, "\"orig\":\"(not (fx= x 0))\",\"repl\":\"(fx= x 0)\"") != NULL);
  }
  int32_t eq_cnt = pit_count_mutants(eq_src, eq_slen);
  int eq_applied_neg = 0;
  for (int32_t id = 1; id <= eq_cnt; id++) {
    int32_t plen = pit_apply_mutant_at(eq_src, eq_slen, id, buf, (int32_t)sizeof(buf) - 1);
    if (plen > 0) {
      buf[plen] = '\0';
      if (strstr(buf, "(if (not (fx= x 0)) t nil)") != NULL) {
        eq_applied_neg = 1;
        break;
      }
    }
  }
  chk("v1.1.0 eq_neg mutant applies cleanly to (if (not (fx= x 0)) t nil)", eq_applied_neg);

  /* v1.1.0 new mutator family #8: const_num (0 -> 1 while skipping (at tup 0)) */
  const char *cnum_src =
      "(def pick ((tup (tuple i64 i64)) (x i64)) -> i64\n"
      "  (let ((a (at tup 0))\n"
      "        (b (fx+ x 0)))\n"
      "    (fx+ a b)))\n";
  int32_t cnum_jlen = pit_scan_json(cnum_src, (int32_t)strlen(cnum_src), buf, (int32_t)sizeof(buf) - 1);
  chk("v1.1.0 const_num scan succeeds", cnum_jlen > 20);
  if (cnum_jlen > 0) {
    buf[cnum_jlen] = '\0';
    chk("v1.1.0 const_num skips fixed tuple index (at tup 0) on line 2",
        strstr(buf, "\"kind\":\"const_num\",\"line\":2") == NULL);
    chk("v1.1.0 const_num mutates 0 -> 1 on line 3",
        strstr(buf, "\"kind\":\"const_num\",\"line\":3") != NULL &&
        strstr(buf, "\"orig\":\"0\",\"repl\":\"1\"") != NULL);
  }

  /* v1.1.0 new mutator family #9: return_val (body -> 0 / "" / nil, skipping linear !strbuf params) */
  const char *rv_src =
      "(def rv-i64 ((x i64)) -> i64 (fx+ x 2))\n"
      "(def rv-str ((s str)) -> str (cat s \"!\"))\n"
      "(def rv-bool ((x i64)) -> bool (fx> x 5))\n"
      "(def rv-lin ((sb !strbuf)) -> str (strbuf-to-str sb))\n";
  int32_t rv_jlen = pit_scan_json(rv_src, (int32_t)strlen(rv_src), buf, (int32_t)sizeof(buf) - 1);
  chk("v1.1.0 return_val scan succeeds", rv_jlen > 20);
  if (rv_jlen > 0) {
    buf[rv_jlen] = '\0';
    chk("v1.1.0 return_val emits i64 body -> 0",
        strstr(buf, "\"kind\":\"return_val\",\"line\":1") != NULL &&
        strstr(buf, "\"fn\":\"rv-i64\",\"orig\":\"(fx+ x 2)\",\"repl\":\"0\"") != NULL);
    chk("v1.1.0 return_val emits str body -> \"\"",
        strstr(buf, "\"kind\":\"return_val\",\"line\":2") != NULL &&
        strstr(buf, "\"fn\":\"rv-str\",\"orig\":\"(cat s \\\"!\\\")\",\"repl\":\"\\\"\\\"\"") != NULL);
    chk("v1.1.0 return_val emits bool body -> nil",
        strstr(buf, "\"kind\":\"return_val\",\"line\":3") != NULL &&
        strstr(buf, "\"fn\":\"rv-bool\",\"orig\":\"(fx> x 5)\",\"repl\":\"nil\"") != NULL);
    chk("v1.1.0 return_val skips function with linear !strbuf param",
        strstr(buf, "\"kind\":\"return_val\",\"line\":4") == NULL &&
        strstr(buf, "\"fn\":\"rv-lin\"") == NULL);
  }

  /* Embedded NUL (\0), control bytes (0x01..0x1f), and invalid non-UTF-8 (0x80..0xff) */
  const unsigned char raw_bytes[] = {
      '(','d','e','f',' ','b','a','d',' ','(','(','x',' ','s','t','r',')',')',' ','-','>',' ','i','6','4','\n',
      ' ',' ','(','i','f',' ','(','e','q','u','a','l',' ','x',' ','"',
      0x00u, 0x01u, 0x08u, 0x0Cu, 0x1Fu, 0x80u, 0xC0u, 0xFEu, 0xFFu,
      '"',')',' ','1',' ','0',')',')','\n'
  };
  int32_t raw_len = (int32_t)sizeof(raw_bytes);
  int32_t raw_cnt = pit_count_mutants((const char *)raw_bytes, raw_len);
  int32_t raw_jlen = pit_scan_json((const char *)raw_bytes, raw_len, buf, (int32_t)sizeof(buf) - 1);
  chk("raw NUL + non-UTF-8 bytes discover branch mutants", raw_cnt >= 2 && raw_jlen > 20);
  if (raw_jlen > 0) {
    chk("raw NUL + non-UTF-8 JSON has no raw NUL or ctrl bytes",
        has_no_raw_ctrl((const unsigned char *)buf, (size_t)raw_jlen));
    chk("raw NUL + non-UTF-8 JSON is strict valid UTF-8",
        is_valid_utf8((const unsigned char *)buf, (size_t)raw_jlen));
    buf[raw_jlen] = '\0';
    chk("raw NUL + non-UTF-8 bytes escaped with \\u00xx",
        strstr(buf, "\\u0000") != NULL && strstr(buf, "\\u0080") != NULL &&
        strstr(buf, "\\u00ff") != NULL);
  }

  /* Scoring & INT32 extremes */
  chk("score_bps 75.00%", pit_score_bps(2, 1, 1) == 7500);
  chk("score_bps empty == 10000", pit_score_bps(0, 0, 0) == 10000);
  chk("score_bps INT32_MAX overflow-safe == 6666",
      pit_score_bps(INT32_MAX, INT32_MAX, INT32_MAX) == 6666);
  chk("score_bps negative killed rejected", pit_score_bps(-1, 0, 0) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("score_bps negative timeout rejected", pit_score_bps(0, -1, 0) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("score_bps negative survived rejected", pit_score_bps(0, 0, -1) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("score_bps INT32_MIN rejected", pit_score_bps(INT32_MIN, 0, 0) == ALIEN_PIT_ERR_INVALID_ARG);

  /* Adversarial / red-team NULL, INT32_MIN/INT32_MAX, OOB, tiny buffer, malformed source */
  chk("NULL src, len=10 -> ERR_NULL_PTR", pit_count_mutants(NULL, 10) == ALIEN_PIT_ERR_NULL_PTR);
  chk("NULL src, len=0 -> ERR_NULL_PTR", pit_count_mutants(NULL, 0) == ALIEN_PIT_ERR_NULL_PTR);
  chk("NULL src, len=-1 -> ERR_NULL_PTR", pit_count_mutants(NULL, -1) == ALIEN_PIT_ERR_NULL_PTR);
  chk("negative len -> ERR_INVALID_ARG", pit_count_mutants(src, -1) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("INT32_MIN len -> ERR_INVALID_ARG", pit_count_mutants(src, INT32_MIN) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("INT32_MAX len -> ERR_INVALID_ARG", pit_count_mutants(src, INT32_MAX) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("huge len -> ERR_INVALID_ARG", pit_count_mutants(src, 100000000) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("scan_json NULL src, len=0 -> ERR_NULL_PTR",
      pit_scan_json(NULL, 0, buf, 100) == ALIEN_PIT_ERR_NULL_PTR);
  chk("scan_json negative out_cap -> ERR_INVALID_ARG",
      pit_scan_json(src, slen, buf, -1) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("scan_json INT32_MIN out_cap -> ERR_INVALID_ARG",
      pit_scan_json(src, slen, buf, INT32_MIN) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("scan_json INT32_MAX out_cap -> ERR_INVALID_ARG",
      pit_scan_json(src, slen, buf, INT32_MAX) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("tiny out buf -> ERR_BUF_TOO_SMALL",
      pit_scan_json(src, slen, buf, 4) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
  chk("mutant_id=0 -> ERR_OUT_OF_RANGE",
      pit_apply_mutant_at(src, slen, 0, buf, (int32_t)sizeof(buf)) == ALIEN_PIT_ERR_OUT_OF_RANGE);
  chk("mutant_id=INT32_MIN -> ERR_OUT_OF_RANGE",
      pit_apply_mutant_at(src, slen, INT32_MIN, buf, (int32_t)sizeof(buf)) == ALIEN_PIT_ERR_OUT_OF_RANGE);
  chk("mutant_id=INT32_MAX -> ERR_OUT_OF_RANGE",
      pit_apply_mutant_at(src, slen, INT32_MAX, buf, (int32_t)sizeof(buf)) == ALIEN_PIT_ERR_OUT_OF_RANGE);
  chk("mutant_id=cnt+1 -> ERR_OUT_OF_RANGE",
      pit_apply_mutant_at(src, slen, cnt + 1, buf, (int32_t)sizeof(buf)) == ALIEN_PIT_ERR_OUT_OF_RANGE);
  chk("apply_mutant NULL out_ptr -> ERR_NULL_PTR",
      pit_apply_mutant_at(src, slen, 1, NULL, 100) == ALIEN_PIT_ERR_NULL_PTR);
  chk("apply_mutant out_cap=-1 -> ERR_INVALID_ARG",
      pit_apply_mutant_at(src, slen, 1, buf, -1) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("apply_mutant src_len=0 -> ERR_OUT_OF_RANGE",
      pit_apply_mutant_at(src, 0, 1, buf, 100) == ALIEN_PIT_ERR_OUT_OF_RANGE);

  const char *malformed = "((((((( \"unterminated (fx+ 1 2)";
  chk("malformed unbalanced/unterminated -> 0 mutants, 0 crash",
      pit_count_mutants(malformed, (int32_t)strlen(malformed)) == 0);

  /* Deep nesting stress (D = 500, 2000, 10000 parens) */
  test_deep_nesting(500, "deep nesting D=500 parens completes cleanly");
  test_deep_nesting(2000, "deep nesting D=2000 parens completes cleanly");
  test_deep_nesting(10000, "deep nesting D=10000 parens completes cleanly");

  printf("ALIEN_PIT_CABI SUMMARY: %d passed, %d failed\n", g_pass, g_fail);
  return g_fail == 0 ? 0 : 1;
}
