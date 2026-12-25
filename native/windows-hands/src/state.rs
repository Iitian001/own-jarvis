//! Shared state. Everything the hook thread touches is an atomic, so it can never block the owner's input.
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU32, AtomicU64, AtomicUsize, Ordering::*};
use std::sync::mpsc::{sync_channel, SyncSender};
use std::sync::{Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

pub static PAUSED: AtomicBool = AtomicBool::new(false); // owner touched something while we were acting
pub static STOPPED: AtomicBool = AtomicBool::new(false); // Esc twice; only a new task clears it
pub static TASK: AtomicBool = AtomicBool::new(false); // a task is running
pub static TASK_NO: AtomicU64 = AtomicU64::new(0); // number of the newest task; it only goes up
pub static RUNNING: AtomicU64 = AtomicU64::new(0); // number of the task whose steps the hands are doing right now, 0 = none
pub static PAUSE_ASKED: AtomicBool = AtomicBool::new(false); // paused by a button, not by a hand on the mouse: only "resume" ends it
pub static ACTING: AtomicBool = AtomicBool::new(false); // hands are inside a step list
pub static TAG: AtomicUsize = AtomicUsize::new(0); // random per run, placed in dwExtraInfo of our own input
pub static OWNER_LAST: AtomicU64 = AtomicU64::new(0); // ms since start of the owner's last input
pub static OWN_SEEN: AtomicU64 = AtomicU64::new(0); // our own tagged events seen by the hook (proves the hook is alive)
pub static OWNER_SEEN: AtomicU64 = AtomicU64::new(0);
pub static FOREIGN_SEEN: AtomicU64 = AtomicU64::new(0);
pub static IGNORE_FOREIGN: AtomicBool = AtomicBool::new(false);
pub static SLOP: AtomicI32 = AtomicI32::new(0); // pixels the owner may move before it counts
pub static TALK_VK: AtomicU32 = AtomicU32::new(0); // push-to-talk key: never pauses the hands
pub static HOOK_OK: AtomicBool = AtomicBool::new(false);
pub static HOOK_ASKED: AtomicU64 = AtomicU64::new(0); // when the hooks were asked to renew themselves, ms; 0 = done
/// The hooks are in place and their thread answers.
pub fn hook_ok() -> bool { let a = HOOK_ASKED.load(SeqCst); HOOK_OK.load(SeqCst) && (a == 0 || now_ms().saturating_sub(a) < 500) }
pub static WATCHER: AtomicBool = AtomicBool::new(false); // this process is the watcher, not the hands
pub static BEAT: AtomicU64 = AtomicU64::new(0); // last sign of life from the watcher process, ms. The hands stay still unless it is young; how long that may last is the server's business
pub static GAP: AtomicU64 = AtomicU64::new(0); // longest time between two of them since somebody asked, ms
pub fn beat() { let t = now_ms().max(1); let b = BEAT.swap(t, SeqCst); if b != 0 { GAP.fetch_max(t.saturating_sub(b), SeqCst); } }
/// (age of the last one, longest gap so far); none yet = (null, 0)
pub fn beats(fresh: bool) -> (Value, u64) { let b = BEAT.load(SeqCst); if b == 0 { return (Value::Null, 0) } let age = now_ms().saturating_sub(b); (json!(age), if fresh { GAP.swap(0, SeqCst) } else { GAP.load(SeqCst) }.max(age)) }
pub fn watched() -> bool { let b = BEAT.load(SeqCst); b != 0 && now_ms().saturating_sub(b) < 800 }
pub static WATCH: AtomicBool = AtomicBool::new(false); // keep the control list warm

static T0: OnceLock<Instant> = OnceLock::new();
static OUT: OnceLock<SyncSender<String>> = OnceLock::new();
static ABORT: (Mutex<()>, Condvar) = (Mutex::new(()), Condvar::new());

pub fn now_us() -> u64 { T0.get_or_init(Instant::now).elapsed().as_micros() as u64 }
pub fn now_ms() -> u64 { now_us() / 1000 }

pub fn start_writer() {
    let (tx, rx) = sync_channel::<String>(4096);
    let _ = OUT.set(tx);
    std::thread::spawn(move || {
        use std::io::Write;
        let mut o = std::io::stdout().lock();
        while let Ok(mut s) = rx.recv() {
            s.push('\n');
            // A broken pipe means Node is gone: let go of everything and leave.
            if o.write_all(s.as_bytes()).and_then(|_| o.flush()).is_err() { crate::input::release_all(); std::process::exit(0) }
        }
    });
}
pub fn send(v: Value) { if let Some(o) = OUT.get() { let _ = o.send(v.to_string()); } }
/// Never blocks; for the hook thread.
pub fn event(v: Value) { if let Some(o) = OUT.get() { let _ = o.try_send(v.to_string()); } }

/// Also true when a newer task has begun: it clears "stopped", and that must not wake the old steps up again.
pub fn halted() -> bool { PAUSED.load(SeqCst) || STOPPED.load(SeqCst) || replaced() }
fn replaced() -> bool { let r = RUNNING.load(SeqCst); r != 0 && r != TASK_NO.load(SeqCst) }
pub fn halt_reason() -> &'static str { if replaced() { "old_task" } else if STOPPED.load(SeqCst) { "stopped" } else { "paused" } }

pub fn pause(why: &str) {
    if why == "asked" { PAUSE_ASKED.store(true, SeqCst) }
    if !PAUSED.swap(true, SeqCst) { wake(); event(json!({"ev":"paused","why":why,"t":now_ms()})); }
}
pub fn stop(why: &str) {
    if !STOPPED.swap(true, SeqCst) { wake(); event(json!({"ev":"stopped","why":why,"t":now_ms()})); }
}
pub fn wake() { let _g = ABORT.0.lock(); ABORT.1.notify_all(); }
/// Sleep that ends at once on pause or stop. Returns false when halted.
pub fn nap(ms: u64) -> bool {
    let end = Instant::now() + Duration::from_millis(ms);
    let mut g = ABORT.0.lock().unwrap();
    loop {
        if halted() { return false; }
        let left = end.saturating_duration_since(Instant::now());
        if left.is_zero() { return true; }
        g = ABORT.1.wait_timeout(g, left).unwrap().0;
    }
}
/// Blocks until halted, for the watchdog that force-releases held buttons and keys.
pub fn wait_halt() {
    let mut g = ABORT.0.lock().unwrap();
    while !halted() { g = ABORT.1.wait_timeout(g, Duration::from_millis(250)).unwrap().0; }
}
pub fn wait_unhalt() { while halted() { std::thread::sleep(Duration::from_millis(25)); if crate::input::holding() { crate::input::release_all(); } } }
