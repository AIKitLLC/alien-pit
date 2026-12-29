//! Safe, zero-dependency Rust bindings for `alien-pit` C-ABI v3 (`libpit.a`).
//!
//! All `unsafe` FFI calls are isolated inside the private [`ffi`] module.

#![deny(unsafe_code)]

use std::error::Error;
use std::fmt;

/// Expected C-ABI version (`ALIEN_PIT_ABI_VERSION`).
pub const ABI_VERSION: i32 = 3;

/// Maximum input source / diff size accepted by `libpit.a` (4 MiB).
pub const MAX_SRC_BYTES: usize = 4 * 1024 * 1024;

/// Maximum output buffer capacity accepted by `libpit.a` (8 MiB).
pub const MAX_OUT_BYTES: usize = 8 * 1024 * 1024;

/// Maximum `id_expr` length accepted by `pit_emit_schemata_src` (256 bytes).
pub const MAX_ID_EXPR_BYTES: usize = 256;

/// Maximum `probe_fn` length accepted by `pit_instrument_cov` (256 bytes).
pub const MAX_PROBE_FN_BYTES: usize = 256;

/// Maximum `target_suffix` length accepted by `pit_scan_diff_json` (1024 bytes).
pub const MAX_SUFFIX_BYTES: usize = 1024;

/// Error type mapping every negative `ALIEN_PIT_ERR_*` status plus wrapper guards.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PitError {
    /// `ALIEN_PIT_ERR_INVALID_ARG` (-1).
    InvalidArg,
    /// `ALIEN_PIT_ERR_NULL_PTR` (-2).
    NullPtr,
    /// `ALIEN_PIT_ERR_BUF_TOO_SMALL` (-3).
    BufTooSmall,
    /// `ALIEN_PIT_ERR_OUT_OF_RANGE` (-4).
    OutOfRange,
    /// `ALIEN_PIT_ERR_INTERNAL` (-5).
    Internal,
    /// Unrecognized negative C-ABI error code.
    Unknown(i32),
    /// Caller-supplied buffer or string exceeded C-ABI bounds before crossing FFI.
    InputTooLarge { len: usize, max: usize },
    /// Output bytes from `libpit.a` were not valid UTF-8.
    InvalidUtf8,
}

impl PitError {
    fn from_code(code: i32) -> Self {
        match code {
            -1 => Self::InvalidArg,
            -2 => Self::NullPtr,
            -3 => Self::BufTooSmall,
            -4 => Self::OutOfRange,
            -5 => Self::Internal,
            other => Self::Unknown(other),
        }
    }
}

impl fmt::Display for PitError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidArg => f.write_str("ALIEN_PIT_ERR_INVALID_ARG (-1)"),
            Self::NullPtr => f.write_str("ALIEN_PIT_ERR_NULL_PTR (-2)"),
            Self::BufTooSmall => f.write_str("ALIEN_PIT_ERR_BUF_TOO_SMALL (-3)"),
            Self::OutOfRange => f.write_str("ALIEN_PIT_ERR_OUT_OF_RANGE (-4)"),
            Self::Internal => f.write_str("ALIEN_PIT_ERR_INTERNAL (-5)"),
            Self::Unknown(code) => write!(f, "unknown alien-pit error ({code})"),
            Self::InputTooLarge { len, max } => {
                write!(f, "input length {len} exceeds maximum {max} bytes")
            }
            Self::InvalidUtf8 => f.write_str("libpit returned invalid UTF-8 bytes"),
        }
    }
}

impl Error for PitError {}

/// Result of [`emit_schemata_src`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SchemataOutput {
    /// Emitted 1-compile Mutant Schemata Alien source code.
    pub source: String,
    /// Number of mutants wrapped by the schemata transformation.
    pub emitted: i32,
}

