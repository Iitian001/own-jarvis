//! jarvis.exe: Jarvis as a program of its own. A window with the page of our server, an icon next to the clock, and a keeper that keeps the server running.
//!   jarvis.exe              open (a second start opens the window of the first)
//!   jarvis.exe --hidden     how Windows starts it: only the icon
//!   jarvis.exe --quit | --restart | --setup (Start menu entry) | --remove (takes it and "start with Windows" away)
#![windows_subsystem = "windows"]
#![allow(unsafe_op_in_unsafe_fn)]
mod conf; mod draw; mod glow; #[path = "../../windows-hands/src/keys.rs"] mod keys; mod keeper; mod live; mod net; mod pal; mod pic; mod real; mod setup; mod side; mod top; mod ui; mod web; mod work;
use std::time::{Duration, Instant};
use windows::{core::*, Win32::{Foundation::*, System::{Com::*, Threading::*}, UI::WindowsAndMessaging::*}};

fn main() { std::process::exit(go()) }
fn go() -> i32 { unsafe {
    let arg = std::env::args().nth(1).unwrap_or_default();
    // These would let another program put a debugger or another browser behind our window.
    for (k, _) in std::env::vars_os() { if k.to_string_lossy().to_uppercase().starts_with("WEBVIEW2_") { std::env::remove_var(k) } }
    if arg == "--top" { conf::SIDE.store(true, std::sync::atomic::Ordering::SeqCst) } let bad = conf::load(); let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED); std::panic::set_hook(Box::new(|p| { conf::log(&format!("crash: {p}")); /* half a bar (without its connection, say) is worse than none: side.rs starts a new one */ if conf::SIDE.load(std::sync::atomic::Ordering::SeqCst) { std::process::exit(3) } }));
    match arg.as_str() {
        "--setup" => return match setup::start_menu() { Ok(()) => 0, Err(e) => { conf::log(&format!("Start menu: {e}")); 1 } },
        "--remove" => { setup::remove(); return 0 }
        "--quit" => return quit(),
        // The bar and the glass display, started by side.rs. A program of its own: whatever happens there, this one goes on.
        "--top" => { if bad.is_err() { return 1 } return match top::run(std::env::args().nth(2).and_then(|p| p.parse().ok()).unwrap_or(0)) { Ok(()) => 0, Err(e) => { conf::log(&format!("bar: {e}")); 1 } } } _ => {}
    }
    if let Err(e) = bad { conf::log(&e); MessageBoxW(None, &HSTRING::from(e), w!("Jarvis"), MB_OK | MB_ICONWARNING | MB_SETFOREGROUND); return 1 }
    // One copy for one data folder. A second start only opens the window of the first, or waits when that one is just leaving.
    let name = lock_name(); let t = Instant::now(); let lock = loop {
        let h = CreateMutexW(None, false, &name); if let Ok(h) = h { if GetLastError() != ERROR_ALREADY_EXISTS { break h } let _ = CloseHandle(h); }
        if ask(match arg.as_str() { "--restart" => 3, "--hidden" => 0, _ => 1 }) == Some(1) { return 0 }
        if t.elapsed() > Duration::from_secs(40) { MessageBoxW(None, w!("Another Jarvis is running, but it does not answer. End \"Jarvis\" in Task Manager, then start it again."), w!("Jarvis"), MB_OK | MB_ICONWARNING | MB_SETFOREGROUND); return 1 } std::thread::sleep(Duration::from_millis(200));
    };
    let r = ui::run(arg == "--hidden"); if let Err(e) = &r { conf::log(&format!("window: {e}")) }
    // Leave nothing behind: the browser part of the window goes by itself, normally within a second.
    let pid = ui::browser_pid(); if pid != 0 { if let Ok(p) = OpenProcess(PROCESS_SYNCHRONIZE | PROCESS_TERMINATE, false, pid) { if keeper::path_of(pid).to_lowercase().ends_with("\\msedgewebview2.exe") && WaitForSingleObject(p, 6000) != WAIT_OBJECT_0 { conf::log("the window part did not leave, so it is ended"); let _ = TerminateProcess(p, 1); } let _ = CloseHandle(p); } }
    conf::log("closed"); let _ = CloseHandle(lock); r.is_err() as i32
} }
/// The window of the running copy with our data folder.
pub fn other() -> Option<HWND> { unsafe { let tag = HSTRING::from(conf::tag()); let mut h = None; loop { h = FindWindowExW(None, h, ui::CLASS, None).ok().filter(|h| !h.is_invalid()); match h { None => return None, Some(w) if !GetPropW(w, &tag).is_invalid() => return Some(w), _ => {} } } } }
pub fn ask(what: usize) -> Option<usize> { unsafe {
    let w = other()?; let mut pid = 0; GetWindowThreadProcessId(w, Some(&mut pid)); let _ = AllowSetForegroundWindow(pid); let mut out = 0usize;
    (SendMessageTimeoutW(w, ui::ask_msg(), WPARAM(what), LPARAM(0), SMTO_ABORTIFHUNG, 5000, Some(&mut out)).0 != 0).then_some(out)
} }
/// Asks the running copy to leave and waits until it is gone. 0 also when none runs.
/// Its lock is what counts, not its window: that one comes a moment after the start and goes a moment before the end.
fn quit() -> i32 { unsafe {
    let t = Instant::now(); loop { let Ok(h) = OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, false, &lock_name()) else { return 0 }; let _ = CloseHandle(h); if t.elapsed() > Duration::from_secs(45) { return 1 } ask(2); std::thread::sleep(Duration::from_millis(100)) }
} }
fn lock_name() -> HSTRING { HSTRING::from(format!("Local\\JarvisApp-{}", conf::tag())) }
