//! The owner's real hands. The bar and the glass display let every click through to the program under them, so nothing can press their buttons by accident or on purpose.
//! A real click or key is seen here, before any program gets it. Windows marks everything a program made up, and that never counts: not from Jarvis's own screen control, not from another program.
//! The hooks exist only while the bar or a question is on the screen.
use std::cell::{Cell, RefCell};
use windows::Win32::{Foundation::*, UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*}};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Id { /** glass without a button: a click there does nothing, also not to what is under it */ Pane, Field, Body, Open, Stop, Yes, No, Chip }
#[derive(Clone, Copy, Debug)]
pub struct Zone { pub id: Id, pub win: isize, pub r: RECT }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Hit { Click(Id, isize, POINT), Wheel(isize, i32), /** a real click somewhere else */ Away, Esc, Yes, No, Chord(u32, u32) }
/// What the keys mean right now.
#[derive(Clone, Copy, Default)]
pub struct Want { /** the bar has the keyboard: this window */ pub typing: isize, pub esc: bool, /** Esc also goes on to the program, so that Esc twice still stops a job */ pub pass: bool, pub answer: bool, pub chord: bool }

thread_local! {
    static HOOKS: Cell<[HHOOK; 2]> = const { Cell::new([HHOOK(std::ptr::null_mut()); 2]) }; static WANT: Cell<Want> = const { Cell::new(Want { typing: 0, esc: false, pass: false, answer: false, chord: false }) };
    static ZONES: RefCell<Vec<Zone>> = const { RefCell::new(Vec::new()) }; static HITS: RefCell<Vec<Hit>> = const { RefCell::new(Vec::new()) }; static NUDGE: Cell<(isize, u32)> = const { Cell::new((0, 0)) };
    /// Where the pointer was moved to by a real hand. None: a program moved it since, or nobody did yet.
    static HAND: Cell<Option<POINT>> = const { Cell::new(None) }; static HELD: Cell<u8> = const { Cell::new(0) }; static MODS: Cell<u32> = const { Cell::new(0) }; static EATEN: RefCell<Vec<u32>> = const { RefCell::new(Vec::new()) };
    /// Real key presses that the bar has not seen yet.
    static KEYS: RefCell<Vec<u32>> = const { RefCell::new(Vec::new()) };
}
const LCTRL: u32 = 1; const RCTRL: u32 = 2; const LALT: u32 = 4; const RALT: u32 = 8; const SHIFT: u32 = 16; const WIN: u32 = 32;

/// In the test program for the Windows check all input comes from a program. There, and only there, a secret number stands for the owner's hand.
#[cfg(feature = "practice")]
fn stands_for_a_hand(extra: usize) -> bool { use std::sync::OnceLock; static N: OnceLock<usize> = OnceLock::new(); let n = *N.get_or_init(|| std::env::var("JARVIS_PRACTICE_HAND").ok().and_then(|v| v.parse().ok()).unwrap_or(0)); n != 0 && extra == n }
#[cfg(not(feature = "practice"))]
fn stands_for_a_hand(_: usize) -> bool { false }

fn hit(h: Hit) { HITS.with_borrow_mut(|v| if v.len() < 64 { v.push(h) }); let (w, m) = NUDGE.get(); unsafe { let _ = PostMessageW(Some(HWND(w as _)), m, WPARAM(0), LPARAM(0)); } }
pub fn hits() -> Vec<Hit> { HITS.with_borrow_mut(std::mem::take) }
pub fn zones(z: Vec<Zone>) { ZONES.with_borrow_mut(|o| *o = z) }
pub fn want(w: Want) { WANT.set(w) }
/// Did a real hand press this key? Each press counts once. `scan` as in the message, with 256 for the extended keys.
pub fn pressed(scan: u32) -> bool { KEYS.with_borrow_mut(|v| v.iter().position(|k| *k == scan).map(|i| { v.drain(..=i); }).is_some()) }