#[allow(unsafe_code)]
mod ffi {
    extern "C" {
        fn pit_abi_version() -> i32;
        fn pit_count_mutants(src_ptr: *const u8, src_len: i32) -> i32;
        fn pit_scan_json(
            src_ptr: *const u8,
            src_len: i32,
            out_ptr: *mut u8,
            out_cap: i32,
        ) -> i32;
        fn pit_apply_mutant_at(
            src_ptr: *const u8,
            src_len: i32,
            mutant_id: i32,
            out_ptr: *mut u8,
            out_cap: i32,
        ) -> i32;
        fn pit_emit_schemata_src(
            src_ptr: *const u8,
            src_len: i32,
            id_ptr: *const u8,
            id_len: i32,
            out_ptr: *mut u8,
            out_cap: i32,
            out_emitted_ptr: *mut i32,
        ) -> i32;
        fn pit_scan_diff_json(
            src_ptr: *const u8,
            src_len: i32,
            diff_ptr: *const u8,
            diff_len: i32,
            sfx_ptr: *const u8,
            sfx_len: i32,
            out_ptr: *mut u8,
            out_cap: i32,
        ) -> i32;
        fn pit_score_bps(killed: i32, timeout: i32, survived: i32) -> i32;
        fn pit_version_str(out_ptr: *mut u8, out_cap: i32) -> i32;
        fn pit_count_equivalents(src_ptr: *const u8, src_len: i32) -> i32;
        fn pit_equivalents_json(
            src_ptr: *const u8,
            src_len: i32,
            out_ptr: *mut u8,
            out_cap: i32,
        ) -> i32;
        fn pit_instrument_cov(
            src_ptr: *const u8,
            src_len: i32,
            probe_ptr: *const u8,
            probe_len: i32,
            out_ptr: *mut u8,
            out_cap: i32,
        ) -> i32;
        fn pit_diff_reports_json(
            prev_ptr: *const u8,
            prev_len: i32,
            curr_ptr: *const u8,
            curr_len: i32,
            out_ptr: *mut u8,
            out_cap: i32,
        ) -> i32;
        fn pit_shard_count(
            src_ptr: *const u8,
            src_len: i32,
            shard_idx: i32,
            shard_total: i32,
        ) -> i32;
    }

    #[inline]
    pub(super) fn abi_version() -> i32 {
        // SAFETY: Pure constant getter with no pointer arguments or global mutation.
        unsafe { pit_abi_version() }
    }

    #[inline]
    pub(super) fn count_mutants(src: &[u8], src_len: i32) -> i32 {
        // SAFETY: `src.as_ptr()` is non-null and valid for `src_len` bytes (checked by caller).
        unsafe { pit_count_mutants(src.as_ptr(), src_len) }
    }

    #[inline]
    pub(super) fn scan_json(src: &[u8], src_len: i32, out: &mut [u8], out_cap: i32) -> i32 {
        // SAFETY: Both slices are non-null and valid for their checked byte lengths.
        unsafe { pit_scan_json(src.as_ptr(), src_len, out.as_mut_ptr(), out_cap) }
    }

    #[inline]
    pub(super) fn apply_mutant_at(
        src: &[u8],
        src_len: i32,
        mutant_id: i32,
        out: &mut [u8],
        out_cap: i32,
    ) -> i32 {
        // SAFETY: Both slices are non-null and valid for their checked byte lengths.
        unsafe { pit_apply_mutant_at(src.as_ptr(), src_len, mutant_id, out.as_mut_ptr(), out_cap) }
    }

    #[inline]
    pub(super) fn emit_schemata_src(
        src: &[u8],
        src_len: i32,
        id_expr: &[u8],
        id_len: i32,
        out: &mut [u8],
        out_cap: i32,
        emitted: &mut i32,
    ) -> i32 {
        // SAFETY: All slices and `emitted` are non-null, disjoint, and valid for their lengths.
        unsafe {
            pit_emit_schemata_src(
                src.as_ptr(),
                src_len,
                id_expr.as_ptr(),
                id_len,
                out.as_mut_ptr(),
                out_cap,
                emitted as *mut i32,
            )
        }
    }

    #[inline]
    pub(super) fn scan_diff_json(
        src: &[u8],
        src_len: i32,
        diff: &[u8],
        diff_len: i32,
        sfx: Option<&[u8]>,
        sfx_len: i32,
        out: &mut [u8],
        out_cap: i32,
    ) -> i32 {
        let sfx_ptr = match sfx {
            Some(bytes) if !bytes.is_empty() => bytes.as_ptr(),
            _ => core::ptr::null(),
        };
        // SAFETY: Non-null checked pointers for src/diff/out; sfx_ptr is NULL only when sfx_len == 0.
        unsafe {
            pit_scan_diff_json(
                src.as_ptr(),
                src_len,
                diff.as_ptr(),
                diff_len,
                sfx_ptr,
                sfx_len,
                out.as_mut_ptr(),
                out_cap,
            )
        }
    }

