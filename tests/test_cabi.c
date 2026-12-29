#include "../include/alien_pit.h"

#include <assert.h>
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

int main(void) {
  const char *src =
      ";; comment (fx+ 1 2)\n"
      "(module sample\n"
      "  (export bounded)\n"
      "  (def bounded ((x i64) (n i64)) -> bool\n"
      "    (if (and (fx>= x 0) (fx< x n)) t nil)))\n";
  int32_t slen = (int32_t)strlen(src);

  chk("abi_version == 1", pit_abi_version() == 1);

  int32_t cnt = pit_count_mutants(src, slen);
  chk("count_mutants >= 7", cnt >= 7);

  char buf[16384];
  int32_t jlen = pit_scan_json(src, slen, buf, (int32_t)sizeof(buf) - 1);
  chk("scan_json succeeds", jlen > 20 && jlen < (int32_t)sizeof(buf));
  if (jlen > 0) {
    buf[jlen] = '\0';
    chk("scan_json has total & mutants",
        strstr(buf, "\"total\":") != NULL && strstr(buf, "\"mutants\":[") != NULL);
  }

  /* Apply every discovered mutant and confirm clean patch */
  int applied_ok = 1;
  for (int32_t id = 1; id <= cnt; id++) {
    int32_t plen = pit_apply_mutant_at(src, slen, id, buf, (int32_t)sizeof(buf) - 1);
    if (plen <= 0) {
      applied_ok = 0;
      break;
    }
    buf[plen] = '\0';
    if (strcmp(buf, src) == 0) {
      applied_ok = 0;
      break;
    }
  }
  chk("all discovered mutants apply cleanly and differ from original", applied_ok);

  /* Schemata emission */
  const char *id_expr = "(pit-active-id)";
  int32_t emitted = -1;
  int32_t sclen = pit_emit_schemata_src(src, slen, id_expr, (int32_t)strlen(id_expr),
                                        buf, (int32_t)sizeof(buf) - 1, &emitted);
  chk("schemata succeeds with >= 2 wrapped sites", sclen > slen && emitted >= 2);
  if (sclen > 0) {
    buf[sclen] = '\0';
    chk("schemata contains (fx= (pit-active-id)",
        strstr(buf, "(fx= (pit-active-id)") != NULL);
  }

  /* Scoring */
  chk("score_bps 75.00%", pit_score_bps(2, 1, 1) == 7500);
  chk("score_bps empty == 10000", pit_score_bps(0, 0, 0) == 10000);
  chk("score_bps negative rejected", pit_score_bps(-1, 0, 0) == ALIEN_PIT_ERR_INVALID_ARG);

  /* Adversarial / red-team NULL, OOB, tiny buffer, malformed source */
  chk("NULL src -> ERR_NULL_PTR", pit_count_mutants(NULL, 10) == ALIEN_PIT_ERR_NULL_PTR);
  chk("negative len -> ERR_INVALID_ARG", pit_count_mutants(src, -1) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("huge len -> ERR_INVALID_ARG", pit_count_mutants(src, 100000000) == ALIEN_PIT_ERR_INVALID_ARG);
  chk("tiny out buf -> ERR_BUF_TOO_SMALL",
      pit_scan_json(src, slen, buf, 4) == ALIEN_PIT_ERR_BUF_TOO_SMALL);
  chk("mutant_id=0 -> ERR_OUT_OF_RANGE",
      pit_apply_mutant_at(src, slen, 0, buf, (int32_t)sizeof(buf)) == ALIEN_PIT_ERR_OUT_OF_RANGE);
  chk("mutant_id=cnt+1 -> ERR_OUT_OF_RANGE",
      pit_apply_mutant_at(src, slen, cnt + 1, buf, (int32_t)sizeof(buf)) == ALIEN_PIT_ERR_OUT_OF_RANGE);
  chk("NULL out_ptr -> ERR_NULL_PTR",
      pit_apply_mutant_at(src, slen, 1, NULL, 100) == ALIEN_PIT_ERR_NULL_PTR);

  const char *malformed = "((((((( \"unterminated (fx+ 1 2)";
  chk("malformed unbalanced/unterminated -> 0 mutants, 0 crash",
      pit_count_mutants(malformed, (int32_t)strlen(malformed)) == 0);

  printf("ALIEN_PIT_CABI SUMMARY: %d passed, %d failed\n", g_pass, g_fail);
  return g_fail == 0 ? 0 : 1;
}
