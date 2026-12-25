//! Puts the picture, the version and the manifest (no administrator, sharp on every screen) into the program. No extra packages: windres on Linux, rc.exe from the Windows SDK on Windows.
use std::{env, path::PathBuf, process::Command};
fn main() {
    for f in ["app.rc", "app.manifest", "jarvis.ico"] { println!("cargo:rerun-if-changed={f}"); }
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") { return }
    let out = PathBuf::from(env::var("OUT_DIR").unwrap()); let msvc = env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc"); let file = out.join(if msvc { "app.res" } else { "app.o" });
    let ok = if msvc { Command::new(rc()).args(["/nologo", "/fo"]).arg(&file).arg("app.rc").status() } else { Command::new(env::var("WINDRES").unwrap_or("x86_64-w64-mingw32-windres".into())).args(["app.rc", "-O", "coff", "-o"]).arg(&file).status() };
    assert!(ok.expect("windres or rc.exe is needed").success(), "app.rc could not be compiled"); println!("cargo:rustc-link-arg-bins={}", file.display());
    if msvc { println!("cargo:rustc-link-arg-bins=/MANIFEST:NO"); } else { println!("cargo:rustc-link-arg-bins=-Wl,--no-insert-timestamp"); } // the same source gives the same file
}
fn rc() -> PathBuf {
    let kits = PathBuf::from(r"C:\Program Files (x86)\Windows Kits\10\bin"); let mut v: Vec<PathBuf> = std::fs::read_dir(&kits).into_iter().flatten().flatten().map(|d| d.path().join(r"x64\rc.exe")).filter(|p| p.exists()).collect(); v.sort(); v.pop().unwrap_or("rc.exe".into())
}