    #[inline]
    pub(super) fn score_bps(killed: i32, timeout: i32, survived: i32) -> i32 {
        // SAFETY: Pure integer arithmetic with no pointers or side effects.
        unsafe { pit_score_bps(killed, timeout, survived) }
    }

    #[inline]
    pub(super) fn version_str(out: &mut [u8], out_cap: i32) -> i32 {
        // SAFETY: `out.as_mut_ptr()` is non-null and valid for `out_cap` bytes.
        unsafe { pit_version_str(out.as_mut_ptr(), out_cap) }
    }

    #[inline]
    pub(super) fn count_equivalents(src: &[u8], src_len: i32) -> i32 {
        // SAFETY: `src.as_ptr()` is non-null and valid for `src_len` bytes.
        unsafe { pit_count_equivalents(src.as_ptr(), src_len) }
    }

    #[inline]
    pub(super) fn equivalents_json(
        src: &[u8],
        src_len: i32,
        out: &mut [u8],
        out_cap: i32,
    ) -> i32 {
        // SAFETY: Both slices are non-null and valid for their checked byte lengths.
        unsafe { pit_equivalents_json(src.as_ptr(), src_len, out.as_mut_ptr(), out_cap) }
    }

    #[inline]
    pub(super) fn instrument_cov(
        src: &[u8],
        src_len: i32,
        probe: &[u8],
        probe_len: i32,
        out: &mut [u8],
        out_cap: i32,
    ) -> i32 {
        // SAFETY: All slices are non-null and valid for their checked byte lengths.
        unsafe {
            pit_instrument_cov(
                src.as_ptr(),
                src_len,
                probe.as_ptr(),
                probe_len,
                out.as_mut_ptr(),
                out_cap,
            )
        }
    }

    #[inline]
    pub(super) fn diff_reports_json(
        prev: &[u8],
        prev_len: i32,
        curr: &[u8],
        curr_len: i32,
        out: &mut [u8],
        out_cap: i32,
    ) -> i32 {
        // SAFETY: All slices are non-null and valid for their checked byte lengths.
        unsafe {
            pit_diff_reports_json(
                prev.as_ptr(),
                prev_len,
                curr.as_ptr(),
                curr_len,
                out.as_mut_ptr(),
                out_cap,
            )
        }
    }

    #[inline]
    pub(super) fn shard_count(
        src: &[u8],
        src_len: i32,
        shard_idx: i32,
        shard_total: i32,
    ) -> i32 {
        // SAFETY: `src.as_ptr()` is non-null and valid for `src_len` bytes.
        unsafe { pit_shard_count(src.as_ptr(), src_len, shard_idx, shard_total) }
    }
}

fn check_len(len: usize, max: usize) -> Result<i32, PitError> {
    if len > max {
        return Err(PitError::InputTooLarge { len, max });
    }
    i32::try_from(len).map_err(|_| PitError::InputTooLarge { len, max })
}

fn rc_to_usize(rc: i32, cap: usize) -> Result<usize, PitError> {
    if rc < 0 {
        return Err(PitError::from_code(rc));
    }
    let n = usize::try_from(rc).map_err(|_| PitError::Internal)?;
    if n > cap {
        return Err(PitError::Internal);
    }
    Ok(n)
}

fn run_growing<T, F>(initial_cap: usize, mut f: F) -> Result<(String, T), PitError>
where
    F: FnMut(&mut [u8]) -> Result<(usize, T), PitError>,
{
    let mut cap = initial_cap.clamp(256, MAX_OUT_BYTES);
    loop {
        let mut buf = vec![0u8; cap];
        match f(&mut buf) {
            Ok((written, meta)) => {
                buf.truncate(written);
                let text = String::from_utf8(buf).map_err(|_| PitError::InvalidUtf8)?;
                return Ok((text, meta));
            }
            Err(PitError::BufTooSmall) if cap < MAX_OUT_BYTES => {
                cap = cap.saturating_mul(2).min(MAX_OUT_BYTES);
            }
            Err(err) => return Err(err),
        }
    }
}

/// Returns the linked C-ABI version (`3`).
pub fn abi_version() -> i32 {
    ffi::abi_version()
}

