//! Approval keys. Ctrl+Alt+Y allows, Ctrl+Alt+N refuses. Only a real key counts: injected or tagged input is ignored.
//! While a question is open these keys, and the Ctrl and Alt that make the chord, do not pause the hands.
//! The hands answer. The watcher sees the same keys, often first: it lets them go on and only knows that they are no reason to pause.
//! The rules (Keys) know nothing of Windows. Their tests run anywhere: rustc --edition 2021 --test approve.rs

/// As long as the page keeps its own Allow button shut.
pub const LOOK_MS: u64 = 700;
const Y: u32 = 0x59; const N: u32 = 0x4E;
const LCTRL: u8 = 1; const RCTRL: u8 = 2; const LALT: u8 = 4; const RALT: u8 = 8;
const MODS: [(u32, u8); 4] = [(0xA2, LCTRL), (0xA3, RCTRL), (0xA4, LALT), (0xA5, RALT)];
/// Ctrl and the LEFT Alt. AltGr is Ctrl with the right Alt on many keyboards, and types letters with Y and N.
fn chord(m: u8) -> bool { m & (LCTRL | RCTRL) != 0 && m & (LALT | RALT) == LALT }

/// What the hook should do with this key. Hold = goes on, but is no reason to pause.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum How { Pass, Hold, Swallow, Answer(bool) }
#[derive(Clone, PartialEq, Debug)]
pub struct Question { pub id: String, pub digest: String }

/// What real hands hold down. One bit per key, never a count: a held key says "down" again and again, but "up" only once.
#[derive(Default)]
pub struct Keys {
    pub q: Option<Question>,
    since: u64, // when the question came on show, ms
    mods: u8,   // pressed since then
    stale: u8,  // held from before: must be let go first
    down: u8,   // 1 = Y, 2 = N
    eaten: u8,  // of those, the ones no program was told of. Their repeats and their end are kept back too, also when the question is gone
}
impl Keys {
    /// Another question, or none. The same one again (the server says so after a restart of the watcher) changes nothing.
    pub fn arm(&mut self, q: Option<Question>, at: u64) {
        if q == self.q { return }
        self.q = q; self.since = at; self.stale |= self.mods; self.mods = 0;
    }
    /// Lock screen, Ctrl+Alt+Del, a permission window: whatever was let go there, we never heard of it. The question also has to be seen again.
    pub fn forget(&mut self, at: u64) { (self.mods, self.stale, self.down, self.eaten) = (0, 0, 0, 0); self.since = self.since.max(at); }

    /// `org` is 0 ours, 1 a person, 2 injected by another program. `held`: what Windows says of a key right now, from before this event.
    pub fn key(&mut self, vk: u32, up: bool, org: u8, now: u64, held: impl Fn(u32) -> bool) -> How {
        if org != 1 { return How::Pass } // a simulated key never answers and changes nothing here
        if let Some(&(_, b)) = MODS.iter().find(|m| m.0 == vk) {
            if up { self.mods &= !b; self.stale &= !b }
            else if self.stale & b == 0 || !held(vk) { self.stale &= !b; self.mods |= b } // held from before, but Windows says it was up: its end was missed, this is a new press
        }
        if matches!(vk, 0x11 | 0x12 | 0xA2..=0xA5) { return if self.q.is_some() { How::Hold } else { How::Pass } }
        let (b, other, ovk) = match vk { Y => (1, 2, N), N => (2, 1, Y), _ => return How::Pass };
        if up { self.down &= !b; let ours = self.eaten & b != 0; self.eaten &= !b; return if ours { How::Swallow } else { How::Pass } }
        if self.down & b != 0 { if self.eaten & b != 0 { return How::Swallow } if held(vk) { return How::Pass } } // key repeat
        self.down |= b;
        if self.q.is_none() { return How::Pass }
        // Both must agree: we know what a real hand pressed, Windows knows what is still down.
        let real = MODS.iter().filter(|m| held(m.0)).fold(0, |a, m| a | m.1);
        self.mods &= real; self.stale &= real;
        if !chord(real) || !chord(self.mods | self.stale) { return How::Pass }
        self.eaten |= b; // meant for us, so no program gets it, also when it does not count
        if self.down & other != 0 && self.eaten & other == 0 && !held(ovk) { self.down &= !other }
        if !chord(self.mods) || self.stale != 0 || self.down & other != 0 || now < self.since.saturating_add(LOOK_MS) { return How::Swallow }
        How::Answer(vk == Y)
    }
}

