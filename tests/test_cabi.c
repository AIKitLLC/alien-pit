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

  chk("abi_version == 3", pit_abi_version() == 3);
  chk("ALIEN_PIT_ABI_VERSION == 3", ALIEN_PIT_ABI_VERSION == 3);

  /* pit_version_str */
  int32_t vlen = pit_version_str(buf, (int32_t)sizeof(buf) - 1);
  chk("version_str returns 5 bytes (\"2.0.0\")",
      vlen == 5 && memcmp(buf, "2.0.0", 5) == 0);
  chk("version_str exact cap=5 succeeds",
      pit_version_str(buf, 5) == 5 && memcmp(buf, "2.0.0", 5) == 0);
  chk("version_str cap=4 -> ERR_BUF_TOO_SMALL",
      pit_version_str(buf, 4) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
  chk("version_str cap=0 -> ERR_BUF_TOO_SMALL",
      pit_version_str(buf, 0) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
  chk("version_str cap=-1 -> ERR_INVALID_ARG",
      pit_version_str(buf, -1) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("version_str cap=INT32_MAX -> ERR_INVALID_ARG",
      pit_version_str(buf, INT32_MAX) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("version_str NULL -> ERR_NULL_PTR",
      pit_version_str(NULL, 16) == ALIEN_PIT_ERR_NULL_PTR);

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

  /* v2.0.0 (15 mutator families) coverage check */
  const char *all15_src =
      "(def all15 ((x i64) (y i64) (f f64) (s str)) -> i64\n"
      "  (let ((a (if (and (fx< x y) (fx= x 0)) (fx+ x 2) (fx- 0 y)))\n"
      "        (b (fxand x 0))\n"
      "        (c (cond ((fx> x 1) 1) ((fx< x 0) 2) (t 0)))\n"
      "        (d (f64+ f 0.0))\n"
      "        (e (if (equal s \"hi\") 1 0)))\n"
      "    (if t (fx+ a (fx+ b (fx+ c (fx+ e (if (f64< d 1.0) 1 0))))) 0)))\n";
  int32_t all15_jlen = pit_scan_json(all15_src, (int32_t)strlen(all15_src),
                                     buf, (int32_t)sizeof(buf) - 1);
  chk("v2.0.0 all-15-families scan succeeds", all15_jlen > 100);
  if (all15_jlen > 0) {
    buf[all15_jlen] = '\0';
    static const char *const fam_names[15] = {
        "\"kind\":\"boundary\"", "\"kind\":\"cond_neg\"", "\"kind\":\"arith\"",
        "\"kind\":\"bitwise\"", "\"kind\":\"bool_const\"", "\"kind\":\"branch\"",
        "\"kind\":\"eq_neg\"", "\"kind\":\"const_num\"", "\"kind\":\"return_val\"",
        "\"kind\":\"incr_decr\"", "\"kind\":\"negate_arith\"", "\"kind\":\"arg_swap\"",
        "\"kind\":\"str_const\"", "\"kind\":\"float_const\"", "\"kind\":\"cond_drop\""
    };
    int all_found = 1;
    for (int fi = 0; fi < 15; fi++) {
      if (strstr(buf, fam_names[fi]) == NULL) {
        fprintf(stderr, "MISSING FAMILY: %s\n", fam_names[fi]);
        all_found = 0;
      }
    }
    chk("v2.0.0 scan_json emits all 15 mutator families", all_found);
  }

  /* v2.0.0 suppression directives: ignore-file, ignore-start/end, ignore-fn */
  const char *ign_file_src =
      "; pit:ignore-file\n"
      "(def f ((x i64)) -> i64 (fx+ x 1))\n";
  chk("pit:ignore-file suppresses entire file",
      pit_count_mutants(ign_file_src, (int32_t)strlen(ign_file_src)) == 0);

  const char *ign_block_src =
      "(def f ((x i64)) -> i64\n"
      "  ; pit:ignore-start\n"
      "  (let ((a (fx+ x 1)))\n"
      "  ; pit:ignore-end\n"
      "    (fx+ a 2)))\n";
  int32_t blk_jlen = pit_scan_json(ign_block_src, (int32_t)strlen(ign_block_src),
                                   buf, (int32_t)sizeof(buf) - 1);
  chk("pit:ignore-start/end block suppression", blk_jlen > 20);
  if (blk_jlen > 0) {
    buf[blk_jlen] = '\0';
    chk("pit:ignore-start/end suppresses line 3", strstr(buf, "\"line\":3") == NULL);
    chk("pit:ignore-start/end keeps line 5", strstr(buf, "\"line\":5") != NULL);
  }

  const char *ign_fn_src =
      "; pit:ignore-fn skipped-fn\n"
      "(def skipped-fn ((x i64)) -> i64 (fx+ x 1))\n"
      "(def kept-fn ((x i64)) -> i64 (fx+ x 2))\n";
  int32_t fn_jlen = pit_scan_json(ign_fn_src, (int32_t)strlen(ign_fn_src),
                                  buf, (int32_t)sizeof(buf) - 1);
  chk("pit:ignore-fn suppression", fn_jlen > 20);
  if (fn_jlen > 0) {
    buf[fn_jlen] = '\0';
    chk("pit:ignore-fn skips skipped-fn", strstr(buf, "\"fn\":\"skipped-fn\"") == NULL);
    chk("pit:ignore-fn keeps kept-fn", strstr(buf, "\"fn\":\"kept-fn\"") != NULL);
  }

  /* C-ABI v3: pit_count_equivalents & pit_equivalents_json */
  const char *eq_pos_src =
      "(def eqp ((x i64)) -> i64\n"
      "  (fx+ (fx* (fxshl x 0) 1) 0))\n";
  int32_t eq_pos_len = (int32_t)strlen(eq_pos_src);
  int32_t eq_pos_cnt = pit_count_equivalents(eq_pos_src, eq_pos_len);
  chk("count_equivalents positive >= 3", eq_pos_cnt >= 3);
  int32_t eq_pos_jlen = pit_equivalents_json(eq_pos_src, eq_pos_len, buf, (int32_t)sizeof(buf) - 1);
  chk("equivalents_json positive succeeds", eq_pos_jlen > 28);
  if (eq_pos_jlen > 0) {
    buf[eq_pos_jlen] = '\0';
    chk("equivalents_json contains total, equivalents, and identity-add-sub-zero",
        strstr(buf, "\"total\":") != NULL &&
        strstr(buf, "\"equivalents\":[") != NULL &&
        strstr(buf, "\"reason\":\"identity-add-sub-zero\"") != NULL &&
        strstr(buf, "\"reason\":\"identity-mul-div-one\"") != NULL &&
        strstr(buf, "\"reason\":\"noop-shift-zero\"") != NULL);
    chk("equivalents_json is strict UTF-8 with no raw ctrl",
        is_valid_utf8((const unsigned char *)buf, (size_t)eq_pos_jlen) &&
        has_no_raw_ctrl((const unsigned char *)buf, (size_t)eq_pos_jlen));
  }
  if (eq_pos_jlen > 1) {
    char *eb = (char *)malloc((size_t)eq_pos_jlen);
    char *sb = (char *)malloc((size_t)(eq_pos_jlen - 1));
    assert(eb != NULL && sb != NULL);
    chk("equivalents_json exact_len heap fit",
        pit_equivalents_json(eq_pos_src, eq_pos_len, eb, eq_pos_jlen) == eq_pos_jlen);
    chk("equivalents_json exact_len-1 -> ERR_BUF_TOO_SMALL",
        pit_equivalents_json(eq_pos_src, eq_pos_len, sb, eq_pos_jlen - 1) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
    free(eb);
    free(sb);
  }
  const char *eq_neg_src =
      "(def eqn ((x i64)) -> i64 (fx+ 0 x))\n";
  int32_t eq_neg_len = (int32_t)strlen(eq_neg_src);
  chk("count_equivalents negative (fx+ 0 x) == 0",
      pit_count_equivalents(eq_neg_src, eq_neg_len) == 0);
  int32_t eq_neg_jlen = pit_equivalents_json(eq_neg_src, eq_neg_len, buf, (int32_t)sizeof(buf) - 1);
  chk("equivalents_json negative (fx+ 0 x) -> empty JSON (28 B)",
      eq_neg_jlen == 28 && (buf[eq_neg_jlen] = '\0', strcmp(buf, "{\"total\":0,\"equivalents\":[]}") == 0));
  chk("count_equivalents empty src == 0", pit_count_equivalents(eq_pos_src, 0) == 0);
  chk("count_equivalents NULL -> ERR_NULL_PTR", pit_count_equivalents(NULL, 5) == ALIEN_PIT_ERR_NULL_PTR);
  chk("count_equivalents len=-1 -> ERR_INVALID_ARG", pit_count_equivalents(eq_pos_src, -1) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("count_equivalents INT32_MIN -> ERR_INVALID_ARG", pit_count_equivalents(eq_pos_src, INT32_MIN) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("count_equivalents INT32_MAX -> ERR_INVALID_ARG", pit_count_equivalents(eq_pos_src, INT32_MAX) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("equivalents_json empty src -> 28 B JSON",
      pit_equivalents_json(eq_pos_src, 0, buf, (int32_t)sizeof(buf)) == 28);
  chk("equivalents_json NULL src -> ERR_NULL_PTR",
      pit_equivalents_json(NULL, 5, buf, 100) == ALIEN_PIT_ERR_NULL_PTR);
  chk("equivalents_json NULL out -> ERR_NULL_PTR",
      pit_equivalents_json(eq_pos_src, eq_pos_len, NULL, 100) == ALIEN_PIT_ERR_NULL_PTR);
  chk("equivalents_json len=-1 -> ERR_INVALID_ARG",
      pit_equivalents_json(eq_pos_src, -1, buf, 100) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("equivalents_json cap=-1 -> ERR_INVALID_ARG",
      pit_equivalents_json(eq_pos_src, eq_pos_len, buf, -1) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("equivalents_json cap=0 -> ERR_BUF_TOO_SMALL",
      pit_equivalents_json(eq_pos_src, eq_pos_len, buf, 0) == ALIEN_PIT_ERR_BUF_TOO_SMALL);

  /* C-ABI v3: pit_instrument_cov */
  const char *cov_src =
      "(def c1 ((x i64)) -> i64\n"
      "  \"doc\"\n"
      "  (fx+ x 1))\n"
      "(def- c2 ((y i64)) -> i64\n"
      "  (fx* y 2))\n";
  int32_t cov_src_len = (int32_t)strlen(cov_src);
  const char *probe = "cov-hit";
  int32_t probe_len = (int32_t)strlen(probe);
  int32_t cov_len = pit_instrument_cov(cov_src, cov_src_len, probe, probe_len,
                                       buf, (int32_t)sizeof(buf) - 1);
  chk("instrument_cov succeeds and grows output", cov_len > cov_src_len);
  if (cov_len > 0) {
    buf[cov_len] = '\0';
    int nl_orig = 0, nl_inst = 0;
    for (int32_t k = 0; k < cov_src_len; k++) if (cov_src[k] == '\n') nl_orig++;
    for (int32_t k = 0; k < cov_len; k++) if (buf[k] == '\n') nl_inst++;
    chk("instrument_cov preserves line count and inserts probe 0 & 1",
        nl_orig == nl_inst &&
        strstr(buf, "(let ((_pit_cov (cov-hit 0)))") != NULL &&
        strstr(buf, "(let ((_pit_cov (cov-hit 1)))") != NULL);
  }
  if (cov_len > 1) {
    char *eb = (char *)malloc((size_t)cov_len);
    char *sb = (char *)malloc((size_t)(cov_len - 1));
    assert(eb != NULL && sb != NULL);
    chk("instrument_cov exact_len heap fit",
        pit_instrument_cov(cov_src, cov_src_len, probe, probe_len, eb, cov_len) == cov_len);
    chk("instrument_cov exact_len-1 -> ERR_BUF_TOO_SMALL",
        pit_instrument_cov(cov_src, cov_src_len, probe, probe_len, sb, cov_len - 1) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
    free(eb);
    free(sb);
  }
  chk("instrument_cov empty src + cap=0 -> 0",
      pit_instrument_cov(cov_src, 0, probe, probe_len, buf, 0) == 0);
  chk("instrument_cov NULL src -> ERR_NULL_PTR",
      pit_instrument_cov(NULL, 5, probe, probe_len, buf, 100) == ALIEN_PIT_ERR_NULL_PTR);
  chk("instrument_cov NULL probe -> ERR_NULL_PTR",
      pit_instrument_cov(cov_src, cov_src_len, NULL, probe_len, buf, 100) == ALIEN_PIT_ERR_NULL_PTR);
  chk("instrument_cov NULL out -> ERR_NULL_PTR",
      pit_instrument_cov(cov_src, cov_src_len, probe, probe_len, NULL, 100) == ALIEN_PIT_ERR_NULL_PTR);
  chk("instrument_cov probe_len=0 -> ERR_INVALID_ARG",
      pit_instrument_cov(cov_src, cov_src_len, probe, 0, buf, 100) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("instrument_cov probe_len=-1 -> ERR_INVALID_ARG",
      pit_instrument_cov(cov_src, cov_src_len, probe, -1, buf, 100) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("instrument_cov probe_len=257 -> ERR_INVALID_ARG",
      pit_instrument_cov(cov_src, cov_src_len, probe, 257, buf, 100) == ALIEN_PIT_ERR_INVALID_ARG);
  {
    /* Round 9 #3: invalid probe_fn rejected at C-ABI boundary with -1 */
    const char *bad_inj = "p 0))) (system \"x\")";
    const char *bad_ws = "  ";
    char bad_65[65];
    char ok_64[64];
    memset(bad_65, 'a', sizeof(bad_65));
    memset(ok_64, 'a', sizeof(ok_64));
    chk("instrument_cov injection probe -> ERR_INVALID_ARG",
        pit_instrument_cov(cov_src, cov_src_len, bad_inj, (int32_t)strlen(bad_inj), buf, 1024) == ALIEN_PIT_ERR_INVALID_ARG);
    chk("instrument_cov whitespace probe -> ERR_INVALID_ARG",
        pit_instrument_cov(cov_src, cov_src_len, bad_ws, (int32_t)strlen(bad_ws), buf, 1024) == ALIEN_PIT_ERR_INVALID_ARG);
    chk("instrument_cov len=65 probe -> ERR_INVALID_ARG",
        pit_instrument_cov(cov_src, cov_src_len, bad_65, 65, buf, 1024) == ALIEN_PIT_ERR_INVALID_ARG);
    chk("instrument_cov valid len=64 probe succeeds",
        pit_instrument_cov(cov_src, cov_src_len, ok_64, 64, buf, (int32_t)sizeof(buf) - 1) > cov_src_len);
    chk("instrument_cov empty src + injection probe -> ERR_INVALID_ARG",
        pit_instrument_cov(cov_src, 0, bad_inj, (int32_t)strlen(bad_inj), buf, 0) == ALIEN_PIT_ERR_INVALID_ARG);

    /* Round 9 #9: self-probe skipped (incl. mod/ prefix) & _pit_cov param collision renamed */
    const char *r9_cov_src =
        "(def probe ((id i64)) -> i64\n"
        "  (fx+ id 0))\n"
        "(def shadow ((_pit_cov i64)) -> i64\n"
        "  (fx+ _pit_cov 1000))\n";
    int32_t r9_src_len = (int32_t)strlen(r9_cov_src);
    int32_t r9_len = pit_instrument_cov(r9_cov_src, r9_src_len, "probe", 5,
                                        buf, (int32_t)sizeof(buf) - 1);
    chk("instrument_cov self-probe skipped and _pit_cov renamed to __pit_cov_0",
        r9_len > r9_src_len && (buf[r9_len] = '\0',
          strstr(buf, "(def probe ((id i64)) -> i64\n  (fx+ id 0))") != NULL &&
          strstr(buf, "(let ((__pit_cov_0 (probe 0))) (fx+ _pit_cov 1000))") != NULL &&
          strstr(buf, "(let ((_pit_cov ") == NULL));
    int32_t r9m_len = pit_instrument_cov(r9_cov_src, r9_src_len, "mod/probe", 9,
                                         buf, (int32_t)sizeof(buf) - 1);
    chk("instrument_cov mod/probe skips probe and uses __pit_cov_0",
        r9m_len > r9_src_len && (buf[r9m_len] = '\0',
          strstr(buf, "(def probe ((id i64)) -> i64\n  (fx+ id 0))") != NULL &&
          strstr(buf, "(let ((__pit_cov_0 (mod/probe 0))) (fx+ _pit_cov 1000))") != NULL));
  }
  chk("instrument_cov src_len=-1 -> ERR_INVALID_ARG",
      pit_instrument_cov(cov_src, -1, probe, probe_len, buf, 100) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("instrument_cov out_cap=-1 -> ERR_INVALID_ARG",
      pit_instrument_cov(cov_src, cov_src_len, probe, probe_len, buf, -1) == ALIEN_PIT_ERR_INVALID_ARG);

  /* C-ABI v3: pit_diff_reports_json */
  const char *rep_good =
      "{\"score_bps\":8000,\"survived\":1,\"killed\":4,\"total\":5,"
      "\"survived_mutants\":[{\"fn\":\"f\",\"line\":10,\"kind\":\"boundary\"}]}";
  const char *rep_bad =
      "{\"score_bps\":6000,\"survived\":2,\"killed\":3,\"total\":5,"
      "\"survived_mutants\":[{\"fn\":\"f\",\"line\":10,\"kind\":\"boundary\"},"
      "{\"fn\":\"g\",\"line\":20,\"kind\":\"arith\"}]}";
  int32_t rg_len = (int32_t)strlen(rep_good);
  int32_t rb_len = (int32_t)strlen(rep_bad);
  int32_t dr_len = pit_diff_reports_json(rep_good, rg_len, rep_bad, rb_len,
                                         buf, (int32_t)sizeof(buf) - 1);
  chk("diff_reports_json regression succeeds", dr_len > 20);
  if (dr_len > 0) {
    buf[dr_len] = '\0';
    chk("diff_reports_json detects regression and deltas",
        strstr(buf, "\"valid\":true") != NULL &&
        strstr(buf, "\"score_delta_bps\":-2000") != NULL &&
        strstr(buf, "\"survived_delta\":1") != NULL &&
        strstr(buf, "\"new_survivors_count\":1") != NULL &&
        strstr(buf, "\"fixed_survivors_count\":0") != NULL &&
        strstr(buf, "\"regressed\":true") != NULL);
  }
  if (dr_len > 1) {
    char *eb = (char *)malloc((size_t)dr_len);
    char *sb = (char *)malloc((size_t)(dr_len - 1));
    assert(eb != NULL && sb != NULL);
    chk("diff_reports_json exact_len heap fit",
        pit_diff_reports_json(rep_good, rg_len, rep_bad, rb_len, eb, dr_len) == dr_len);
    chk("diff_reports_json exact_len-1 -> ERR_BUF_TOO_SMALL",
        pit_diff_reports_json(rep_good, rg_len, rep_bad, rb_len, sb, dr_len - 1) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
    free(eb);
    free(sb);
  }
  int32_t di_len = pit_diff_reports_json(rep_bad, rb_len, rep_good, rg_len,
                                         buf, (int32_t)sizeof(buf) - 1);
  chk("diff_reports_json detects improvement",
      di_len > 20 && (buf[di_len] = '\0',
        strstr(buf, "\"score_delta_bps\":2000") != NULL &&
        strstr(buf, "\"fixed_survivors_count\":1") != NULL &&
        strstr(buf, "\"regressed\":false") != NULL));
  int32_t df_len = pit_diff_reports_json("not-json", 8, rep_good, rg_len,
                                         buf, (int32_t)sizeof(buf) - 1);
  chk("diff_reports_json malformed input fails closed (valid=false, regressed=true)",
      df_len > 20 && (buf[df_len] = '\0',
        strstr(buf, "\"valid\":false") != NULL &&
        strstr(buf, "\"regressed\":true") != NULL));
  {
    /* Round 9 #8: 61-bit (2^61+5000) and 64-bit (2^64+5000) uint overflow rejected */
    const char *ovf61 = "{\"score_bps\":2305843009213698952,\"survived\":0,\"killed\":1,\"total\":1}";
    const char *ovf64 = "{\"score_bps\":18446744073709556616,\"survived\":0,\"killed\":1,\"total\":1}";
    int32_t o61_len = pit_diff_reports_json(ovf61, (int32_t)strlen(ovf61), rep_good, rg_len,
                                            buf, (int32_t)sizeof(buf) - 1);
    chk("diff_reports_json 2^61+5000 prev overflow -> valid=false",
        o61_len > 20 && (buf[o61_len] = '\0',
          strstr(buf, "\"valid\":false") != NULL && strstr(buf, "\"regressed\":true") != NULL));
    int32_t o64_len = pit_diff_reports_json(rep_good, rg_len, ovf64, (int32_t)strlen(ovf64),
                                            buf, (int32_t)sizeof(buf) - 1);
    chk("diff_reports_json 2^64+5000 curr overflow -> valid=false",
        o64_len > 20 && (buf[o64_len] = '\0',
          strstr(buf, "\"valid\":false") != NULL && strstr(buf, "\"regressed\":true") != NULL));
  }
  chk("diff_reports_json NULL prev -> ERR_NULL_PTR",
      pit_diff_reports_json(NULL, 1, rep_good, rg_len, buf, 512) == ALIEN_PIT_ERR_NULL_PTR);
  chk("diff_reports_json NULL curr -> ERR_NULL_PTR",
      pit_diff_reports_json(rep_good, rg_len, NULL, 1, buf, 512) == ALIEN_PIT_ERR_NULL_PTR);
  chk("diff_reports_json NULL out -> ERR_NULL_PTR",
      pit_diff_reports_json(rep_good, rg_len, rep_bad, rb_len, NULL, 512) == ALIEN_PIT_ERR_NULL_PTR);
  chk("diff_reports_json prev_len=-1 -> ERR_INVALID_ARG",
      pit_diff_reports_json(rep_good, -1, rep_bad, rb_len, buf, 512) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("diff_reports_json curr_len=-1 -> ERR_INVALID_ARG",
      pit_diff_reports_json(rep_good, rg_len, rep_bad, -1, buf, 512) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("diff_reports_json out_cap=-1 -> ERR_INVALID_ARG",
      pit_diff_reports_json(rep_good, rg_len, rep_bad, rb_len, buf, -1) == ALIEN_PIT_ERR_INVALID_ARG);

  /* C-ABI v3: pit_shard_count */
  int32_t shard_totals[4] = {1, 3, 4, cnt + 2};
  int shard_sum_ok = 1;
  for (int ti = 0; ti < 4; ti++) {
    int32_t st = shard_totals[ti];
    int32_t sum = 0;
    for (int32_t si = 0; si < st; si++) {
      int32_t sc = pit_shard_count(src, slen, si, st);
      if (sc < 0) shard_sum_ok = 0;
      else sum += sc;
    }
    if (sum != cnt) shard_sum_ok = 0;
  }
  chk("shard_count sums equal total count for totals 1, 3, 4, cnt+2", shard_sum_ok);
  chk("shard_count empty src valid shard -> 0", pit_shard_count(src, 0, 0, 4) == 0);
  chk("shard_count empty src invalid shard -> ERR_INVALID_ARG",
      pit_shard_count(src, 0, 0, 0) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("shard_count shard_total=0 -> ERR_INVALID_ARG",
      pit_shard_count(src, slen, 0, 0) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("shard_count shard_total=-1 -> ERR_INVALID_ARG",
      pit_shard_count(src, slen, 0, -1) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("shard_count shard_idx=-1 -> ERR_INVALID_ARG",
      pit_shard_count(src, slen, -1, 3) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("shard_count shard_idx==shard_total -> ERR_INVALID_ARG",
      pit_shard_count(src, slen, 3, 3) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("shard_count shard_idx>shard_total -> ERR_INVALID_ARG",
      pit_shard_count(src, slen, 4, 3) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("shard_count INT32_MIN idx -> ERR_INVALID_ARG",
      pit_shard_count(src, slen, INT32_MIN, 3) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("shard_count INT32_MIN total -> ERR_INVALID_ARG",
      pit_shard_count(src, slen, 0, INT32_MIN) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("shard_count NULL src -> ERR_NULL_PTR",
      pit_shard_count(NULL, 5, 0, 2) == ALIEN_PIT_ERR_NULL_PTR);
  chk("shard_count len=-1 -> ERR_INVALID_ARG",
      pit_shard_count(src, -1, 0, 2) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("shard_count len=INT32_MAX -> ERR_INVALID_ARG",
      pit_shard_count(src, INT32_MAX, 0, 2) == ALIEN_PIT_ERR_INVALID_ARG);

  /* Deep nesting stress (D = 500, 2000, 10000, 50000 parens) */
  test_deep_nesting(500, "deep nesting D=500 parens completes cleanly");
  test_deep_nesting(2000, "deep nesting D=2000 parens completes cleanly");
  test_deep_nesting(10000, "deep nesting D=10000 parens completes cleanly");
  test_deep_nesting(50000, "deep nesting D=50000 parens completes cleanly");

  printf("ALIEN_PIT_CABI SUMMARY: %d passed, %d failed\n", g_pass, g_fail);
  return g_fail == 0 ? 0 : 1;
}