/// Writes the library semantic version (`"2.0.0"`, no NUL) into `out`.
pub fn version_str_into(out: &mut [u8]) -> Result<usize, PitError> {
    let out_cap = check_len(out.len(), MAX_OUT_BYTES)?;
    let rc = ffi::version_str(out, out_cap);
    rc_to_usize(rc, out.len())
}

/// Returns the library semantic version (`"2.0.0"`).
pub fn version_str() -> Result<String, PitError> {
    let mut buf = [0u8; 32];
    let n = version_str_into(&mut buf)?;
    String::from_utf8(buf[..n].to_vec()).map_err(|_| PitError::InvalidUtf8)
}

/// Counts all discovered mutation sites in `src`.
pub fn count_mutants(src: &str) -> Result<usize, PitError> {
    let bytes = src.as_bytes();
    let src_len = check_len(bytes.len(), MAX_SRC_BYTES)?;
    let rc = ffi::count_mutants(bytes, src_len);
    if rc < 0 {
        return Err(PitError::from_code(rc));
    }
    usize::try_from(rc).map_err(|_| PitError::Internal)
}

/// Scans `src` into a caller-provided reusable buffer, returning written byte length.
pub fn scan_json_into(src: &str, out: &mut [u8]) -> Result<usize, PitError> {
    let src_bytes = src.as_bytes();
    let src_len = check_len(src_bytes.len(), MAX_SRC_BYTES)?;
    let out_cap = check_len(out.len(), MAX_OUT_BYTES)?;
    let rc = ffi::scan_json(src_bytes, src_len, out, out_cap);
    rc_to_usize(rc, out.len())
}

/// Scans `src` and returns deterministic UTF-8 JSON report.
pub fn scan_json(src: &str) -> Result<String, PitError> {
    let initial = src.len().saturating_mul(8).max(4096);
    let (json, ()) = run_growing(initial, |buf| {
        let n = scan_json_into(src, buf)?;
        Ok((n, ()))
    })?;
    Ok(json)
}

/// Applies 1-based `mutant_id` into `out`, returning written byte length.
pub fn apply_mutant_into(src: &str, mutant_id: i32, out: &mut [u8]) -> Result<usize, PitError> {
    let src_bytes = src.as_bytes();
    let src_len = check_len(src_bytes.len(), MAX_SRC_BYTES)?;
    let out_cap = check_len(out.len(), MAX_OUT_BYTES)?;
    let rc = ffi::apply_mutant_at(src_bytes, src_len, mutant_id, out, out_cap);
    rc_to_usize(rc, out.len())
}

/// Applies 1-based `mutant_id` to `src` and returns the mutated Alien source.
pub fn apply_mutant_at(src: &str, mutant_id: i32) -> Result<String, PitError> {
    let initial = src.len().saturating_add(1024).max(4096);
    let (patched, ()) = run_growing(initial, |buf| {
        let n = apply_mutant_into(src, mutant_id, buf)?;
        Ok((n, ()))
    })?;
    Ok(patched)
}

/// Emits 1-compile Mutant Schemata source into `out`, returning `(written_bytes, emitted_count)`.
pub fn emit_schemata_into(
    src: &str,
    id_expr: &str,
    out: &mut [u8],
) -> Result<(usize, i32), PitError> {
    let src_bytes = src.as_bytes();
    let id_bytes = id_expr.as_bytes();
    if id_bytes.is_empty() || id_bytes.len() > MAX_ID_EXPR_BYTES {
        return Err(PitError::InvalidArg);
    }
    let src_len = check_len(src_bytes.len(), MAX_SRC_BYTES)?;
    let id_len = check_len(id_bytes.len(), MAX_ID_EXPR_BYTES)?;
    let out_cap = check_len(out.len(), MAX_OUT_BYTES)?;
    let mut emitted = 0i32;
    let rc = ffi::emit_schemata_src(src_bytes, src_len, id_bytes, id_len, out, out_cap, &mut emitted);
    let written = rc_to_usize(rc, out.len())?;
    Ok((written, emitted))
}

/// Emits 1-compile Mutant Schemata source wrapping eligible mutants with `(if (fx= <id_expr> <id>) <mut> <orig>)`.
pub fn emit_schemata_src(src: &str, id_expr: &str) -> Result<SchemataOutput, PitError> {
    let initial = src.len().saturating_mul(4).max(4096);
    let (source, emitted) = run_growing(initial, |buf| emit_schemata_into(src, id_expr, buf))?;
    Ok(SchemataOutput { source, emitted })
}

