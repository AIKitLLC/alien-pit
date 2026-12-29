use std::env;
use std::path::PathBuf;

fn main() {
    println!("cargo:rerun-if-env-changed=ALIEN_PIT_LIB_DIR");

    let lib_dir = match env::var_os("ALIEN_PIT_LIB_DIR") {
        Some(dir) => PathBuf::from(dir),
        None => {
            let manifest_dir =
                PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR unset"));
            manifest_dir.join("../../build")
        }
    };

    let lib_dir = lib_dir.canonicalize().unwrap_or_else(|err| {
        panic!(
            "Failed to resolve ALIEN_PIT_LIB_DIR ({}): {err}. Build libpit.a with `make build/libpit.a` or set ALIEN_PIT_LIB_DIR.",
            lib_dir.display()
        )
    });

    let static_lib = lib_dir.join("libpit.a");
    if !static_lib.is_file() {
        panic!(
            "Missing {} — build it with `make build/libpit.a` or set ALIEN_PIT_LIB_DIR.",
            static_lib.display()
        );
    }

    // Copy libpit.a into OUT_DIR so linkers never prefer a sibling libpit.dylib/.so.
    let out_dir = PathBuf::from(env::var_os("OUT_DIR").expect("OUT_DIR unset"));
    let staged_lib = out_dir.join("libpit.a");
    std::fs::copy(&static_lib, &staged_lib).unwrap_or_else(|err| {
        panic!(
            "Failed to stage {} -> {}: {err}",
            static_lib.display(),
            staged_lib.display()
        )
    });

    println!("cargo:rerun-if-changed={}", static_lib.display());
    println!("cargo:rustc-link-search=native={}", out_dir.display());
    println!("cargo:rustc-link-lib=static=pit");
    println!("cargo:rustc-link-lib=m");
}