#[cfg(windows)]
pub use here::*;
#[cfg(windows)]
mod here {
    use super::*;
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
}

#[cfg(test)]
mod tests {
    use super::*;
    const LC: u32 = 0xA2; const RC: u32 = 0xA3; const LA: u32 = 0xA4; const RA: u32 = 0xA5;
    /// Keys, and what Windows believes about them.
    #[derive(Default)]
    struct Desk { k: Keys, down: Vec<u32>, now: u64 }
    impl Desk {
        fn new() -> Desk { Desk { now: 10_000, ..Default::default() } }
        fn ev(&mut self, vk: u32, up: bool, org: u8) -> How {
            let how = self.k.key(vk, up, org, self.now, |v| self.down.contains(&v));
            if !matches!(how, How::Swallow | How::Answer(_)) { self.down.retain(|v| *v != vk); if !up { self.down.push(vk) } } // Windows never hears of a key that was kept back
            how
        }
        fn dn(&mut self, vk: u32) -> How { self.ev(vk, false, 1) }
        fn up(&mut self, vk: u32) -> How { self.ev(vk, true, 1) }
        fn ask(&mut self, id: &str) { self.k.arm(Some(Question { id: id.into(), digest: "d".into() }), self.now) }
        fn seen(id: &str) -> Desk { let mut d = Desk::new(); d.ask(id); d.now += LOOK_MS; d }
    }
    #[test] fn the_chord_answers_once_and_no_program_gets_it() {
        for (ctrl, k, yes) in [(LC, Y, true), (RC, Y, true), (LC, N, false)] {
            let mut d = Desk::seen("a"); assert_eq!((d.dn(ctrl), d.dn(LA)), (How::Hold, How::Hold)); assert_eq!(d.dn(k), How::Answer(yes));
            for _ in 0..5 { assert_eq!(d.dn(k), How::Swallow, "key repeat"); }
            d.k.arm(None, d.now); assert_eq!(d.dn(k), How::Swallow, "its repeat after the question has gone"); assert_eq!(d.up(k), How::Swallow); assert_eq!(d.up(LA), How::Pass);
        }
    }
    #[test] fn holding_ctrl_and_alt_long_before_leaves_nothing_behind() {
        let mut d = Desk::new(); for k in [LC, LA] { for _ in 0..40 { d.dn(k); } d.up(k); }
        d.ask("a"); d.now += 5000; assert_eq!(d.dn(Y), How::Pass); d.up(Y); assert_eq!(d.dn(N), How::Pass);
    }
    #[test] fn the_same_while_the_question_is_open() {
        let mut d = Desk::seen("a"); for k in [LC, LA] { for _ in 0..40 { d.dn(k); } d.up(k); } assert_eq!(d.dn(Y), How::Pass);
    }
    #[test] fn left_and_right_are_two_keys() {
        let mut d = Desk::seen("a"); d.dn(LC); d.dn(RC); d.up(LC); d.dn(LA); assert_eq!(d.dn(Y), How::Answer(true), "the right one is still down");
        d.up(Y); d.up(RC); assert_eq!(d.dn(Y), How::Pass);
    }
    #[test] fn releases_missed_on_the_lock_screen_are_forgotten() {
        let mut d = Desk::seen("a"); d.dn(LC); d.dn(LA); d.down.clear(); // Ctrl+Alt+Del: let go where we cannot see it
        assert_eq!(d.dn(Y), How::Pass, "Windows knows they are up"); d.up(Y);
        d.dn(LC); d.dn(LA); d.k.forget(d.now); assert_eq!(d.dn(Y), How::Pass, "also if Windows still calls them down"); d.up(Y); d.up(LC); d.up(LA);
        d.now += LOOK_MS; d.dn(LC); d.dn(LA); assert_eq!(d.dn(Y), How::Answer(true), "and it works again");
    }
    #[test] fn after_a_desktop_switch_the_question_has_to_be_seen_again() {
        let mut d = Desk::seen("a"); d.k.forget(d.now); d.now += LOOK_MS - 1; d.dn(LC); d.dn(LA); assert_eq!(d.dn(Y), How::Swallow);
    }
    #[test] fn altgr_never_answers() {
        for k in [Y, N] {
            let mut d = Desk::seen("a"); d.dn(LC); d.dn(RA); assert_eq!(d.dn(k), How::Pass, "it types a letter"); d.up(k);
            d.dn(LA); assert_eq!(d.dn(k), How::Pass, "also with the left Alt"); d.up(k); d.up(RA); d.up(LC); assert_eq!(d.dn(k), How::Pass);
        }
        let mut d = Desk::seen("a"); d.dn(LC); d.dn(LA); d.down.push(RA); assert_eq!(d.dn(Y), How::Pass, "a right Alt only Windows knows of");
    }
    #[test] fn made_up_keys_never_count() {
        for org in [0, 2] {
            let mut d = Desk::seen("a"); for k in [LC, LA, Y] { assert_eq!(d.ev(k, false, org), How::Pass); } for k in [Y, LC, LA] { d.ev(k, true, org); }
            d.dn(LC); d.dn(LA); assert_eq!(d.ev(Y, false, org), How::Pass, "real Ctrl and Alt, made-up Y"); d.ev(Y, true, org); d.up(LC); d.up(LA);
            d.ev(LC, false, org); d.ev(LA, false, org); assert_eq!(d.dn(Y), How::Pass, "made-up Ctrl and Alt, real Y"); d.up(Y); d.dn(LC); assert_eq!(d.dn(Y), How::Pass, "only one of them real");
        }
    }
    #[test] fn too_early_does_not_count_and_holding_on_does_not_help() {
        let mut d = Desk::new(); d.ask("a"); d.now += LOOK_MS - 1; d.dn(LC); d.dn(LA); assert_eq!(d.dn(Y), How::Swallow); d.now += 5000; assert_eq!(d.dn(Y), How::Swallow);
        assert_eq!(d.up(Y), How::Swallow); assert_eq!(d.dn(Y), How::Answer(true));
    }
    #[test] fn keys_held_when_the_question_opens_never_count() {
        let mut d = Desk::new(); d.dn(Y); d.ask("a"); d.now += 5000; d.dn(LC); d.dn(LA); assert_eq!(d.dn(Y), How::Pass, "Y held from before"); d.up(Y); assert_eq!(d.dn(Y), How::Answer(true));
        let mut d = Desk::new(); d.dn(LC); d.dn(LA); d.ask("a"); d.now += 5000; d.dn(LA); assert_eq!(d.dn(Y), How::Swallow, "Ctrl and Alt held from before"); d.up(Y);
        d.up(LA); d.dn(LA); assert_eq!(d.dn(Y), How::Swallow, "Ctrl still from before"); d.up(Y); d.up(LC); d.dn(LC); assert_eq!(d.dn(Y), How::Answer(true));
    }
    #[test] fn one_press_never_answers_the_next_question_too() {
        let mut d = Desk::seen("a"); d.dn(LC); d.dn(LA); assert_eq!(d.dn(Y), How::Answer(true)); d.ask("b"); d.now += 5000;
        assert_eq!(d.dn(Y), How::Swallow); d.up(Y); assert_eq!(d.dn(Y), How::Swallow); d.up(Y); d.up(LC); d.up(LA); d.dn(LC); d.dn(LA); assert_eq!(d.dn(Y), How::Answer(true)); assert_eq!(d.k.q.as_ref().unwrap().id, "b");
    }
    #[test] fn arming_the_same_question_again_changes_nothing() {
        let mut d = Desk::seen("a"); d.dn(LC); d.dn(LA); d.ask("a"); assert_eq!(d.dn(Y), How::Answer(true));
    }
    #[test] fn yes_and_no_together_are_no_answer() {
        let mut d = Desk::seen("a"); d.dn(N); d.dn(LC); d.dn(LA); assert_eq!(d.dn(Y), How::Swallow);
        let mut d = Desk::seen("a"); d.dn(N); d.down.clear(); d.dn(LC); d.dn(LA); assert_eq!(d.dn(Y), How::Answer(true), "the end of N was missed");
    }
    #[test] fn without_a_question_nothing_is_kept_back() {
        let mut d = Desk::new(); d.dn(LC); d.dn(LA); assert_eq!((d.dn(Y), d.up(Y), d.dn(N)), (How::Pass, How::Pass, How::Pass));
    }
}