/// Scans `src` filtered to lines added/modified in unified `diff` into `out`, returning written bytes.
///
/// Passing `target_suffix: None` (or `Some("")`) matches all files in the diff.
pub fn scan_diff_json_into(
    src: &str,
    diff: &str,
    target_suffix: Option<&str>,
    out: &mut [u8],
) -> Result<usize, PitError> {
    let src_bytes = src.as_bytes();
    let diff_bytes = diff.as_bytes();
    let src_len = check_len(src_bytes.len(), MAX_SRC_BYTES)?;
    let diff_len = check_len(diff_bytes.len(), MAX_SRC_BYTES)?;
    let out_cap = check_len(out.len(), MAX_OUT_BYTES)?;

    let (sfx_slice, sfx_len) = match target_suffix {
        Some(sfx) if !sfx.is_empty() => {
            let b = sfx.as_bytes();
            if b.len() > MAX_SUFFIX_BYTES {
                return Err(PitError::InvalidArg);
            }
            (Some(b), check_len(b.len(), MAX_SUFFIX_BYTES)?)
        }
        _ => (None, 0),
    };

    let rc = ffi::scan_diff_json(
        src_bytes, src_len, diff_bytes, diff_len, sfx_slice, sfx_len, out, out_cap,
    );
    rc_to_usize(rc, out.len())
}

/// Scans `src` filtered to lines added/modified in unified `diff` matching `target_suffix`.
pub fn scan_diff_json(
    src: &str,
    diff: &str,
    target_suffix: Option<&str>,
) -> Result<String, PitError> {
    let initial = src.len().saturating_mul(8).max(4096);
    let (json, ()) = run_growing(initial, |buf| {
        let n = scan_diff_json_into(src, diff, target_suffix, buf)?;
        Ok((n, ()))
    })?;
    Ok(json)
}

/// Computes PITest mutation score in basis points (`0..=10000`; `timeout` counts as killed).
pub fn score_bps(killed: i32, timeout: i32, survived: i32) -> Result<i32, PitError> {
    let rc = ffi::score_bps(killed, timeout, survived);
    if rc < 0 {
        return Err(PitError::from_code(rc));
    }
    Ok(rc)
}

/// Counts provably equivalent mutants in `src`.
pub fn count_equivalents(src: &str) -> Result<usize, PitError> {
    let bytes = src.as_bytes();
    let src_len = check_len(bytes.len(), MAX_SRC_BYTES)?;
    let rc = ffi::count_equivalents(bytes, src_len);
    if rc < 0 {
        return Err(PitError::from_code(rc));
    }
    usize::try_from(rc).map_err(|_| PitError::Internal)
}

/// Writes deterministic JSON of pruned equivalent mutants from `src` into `out`.
pub fn equivalents_json_into(src: &str, out: &mut [u8]) -> Result<usize, PitError> {
    let src_bytes = src.as_bytes();
    let src_len = check_len(src_bytes.len(), MAX_SRC_BYTES)?;
    let out_cap = check_len(out.len(), MAX_OUT_BYTES)?;
    let rc = ffi::equivalents_json(src_bytes, src_len, out, out_cap);
    rc_to_usize(rc, out.len())
}

/// Prunes provably equivalent mutants from `src` and returns deterministic JSON with reasons.
pub fn equivalents_json(src: &str) -> Result<String, PitError> {
    let initial = src.len().saturating_mul(4).max(1024);
    let (json, ()) = run_growing(initial, |buf| {
        let n = equivalents_json_into(src, buf)?;
        Ok((n, ()))
    })?;
    Ok(json)
}

/// Instruments executable `def`/`def-` bodies in `src` with coverage probe calls into `out`.
pub fn instrument_cov_into(src: &str, probe_fn: &str, out: &mut [u8]) -> Result<usize, PitError> {
    let src_bytes = src.as_bytes();
    let probe_bytes = probe_fn.as_bytes();
    if probe_bytes.is_empty() || probe_bytes.len() > MAX_PROBE_FN_BYTES {
        return Err(PitError::InvalidArg);
    }
    let src_len = check_len(src_bytes.len(), MAX_SRC_BYTES)?;
    let probe_len = check_len(probe_bytes.len(), MAX_PROBE_FN_BYTES)?;
    let out_cap = check_len(out.len(), MAX_OUT_BYTES)?;
    let rc = ffi::instrument_cov(src_bytes, src_len, probe_bytes, probe_len, out, out_cap);
    rc_to_usize(rc, out.len())
}

