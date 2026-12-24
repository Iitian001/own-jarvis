# jarvis-hands
On the laptop, in this folder, with Node 22.18 or newer: `node selftest.ts` (add `--all` to also open and close a Settings page). Takes about 20 seconds; do not touch the mouse meanwhile. It clicks only in its own practice window and saves `selftest-result.json`.
Build on Windows: `cargo build --release --manifest-path helper/Cargo.toml`. Build on Linux: add `--target x86_64-pc-windows-gnu` (needs mingw-w64).
`client.ts` is the Node side. `ci/windows.yml` runs the same test on GitHub's Windows machines.
