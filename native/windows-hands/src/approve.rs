//! Approval keys. Ctrl+Alt+Y allows, Ctrl+Alt+N refuses. Only a real key counts: injected or tagged input is ignored.
//! While a question is open these keys, and the Ctrl and Alt that make the chord, do not pause the hands.
use crate::state::*;
use serde_json::json;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering::*};

pub static ARMED: AtomicBool = AtomicBool::new(false);
static CTRL: AtomicU8 = AtomicU8::new(0); // how many real Ctrl keys are down
static ALT: AtomicU8 = AtomicU8::new(0);
static HELD: AtomicU8 = AtomicU8::new(0); // 1 = Y down as a chord, 2 = N
static DOWN: AtomicU8 = AtomicU8::new(0); // bit 1 = real Y is down, bit 2 = real N
static WAIT: AtomicBool = AtomicBool::new(false); // Y or N was already down when the question opened

const Y: u32 = 0x59;
const N: u32 = 0x4E;

pub fn arm(on: bool) {
    ARMED.store(on, SeqCst);
    if on { WAIT.store(DOWN.load(SeqCst) != 0, SeqCst); }
    else { HELD.store(0, SeqCst); WAIT.store(false, SeqCst); }
}

fn bump(n: &AtomicU8, up: bool) {
    if up { let _ = n.fetch_update(SeqCst, SeqCst, |v| Some(v.saturating_sub(1))); }
    else { let _ = n.fetch_update(SeqCst, SeqCst, |v| Some(v.saturating_add(1).min(4))); }
}
fn is_ctrl(vk: u32) -> bool { matches!(vk, 0x11 | 0xA2 | 0xA3) }
fn is_alt(vk: u32) -> bool { matches!(vk, 0x12 | 0xA4 | 0xA5) }
fn chord() -> bool { CTRL.load(SeqCst) > 0 && ALT.load(SeqCst) > 0 }

/// What the hook should do with this key. `org` is 0 ours, 1 a person, 2 injected by another program.
pub enum How { Pass, Hold, Swallow }

pub fn key(vk: u32, up: bool, org: u8) -> How {
    if org == 1 {
        if is_ctrl(vk) { bump(&CTRL, up); }
        if is_alt(vk) { bump(&ALT, up); }
        if vk == Y || vk == N {
            let bit = if vk == Y { 1 } else { 2 };
            if up { let _ = DOWN.fetch_update(SeqCst, SeqCst, |v| Some(v & !bit)); if DOWN.load(SeqCst) == 0 { WAIT.store(false, SeqCst); } }
            else { let _ = DOWN.fetch_update(SeqCst, SeqCst, |v| Some(v | bit)); }
        }
    }
    if !ARMED.load(SeqCst) { return How::Pass; }
    if is_ctrl(vk) || is_alt(vk) { return if org == 1 { How::Hold } else { How::Pass }; }
    if vk != Y && vk != N { return How::Pass; }
    if org != 1 { return How::Pass; } // a simulated key never answers
    let bit = if vk == Y { 1 } else { 2 };
    if up {
        if HELD.load(SeqCst) == bit { HELD.store(0, SeqCst); return How::Swallow; }
        return How::Pass;
    }
    if WAIT.load(SeqCst) || !chord() { return How::Pass; }
    if HELD.swap(bit, SeqCst) == bit { return How::Swallow; } // key repeat
    if !WATCHER.load(SeqCst) {
        event(json!({"ev":"answer","yes": vk == Y,"via":"hardware-key","t": now_ms()}));
    }
    How::Swallow
}