/// Instruments executable `def`/`def-` bodies in `src` with `(<probe_fn> <fn-id>)`.
pub fn instrument_cov(src: &str, probe_fn: &str) -> Result<String, PitError> {
    let initial = src.len().saturating_add(2048).max(4096);
    let (inst, ()) = run_growing(initial, |buf| {
        let n = instrument_cov_into(src, probe_fn, buf)?;
        Ok((n, ()))
    })?;
    Ok(inst)
}

/// Compares two JSON v2/v3 mutation reports into `out` (fail-closed `valid=false, regressed=true`).
pub fn diff_reports_json_into(
    prev_json: &str,
    curr_json: &str,
    out: &mut [u8],
) -> Result<usize, PitError> {
    let prev_bytes = prev_json.as_bytes();
    let curr_bytes = curr_json.as_bytes();
    let prev_len = check_len(prev_bytes.len(), MAX_SRC_BYTES)?;
    let curr_len = check_len(curr_bytes.len(), MAX_SRC_BYTES)?;
    let out_cap = check_len(out.len(), MAX_OUT_BYTES)?;
    let rc = ffi::diff_reports_json(prev_bytes, prev_len, curr_bytes, curr_len, out, out_cap);
    rc_to_usize(rc, out.len())
}

/// Compares two JSON v2/v3 mutation reports and returns regression-diff JSON.
pub fn diff_reports_json(prev_json: &str, curr_json: &str) -> Result<String, PitError> {
    let (json, ()) = run_growing(1024, |buf| {
        let n = diff_reports_json_into(prev_json, curr_json, buf)?;
        Ok((n, ()))
    })?;
    Ok(json)
}

