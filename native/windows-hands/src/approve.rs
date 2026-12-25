//! Approval keys. Ctrl+Alt+Y allows, Ctrl+Alt+N refuses. Only a real key counts: injected or tagged input is ignored.
//! While a question is open these keys, and the Ctrl and Alt that make the chord, do not pause the hands.
//! The hands report. The watcher sees the same keys, often first: it lets them go on and only knows that they are no reason to pause.
//! The rules are in keys.rs; the server decides whether an answer counts (server/core/approval-keys.ts).
pub use crate::keys::*;
use crate::state::*;
use serde_json::json;
use std::cell::RefCell;
use std::sync::atomic::{AtomicU64, Ordering::*};
use std::sync::Mutex;
use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;

// The hook thread owns the state and takes over a new question at the next key, so it never waits for another thread.
static NEXT: Mutex<(u64, Option<Question>, u64)> = Mutex::new((0, None, 0));
static SEQ: AtomicU64 = AtomicU64::new(0);
static AWAY: AtomicU64 = AtomicU64::new(0); // when the desktop last changed, ms + 1
thread_local! { static KEYS: RefCell<(u64, u64, Keys)> = RefCell::new((0, 0, Keys::default())); }

pub fn arm(q: Option<Question>) { let mut n = NEXT.lock().unwrap_or_else(|e| e.into_inner()); *n = (n.0 + 1, q, now_ms()); SEQ.store(n.0, SeqCst); }
/// The watcher does not answer, so it need not know which question it is.
pub fn arm_watcher(on: bool) { arm(on.then(|| Question { id: "open".into(), digest: String::new() })) }
pub fn desktop_switch() { AWAY.store(now_ms() + 1, SeqCst) }

/// Called from the hook, for every key.
pub fn key(vk: u32, up: bool, org: u8) -> How {
    KEYS.with(|k| {
        let Ok(mut k) = k.try_borrow_mut() else { return How::Pass }; let (seq, away, keys) = &mut *k;
        let a = AWAY.load(SeqCst); if a != *away { *away = a; keys.forget(a) }
        if SEQ.load(SeqCst) != *seq { match NEXT.try_lock() { Ok(n) => { *seq = n.0; keys.arm(n.1.clone(), n.2) } Err(_) => keys.arm(None, 0) } } // just being changed: no question for this one key
        let how = keys.key(vk, up, org, now_ms(), |vk| unsafe { GetAsyncKeyState(vk as i32) } < 0);
        match (how, WATCHER.load(SeqCst), &keys.q) {
            (How::Swallow | How::Answer(_), true, _) => How::Hold, // the hands get it from here
            (How::Answer(yes), false, Some(q)) => { event(json!({"ev":"answer","yes":yes,"q":q.id,"digest":q.digest,"via":"hardware-key","t":now_ms()})); How::Swallow }
            (h, ..) => h,
        }
    })
}
