//! The watcher: a second, tiny process (jarvis-hands.exe --watch <pid> <hook thread> <tag>). It sees the owner's own mouse and
//! keyboard, tells the hands to pause or stop, and ends them when they do not obey. The hands refuse to move without its heartbeat.
use crate::{input, state::*};
use serde_json::json;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU32, AtomicU64, Ordering::*};
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub const M_PAUSE: u32 = WM_APP + 1; pub const M_STOP: u32 = WM_APP + 2; pub const M_BEAT: u32 = WM_APP + 3;
static TID: AtomicU32 = AtomicU32::new(0);
static STOP_AT: AtomicU64 = AtomicU64::new(0); // when we told the hands to halt, ms; 0 = nothing pending
static PATIENCE: AtomicU64 = AtomicU64::new(0);
static TOLD: AtomicU64 = AtomicU64::new(0); static STOPPING: AtomicBool = AtomicBool::new(false);
static ACT: AtomicIsize = AtomicIsize::new(0);

fn name(pid: u32) -> HSTRING { HSTRING::from(format!("Local\\JarvisActing-{pid}")) }
fn is_set(h: isize) -> bool { unsafe { WaitForSingleObject(HANDLE(h as _), 0) == WAIT_OBJECT_0 } }
/// Hands side: a flag the watcher can read even when this process hangs.
pub fn open_flag() { unsafe { if let Ok(h) = CreateEventW(None, true, false, &name(std::process::id())) { ACT.store(h.0 as isize, SeqCst); } } }
pub fn acting(on: bool) { ACTING.store(on, SeqCst); let h = ACT.load(SeqCst); if h != 0 { unsafe { let _ = if on { SetEvent(HANDLE(h as _)) } else { ResetEvent(HANDLE(h as _)) }; } } }

/// Watcher side. Called from the hook, so it only posts a message and notes the time. Between two messages of a task the hands must hear of it too; 20 times a second is enough.
pub fn tell(stop: bool) {
    let h = ACT.load(Relaxed); let busy = h != 0 && is_set(h); let t = now_ms() + 1; if !busy && !stop && t - TOLD.load(Relaxed) < 50 { return } TOLD.store(t, Relaxed); if stop { STOPPING.store(true, SeqCst) }
    unsafe { let _ = PostThreadMessageW(TID.load(Relaxed), if stop { M_STOP } else { M_PAUSE }, WPARAM(0), LPARAM(0)); }
    if busy { PATIENCE.store(if stop { 250 } else { 1500 }, SeqCst); let _ = STOP_AT.compare_exchange(0, now_ms().max(1), SeqCst, SeqCst); }
}
/// What counts as the owner's input. The hands and the watcher must agree on it.
pub fn config(m: &serde_json::Value) {
    if let Some(x) = m["slop"].as_i64() { SLOP.store(x as i32, SeqCst) } if let Some(x) = m["ignore_foreign"].as_bool() { IGNORE_FOREIGN.store(x, SeqCst) } if let Some(x) = m["talk_key"].as_str() { TALK_VK.store(input::vk(x).unwrap_or(0) as u32, SeqCst) }
}
pub fn run(pid: u32, tid: u32, tag: usize) -> ! {
    WATCHER.store(true, SeqCst); TID.store(tid, SeqCst); TAG.store(tag, SeqCst); start_writer();
    let bye = |why: &str| -> ! { event(json!({"ev":"watcher_gone","why":why})); std::thread::sleep(std::time::Duration::from_millis(20)); std::process::exit(0) };
    let Ok(p) = (unsafe { OpenProcess(PROCESS_SYNCHRONIZE | PROCESS_TERMINATE, false, pid) }) else { bye("no hands") };
    if let Ok(h) = unsafe { OpenEventW(SYNCHRONIZATION_SYNCHRONIZE, false, &name(pid)) } { ACT.store(h.0 as isize, SeqCst) } else { bye("no flag") }
    crate::hooks::start(); let t = now_ms(); while !HOOK_OK.load(SeqCst) { if now_ms() - t > 3000 { bye("no hook") } std::thread::sleep(std::time::Duration::from_millis(2)) }
    // Node closes our stdin when it leaves.
    // Until then it only tells us what the hands were told to overlook.
    std::thread::spawn(|| { let mut l = String::new(); while std::io::stdin().read_line(&mut l).is_ok_and(|n| n > 0) { if let Ok(m) = serde_json::from_str(&l) { config(&m) } l.clear() } std::process::exit(0) });
    send(json!({"ev":"watching","pid":std::process::id()}));
    let (mut n, mut was) = (0u32, false);
    loop { unsafe {
        if WaitForSingleObject(p, 25) == WAIT_OBJECT_0 { if was { input::recover() } bye("hands left") }
        let busy = is_set(ACT.load(SeqCst)); was = busy;
        // The hook must still get events; Windows drops slow ones silently. While the hands act, their own input must pass through us.
        n += 1; if n % 8 == 0 { if n % 80 == 0 { crate::hooks::rehook(); let t = now_ms(); while !HOOK_OK.load(SeqCst) && now_ms() - t < 500 { std::thread::sleep(std::time::Duration::from_millis(1)) } }
            if HOOK_OK.load(SeqCst) { let _ = PostThreadMessageW(tid, M_BEAT, WPARAM(0), LPARAM(0)); } }
        let at = STOP_AT.load(SeqCst); if at == 0 { continue }
        if !busy { STOP_AT.store(0, SeqCst); STOPPING.store(false, SeqCst); continue }
        if now_ms() - at > PATIENCE.load(SeqCst) { event(json!({"ev":"killed","why":"did not stop","stop":STOPPING.load(SeqCst)})); let _ = TerminateProcess(p, 9); input::recover(); bye("killed the hands") }
    } }
}