/// Counts mutants assigned to round-robin shard `[shard_idx, shard_total)` for `src`.
pub fn shard_count(src: &str, shard_idx: i32, shard_total: i32) -> Result<usize, PitError> {
    let bytes = src.as_bytes();
    let src_len = check_len(bytes.len(), MAX_SRC_BYTES)?;
    let rc = ffi::shard_count(bytes, src_len, shard_idx, shard_total);
    if rc < 0 {
        return Err(PitError::from_code(rc));
    }
    usize::try_from(rc).map_err(|_| PitError::Internal)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = "\
;; comment (fx+ 1 2)
(module sample
  (export bounded)
  (def bounded ((x i64) (n i64)) -> bool
    (if (and (fx>= x 0) (fx< x n)) t nil)))
";

    #[test]
    fn test_abi_version() {
        assert_eq!(abi_version(), ABI_VERSION);
        assert_eq!(version_str().as_deref(), Ok("2.0.0"));
        let mut exact = [0u8; 5];
        assert_eq!(version_str_into(&mut exact), Ok(5));
        assert_eq!(&exact, b"2.0.0");
        let mut short = [0u8; 4];
        assert_eq!(version_str_into(&mut short), Err(PitError::BufTooSmall));
    }

    #[test]
    fn test_equivalents_v3() {
        let pos = "(def eqp ((x i64)) -> i64 (fx+ (fx* (fxshl x 0) 1) 0))\n";
        let cnt = count_equivalents(pos).expect("count_equivalents");
        assert!(cnt >= 3, "expected >= 3 equivalents, got {cnt}");
        let json = equivalents_json(pos).expect("equivalents_json");
        assert!(json.contains(&format!("\"total\":{cnt}")), "json={json}");
        assert!(json.contains("\"reason\":\"identity-add-sub-zero\""));
        assert!(json.contains("\"reason\":\"identity-mul-div-one\""));
        assert!(json.contains("\"reason\":\"noop-shift-zero\""));

        let mut short = vec![0u8; json.len() - 1];
        assert_eq!(equivalents_json_into(pos, &mut short), Err(PitError::BufTooSmall));

        let neg = "(def eqn ((x i64)) -> i64 (fx+ 0 x))\n";
        assert_eq!(count_equivalents(neg), Ok(0));
        assert_eq!(
            equivalents_json(neg).as_deref(),
            Ok("{\"total\":0,\"equivalents\":[]}")
        );
    }

    #[test]
    fn test_instrument_cov_v3() {
        let src = "(def c1 ((x i64)) -> i64\n  \"doc\"\n  (fx+ x 1))\n(def- c2 ((y i64)) -> i64\n  (fx* y 2))\n";
        let inst = instrument_cov(src, "cov-hit").expect("instrument_cov");
        assert_eq!(inst.lines().count(), src.lines().count());
        assert!(inst.contains("(let ((_pit_cov (cov-hit 0)))"));
        assert!(inst.contains("(let ((_pit_cov (cov-hit 1)))"));

        let mut short = vec![0u8; inst.len() - 1];
        assert_eq!(
            instrument_cov_into(src, "cov-hit", &mut short),
            Err(PitError::BufTooSmall)
        );
        assert_eq!(instrument_cov(src, ""), Err(PitError::InvalidArg));
        let long_probe = "p".repeat(MAX_PROBE_FN_BYTES + 1);
        assert_eq!(instrument_cov(src, &long_probe), Err(PitError::InvalidArg));
    }

    #[test]
    fn test_diff_reports_and_shard_count_v3() {
        let good = r#"{"score_bps":8000,"survived":1,"killed":4,"total":5,"survived_mutants":[{"fn":"f","line":10,"kind":"boundary"}]}"#;
        let bad = r#"{"score_bps":6000,"survived":2,"killed":3,"total":5,"survived_mutants":[{"fn":"f","line":10,"kind":"boundary"},{"fn":"g","line":20,"kind":"arith"}]}"#;
        let regr = diff_reports_json(good, bad).expect("diff regression");
        assert!(regr.contains("\"valid\":true"));
        assert!(regr.contains("\"score_delta_bps\":-2000"));
        assert!(regr.contains("\"new_survivors_count\":1"));
        assert!(regr.contains("\"regressed\":true"));

        let impr = diff_reports_json(bad, good).expect("diff improvement");
        assert!(impr.contains("\"score_delta_bps\":2000"));
        assert!(impr.contains("\"fixed_survivors_count\":1"));
        assert!(impr.contains("\"regressed\":false"));

        let fail_closed = diff_reports_json("not-json", good).expect("diff malformed");
        assert!(fail_closed.contains("\"valid\":false"));
        assert!(fail_closed.contains("\"regressed\":true"));

        let cnt = count_mutants(SAMPLE).expect("count_mutants");
        for total in [1, 3, 4, i32::try_from(cnt).unwrap() + 2] {
            let mut sum = 0usize;
            for idx in 0..total {
                sum += shard_count(SAMPLE, idx, total).expect("shard_count");
            }
            assert_eq!(sum, cnt);
        }
        assert_eq!(shard_count(SAMPLE, 0, 0), Err(PitError::InvalidArg));
        assert_eq!(shard_count(SAMPLE, -1, 3), Err(PitError::InvalidArg));
        assert_eq!(shard_count(SAMPLE, 3, 3), Err(PitError::InvalidArg));
        assert_eq!(shard_count("", 0, 4), Ok(0));
        assert_eq!(shard_count("", 0, 0), Err(PitError::InvalidArg));
    }

    #[test]
    fn test_count_and_scan_json() {
        let cnt = count_mutants(SAMPLE).expect("count_mutants");
        assert!(cnt >= 7, "expected >= 7 mutants, got {cnt}");

        let json = scan_json(SAMPLE).expect("scan_json");
        let expected_total = format!("\"total\":{cnt}");
        assert!(json.contains(&expected_total), "json missing {expected_total}: {json}");
        assert!(json.contains("\"mutants\":["), "json missing mutants array");

        // Exact buffer boundary tests via scan_json_into.
        let mut exact = vec![0u8; json.len()];
        assert_eq!(scan_json_into(SAMPLE, &mut exact), Ok(json.len()));
        assert_eq!(exact, json.as_bytes());

        let mut short = vec![0u8; json.len() - 1];
        assert_eq!(scan_json_into(SAMPLE, &mut short), Err(PitError::BufTooSmall));
        assert_eq!(scan_json_into(SAMPLE, &mut []), Err(PitError::BufTooSmall));

        assert_eq!(count_mutants(""), Ok(0));
        assert_eq!(scan_json("").as_deref(), Ok("{\"total\":0,\"mutants\":[]}"));
    }

    #[test]
    fn test_scan_diff_json_and_suffix_non_collision() {
        let cnt = count_mutants(SAMPLE).expect("count_mutants");
        let diff_match = "\
--- a/lib/sample.aln
+++ b/lib/sample.aln
@@ -5 +5 @@
+    (if (and (fx>= x 0) (fx< x n)) t nil)))
";
        let diff_collision = "\
--- a/lib/bar_sample.aln
+++ b/lib/bar_sample.aln
@@ -5 +5 @@
+    (if (and (fx>= x 0) (fx< x n)) t nil)))
";

        let matched = scan_diff_json(SAMPLE, diff_match, Some("sample.aln")).expect("diff match");
        assert!(matched.contains(&format!("\"total\":{cnt}")), "matched={matched}");

        let matched_all = scan_diff_json(SAMPLE, diff_match, None).expect("diff None suffix");
        assert_eq!(matched_all, matched);

        let matched_empty = scan_diff_json(SAMPLE, diff_match, Some("")).expect("diff empty suffix");
        assert_eq!(matched_empty, matched);

        let collided =
            scan_diff_json(SAMPLE, diff_collision, Some("sample.aln")).expect("diff collision");
        assert!(collided.contains("\"total\":0"), "suffix collision occurred: {collided}");

        let untouched =
            scan_diff_json(SAMPLE, diff_match, Some("other.aln")).expect("diff untouched");
        assert!(untouched.contains("\"total\":0"), "untouched={untouched}");
    }

    #[test]
    fn test_apply_mutant_at_and_bounds() {
        let cnt = count_mutants(SAMPLE).expect("count_mutants");
        let patched = apply_mutant_at(SAMPLE, 1).expect("apply mutant 1");
        assert_ne!(patched, SAMPLE);

        let mut short = vec![0u8; patched.len() - 1];
        assert_eq!(
            apply_mutant_into(SAMPLE, 1, &mut short),
            Err(PitError::BufTooSmall)
        );
        assert_eq!(apply_mutant_at(SAMPLE, 0), Err(PitError::OutOfRange));
        assert_eq!(apply_mutant_at(SAMPLE, -1), Err(PitError::OutOfRange));
        assert_eq!(
            apply_mutant_at(SAMPLE, i32::try_from(cnt).unwrap() + 1),
            Err(PitError::OutOfRange)
        );
    }

    #[test]
    fn test_emit_schemata_src() {
        let out = emit_schemata_src(SAMPLE, "(pit-active-id)").expect("emit_schemata_src");
        assert!(out.emitted >= 4, "expected >= 4 wrapped sites, got {}", out.emitted);
        assert!(out.source.contains("(fx= (pit-active-id)"));
        assert!(out.source.contains("(or (fx>= x 0)"));

        let mut empty_buf = [];
        assert_eq!(emit_schemata_into("", "(pit-active-id)", &mut empty_buf), Ok((0, 0)));
    }

    #[test]
    fn test_score_bps() {
        assert_eq!(score_bps(0, 0, 0), Ok(10000));
        assert_eq!(score_bps(7, 1, 2), Ok(8000));
        assert_eq!(score_bps(20, 1, 3), Ok(8750));
        assert_eq!(score_bps(-1, 0, 0), Err(PitError::InvalidArg));
        assert_eq!(score_bps(0, -1, 0), Err(PitError::InvalidArg));
        assert_eq!(score_bps(0, 0, -1), Err(PitError::InvalidArg));
    }

    #[test]
    fn test_error_guards() {
        assert_eq!(emit_schemata_src(SAMPLE, ""), Err(PitError::InvalidArg));
        let long_id = "x".repeat(MAX_ID_EXPR_BYTES + 1);
        assert_eq!(emit_schemata_src(SAMPLE, &long_id), Err(PitError::InvalidArg));

        let long_sfx = "a".repeat(MAX_SUFFIX_BYTES + 1);
        assert_eq!(
            scan_diff_json(SAMPLE, "", Some(&long_sfx)),
            Err(PitError::InvalidArg)
        );

        let over_src = "a".repeat(MAX_SRC_BYTES + 1);
        assert_eq!(
            count_mutants(&over_src),
            Err(PitError::InputTooLarge {
                len: MAX_SRC_BYTES + 1,
                max: MAX_SRC_BYTES,
            })
        );
    }
}
