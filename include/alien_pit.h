/* include/alien_pit.h -- Stable C99 C-ABI for alien-pit leaf mutation library.
 * Backed by lib/pit_core.aln (--caps none --strict-types, zero external deps).
 */
#ifndef ALIEN_PIT_H
#define ALIEN_PIT_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define ALIEN_PIT_ABI_VERSION 2
#define ALIEN_PIT_OK 0
#define ALIEN_PIT_ERR_INVALID_ARG -1
#define ALIEN_PIT_ERR_NULL_PTR -2
#define ALIEN_PIT_ERR_BUF_TOO_SMALL -3
#define ALIEN_PIT_ERR_OUT_OF_RANGE -4
#define ALIEN_PIT_ERR_INTERNAL -5

/* Returns C-ABI version (2). */
int32_t pit_abi_version(void);

/* Counts all discovered mutation sites in src[0..src_len).
 * Returns count >= 0, or negative ALIEN_PIT_ERR_*. */
int32_t pit_count_mutants(const char *src_ptr, int32_t src_len);

/* Scans src[0..src_len) and writes deterministic JSON report into out_ptr[0..out_cap).
 * Returns written byte length (>= 0) or negative ALIEN_PIT_ERR_*. */
int32_t pit_scan_json(const char *src_ptr, int32_t src_len,
                      char *out_ptr, int32_t out_cap);

/* Applies 1-based mutant_id to src[0..src_len) and writes mutated source into out_ptr[0..out_cap).
 * Returns written byte length (> 0) or negative ALIEN_PIT_ERR_*. */
int32_t pit_apply_mutant_at(const char *src_ptr, int32_t src_len,
                            int32_t mutant_id, char *out_ptr, int32_t out_cap);

/* Emits 1-compile Mutant Schemata source wrapping eligible expression mutants
 * with (if (fx= <id_expr> <id>) <mut> <orig>).
 * Writes mutated source into out_ptr[0..out_cap); if out_emitted_ptr != NULL,
 * writes the number of schemata-wrapped mutants into *out_emitted_ptr.
 * Returns written byte length (>= 0) or negative ALIEN_PIT_ERR_*. */
int32_t pit_emit_schemata_src(const char *src_ptr, int32_t src_len,
                              const char *id_expr_ptr, int32_t id_expr_len,
                              char *out_ptr, int32_t out_cap,
                              int32_t *out_emitted_ptr);

/* Scans src[0..src_len) filtered to lines added/modified in unified diff[0..diff_len)
 * matching target_sfx[0..sfx_len) (sfx_ptr may be NULL when sfx_len == 0, matching all files),
 * writing deterministic UTF-8 JSON into out_ptr[0..out_cap).
 * Returns written byte length (>= 0) or negative ALIEN_PIT_ERR_*. */
int32_t pit_scan_diff_json(const char *src_ptr, int32_t src_len,
                           const char *diff_ptr, int32_t diff_len,
                           const char *sfx_ptr, int32_t sfx_len,
                           char *out_ptr, int32_t out_cap);

/* Computes PITest mutation score in basis points (0..10000; TIMEOUT counts as killed).
 * Returns basis points >= 0, or ALIEN_PIT_ERR_INVALID_ARG (-1) for negative inputs. */
int32_t pit_score_bps(int32_t killed, int32_t timeout, int32_t survived);

#ifdef __cplusplus
}
#endif

#endif /* ALIEN_PIT_H */