unsafe extern "system" fn mouse(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code == 0 {
        let m = &*(l.0 as *const MSLLHOOKSTRUCT); let real = m.flags & (LLMHF_INJECTED | LLMHF_LOWER_IL_INJECTED) == 0 || stands_for_a_hand(m.dwExtraInfo); let what = w.0 as u32;
        if what == WM_MOUSEMOVE { HAND.set(real.then_some(m.pt)) }
        else if real {
            let zone = || ZONES.with_borrow(|z| z.iter().find(|z| PtInRect(&z.r, m.pt).as_bool()).copied()); let (down, bit) = match what { WM_LBUTTONDOWN => (true, 1), WM_RBUTTONDOWN => (true, 2), WM_MBUTTONDOWN => (true, 4), WM_XBUTTONDOWN => (true, 8), WM_LBUTTONUP => (false, 1), WM_RBUTTONUP => (false, 2), WM_MBUTTONUP => (false, 4), WM_XBUTTONUP => (false, 8), _ => (false, 0) };
            if what == WM_MOUSEWHEEL { if let Some(z) = zone() { hit(Hit::Wheel(z.win, (m.mouseData >> 16) as i16 as i32)); return LRESULT(1) } }
            else if down { match zone() {
                Some(z) => { HELD.set(HELD.get() | bit); let at = HAND.get(); if bit == 1 && at.is_some_and(|p| (p.x - m.pt.x).abs() < 4 && (p.y - m.pt.y).abs() < 4) { hit(Hit::Click(z.id, z.win, m.pt)) } return LRESULT(1) }
                None => hit(Hit::Away) } }
            else if bit != 0 && HELD.get() & bit != 0 { HELD.set(HELD.get() & !bit); return LRESULT(1) }
        }
    }
    CallNextHookEx(None, code, w, l)
}
unsafe extern "system" fn key(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code == 0 {
        let k = &*(l.0 as *const KBDLLHOOKSTRUCT); let up = k.flags.contains(LLKHF_UP); let real = (k.flags & (LLKHF_INJECTED | LLKHF_LOWER_IL_INJECTED)).0 == 0 || stands_for_a_hand(k.dwExtraInfo); let t = WANT.get(); let typing = t.typing != 0 && GetForegroundWindow().0 as isize == t.typing;
        // What a program types never gets into the bar. Letting go of a key is no typing.
        if !real { if typing && !up { return LRESULT(1) } return CallNextHookEx(None, code, w, l) }
        let bit = match VIRTUAL_KEY(k.vkCode as u16) { VK_LCONTROL => LCTRL, VK_RCONTROL => RCTRL, VK_LMENU => LALT, VK_RMENU => RALT, VK_LSHIFT | VK_RSHIFT => SHIFT, VK_LWIN | VK_RWIN => WIN, _ => 0 }; if bit != 0 { MODS.set(if up { MODS.get() & !bit } else { MODS.get() | bit }) }
        if up { if EATEN.with_borrow_mut(|v| v.iter().position(|x| *x == k.vkCode).map(|i| v.remove(i)).is_some()) { return LRESULT(1) } return CallNextHookEx(None, code, w, l) }
        let eat = |h: Option<Hit>| { EATEN.with_borrow_mut(|v| if !v.contains(&k.vkCode) { v.push(k.vkCode) }); if let Some(h) = h { hit(h) } LRESULT(1) }; let held = EATEN.with_borrow(|v| v.contains(&k.vkCode)); let mods = MODS.get();
        if t.chord && bit == 0 { let esc = k.vkCode == VK_ESCAPE.0 as u32; let m = (if mods & (LCTRL | RCTRL) != 0 { MOD_CONTROL.0 } else { 0 }) | (if mods & (LALT | RALT) != 0 { MOD_ALT.0 } else { 0 }) | (if mods & SHIFT != 0 { MOD_SHIFT.0 } else { 0 }) | (if mods & WIN != 0 { MOD_WIN.0 } else { 0 }); return eat((!held).then_some(if esc { Hit::Esc } else { Hit::Chord(m, k.vkCode) })) }
        // The left Alt key and Ctrl, never AltGr: on many keyboards AltGr with Y or N writes a letter.
        if t.answer && mods & (LALT | RALT) == LALT && mods & (LCTRL | RCTRL) != 0 && (k.vkCode == 'Y' as u32 || k.vkCode == 'N' as u32) { return eat((!held).then_some(if k.vkCode == 'Y' as u32 { Hit::Yes } else { Hit::No })) }
        if t.esc && !typing && k.vkCode == VK_ESCAPE.0 as u32 { if t.pass { hit(Hit::Esc) } else { return eat((!held).then_some(Hit::Esc)) } }
        if typing { KEYS.with_borrow_mut(|v| { if v.len() > 63 { v.remove(0); } v.push(k.scanCode & 0xff | if k.flags.contains(LLKHF_EXTENDED) { 256 } else { 0 }) }) }
    }
    CallNextHookEx(None, code, w, l)
}
/// Watches, or stops watching. `tell` gets message `m` when there is something in `hits`. False: Windows did not allow it, and then nothing can be answered here.
pub fn watch(on: bool, tell: HWND, m: u32) -> bool { unsafe {
    let h = HOOKS.get(); let there = !h[0].is_invalid() && !h[1].is_invalid(); if on == there { return true }
    for x in h { if !x.is_invalid() { let _ = UnhookWindowsHookEx(x); } } HOOKS.set([HHOOK::default(); 2]); HAND.set(None); HELD.set(0); MODS.set(0); EATEN.with_borrow_mut(|v| v.clear()); KEYS.with_borrow_mut(|v| v.clear()); HITS.with_borrow_mut(|v| v.clear()); if !on { return true }
    NUDGE.set((tell.0 as isize, m)); let a = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse), None, 0).unwrap_or_default(); let b = SetWindowsHookExW(WH_KEYBOARD_LL, Some(key), None, 0).unwrap_or_default(); HOOKS.set([a, b]);
    if a.is_invalid() || b.is_invalid() { watch(false, tell, m); return false } true
} }
