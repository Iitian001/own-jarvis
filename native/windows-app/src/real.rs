//! The owner's real hands. The bar and the glass display let every click through to the program under them, so nothing can press their buttons by accident or on purpose.
//! A real click or key is seen here, before any program gets it. Windows marks everything a program made up, and that never counts: not from Jarvis's own screen control, not from another program.
//! The hooks exist only while the bar or a question is on the screen.
use std::sync::{atomic::{AtomicU32, Ordering::SeqCst}, mpsc, Mutex, MutexGuard};
use windows::Win32::{Foundation::*, Graphics::Dwm::*, System::Threading::*, UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*}};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Id { /** glass without a button: a click there does nothing, also not to what is under it */ Pane, Field, Body, Open, Stop, Mic, Yes, No, /** a pasted text, by number */ Chip(u8) }
#[derive(Clone, Copy, Debug)]
pub struct Zone { pub id: Id, pub win: isize, pub r: RECT }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Hit { Click(Id, isize, POINT), Wheel(isize, i32), /** a real click somewhere else */ Away, Esc, Yes, No }
/// What the keys mean right now.
#[derive(Clone, Copy, Default)]
pub struct Want { /** the bar: when it is in front, only a real hand may type into it */ pub typing: isize, pub esc: bool, /** Esc also goes on to the program, so that Esc twice still stops a job */ pub pass: bool, pub answer: bool }

/// Shared by the window thread and the thread with the hooks. Held only for a moment on both sides: the owner's mouse waits for it.
struct Now { want: Want, zones: Vec<Zone>, hits: Vec<Hit>, nudge: (isize, u32), /** where the pointer was moved to by a real hand. None: a program moved it since, or nobody did yet */ hand: Option<POINT>, held: u8, mods: u32, eaten: Vec<u32>, /** real key presses that the bar has not seen yet */ keys: Vec<u32> }
static NOW: Mutex<Now> = Mutex::new(Now { want: Want { typing: 0, esc: false, pass: false, answer: false }, zones: vec![], hits: vec![], nudge: (0, 0), hand: None, held: 0, mods: 0, eaten: vec![], keys: vec![] });
fn now() -> MutexGuard<'static, Now> { NOW.lock().unwrap_or_else(|e| e.into_inner()) }
/// The thread with the hooks; 0 = nobody listens. It does nothing else, so drawing never holds up the owner's mouse.
static EAR: AtomicU32 = AtomicU32::new(0);
const LCTRL: u32 = 1; const RCTRL: u32 = 2; const LALT: u32 = 4; const RALT: u32 = 8;

/// In the test program for the Windows check all input comes from a program. There, and only there, a secret number stands for the owner's hand.
#[cfg(feature = "practice")]
fn stands_for_a_hand(extra: usize) -> bool { use std::sync::OnceLock; static N: OnceLock<usize> = OnceLock::new(); let n = *N.get_or_init(|| std::env::var("JARVIS_PRACTICE_HAND").ok().and_then(|v| v.parse().ok()).unwrap_or(0)); n != 0 && extra == n }
#[cfg(not(feature = "practice"))]
fn stands_for_a_hand(_: usize) -> bool { false }

/// Does another window lie over this place of ours? Then the owner clicks on that one, not on us.
fn covered(win: isize, p: POINT) -> bool { unsafe {
    let mut h = HWND(win as _); for _ in 0..300 { h = match GetWindow(h, GW_HWNDPREV) { Ok(h) if !h.is_invalid() => h, _ => return false }; if !IsWindowVisible(h).as_bool() || GetWindowLongPtrW(h, GWL_EXSTYLE) as u32 & WS_EX_TRANSPARENT.0 != 0 { continue }
        let mut r = RECT::default(); if GetWindowRect(h, &mut r).is_err() || p.x < r.left || p.x >= r.right || p.y < r.top || p.y >= r.bottom { continue } let mut cloak = 0u32; let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloak as *mut _ as _, 4); if cloak == 0 { return true } } false
} }
impl Now { fn hit(&mut self, h: Hit) { if self.hits.len() < 64 { self.hits.push(h) } unsafe { let _ = PostMessageW(Some(HWND(self.nudge.0 as _)), self.nudge.1, WPARAM(0), LPARAM(0)); } } }
pub fn hits() -> Vec<Hit> { std::mem::take(&mut now().hits) }
pub fn zones(z: Vec<Zone>) { now().zones = z }
pub fn want(w: Want) { now().want = w }
/// Did a real hand press this key? Each press counts once. `scan` as in the message, with 256 for the extended keys.
pub fn pressed(scan: u32) -> bool { let mut n = now(); n.keys.iter().position(|k| *k == scan).map(|i| { n.keys.drain(..=i); }).is_some() }

/// True: this event goes no further.
fn mouse(what: u32, m: &MSLLHOOKSTRUCT) -> bool {
    let real = m.flags & (LLMHF_INJECTED | LLMHF_LOWER_IL_INJECTED) == 0 || stands_for_a_hand(m.dwExtraInfo); let mut n = now();
    if what == WM_MOUSEMOVE { n.hand = real.then_some(m.pt); return false } if !real { return false }
    if !down_or_wheel(what) { let bit = match what { WM_LBUTTONUP => 1, WM_RBUTTONUP => 2, WM_MBUTTONUP => 4, WM_XBUTTONUP => 8, _ => 0 }; let ours = n.held & bit != 0; n.held &= !bit; return ours }
    let zone = n.zones.iter().find(|z| m.pt.x >= z.r.left && m.pt.x < z.r.right && m.pt.y >= z.r.top && m.pt.y < z.r.bottom).copied().filter(|z| !covered(z.win, m.pt));
    if what == WM_MOUSEWHEEL { let Some(z) = zone else { return false }; n.hit(Hit::Wheel(z.win, (m.mouseData >> 16) as i16 as i32)); return true }
    let bit = match what { WM_LBUTTONDOWN => 1, WM_RBUTTONDOWN => 2, WM_MBUTTONDOWN => 4, _ => 8 }; let Some(z) = zone else { n.held &= !bit; n.hit(Hit::Away); return false }; n.held |= bit; if bit == 1 && n.hand.is_some_and(|p| (p.x - m.pt.x).abs() < 4 && (p.y - m.pt.y).abs() < 4) { n.hit(Hit::Click(z.id, z.win, m.pt)) } true
}
fn down_or_wheel(what: u32) -> bool { matches!(what, WM_LBUTTONDOWN | WM_RBUTTONDOWN | WM_MBUTTONDOWN | WM_XBUTTONDOWN | WM_MOUSEWHEEL) }
fn key(k: &KBDLLHOOKSTRUCT) -> bool {
    let front = unsafe { GetForegroundWindow().0 as isize }; let up = k.flags.contains(LLKHF_UP); let real = (k.flags & (LLKHF_INJECTED | LLKHF_LOWER_IL_INJECTED)).0 == 0 || stands_for_a_hand(k.dwExtraInfo); let mut n = now(); let t = n.want; let typing = t.typing != 0 && front == t.typing;
    // What a program types never gets into the bar. Letting go of a key is no typing.
    if !real { return typing && !up }
    let bit = match VIRTUAL_KEY(k.vkCode as u16) { VK_LCONTROL => LCTRL, VK_RCONTROL => RCTRL, VK_LMENU => LALT, VK_RMENU => RALT, _ => 0 }; if up { n.mods &= !bit } else { n.mods |= bit }
    if up { return n.eaten.iter().position(|x| *x == k.vkCode).map(|i| n.eaten.remove(i)).is_some() }
    let eat = |n: &mut Now, h: Hit| { if !n.eaten.contains(&k.vkCode) { n.eaten.push(k.vkCode); n.hit(h) } true };
    // The left Alt key and Ctrl, never AltGr: on many keyboards AltGr with Y or N writes a letter.
    // Both must be seen: `mods` knows what a real hand pressed, and Windows knows what is still held. After Ctrl+Alt+Del or a locked screen we never saw the keys go up.
    let held = |k: VIRTUAL_KEY| unsafe { GetAsyncKeyState(k.0 as i32) } < 0;
    if t.answer && n.mods & (LALT | RALT) == LALT && n.mods & (LCTRL | RCTRL) != 0 && held(VK_LMENU) && !held(VK_RMENU) && held(VK_CONTROL) { if k.vkCode == 'Y' as u32 { return eat(&mut n, Hit::Yes) } if k.vkCode == 'N' as u32 { return eat(&mut n, Hit::No) } }
    if t.esc && !typing && k.vkCode == VK_ESCAPE.0 as u32 { if t.pass { n.hit(Hit::Esc) } else { return eat(&mut n, Hit::Esc) } }
    if typing { if n.keys.len() > 63 { n.keys.remove(0); } n.keys.push(k.scanCode & 0xff | if k.flags.contains(LLKHF_EXTENDED) { 256 } else { 0 }) } false
}
unsafe extern "system" fn on_mouse(code: i32, w: WPARAM, l: LPARAM) -> LRESULT { if code == 0 && mouse(w.0 as u32, &*(l.0 as *const MSLLHOOKSTRUCT)) { return LRESULT(1) } CallNextHookEx(None, code, w, l) }
unsafe extern "system" fn on_key(code: i32, w: WPARAM, l: LPARAM) -> LRESULT { if code == 0 && key(&*(l.0 as *const KBDLLHOOKSTRUCT)) { return LRESULT(1) } CallNextHookEx(None, code, w, l) }

/// Watches, or stops watching. `tell` gets message `m` when there is something in `hits`. False: Windows did not allow it, and then nothing can be answered here.
pub fn watch(on: bool, tell: HWND, m: u32) -> bool { unsafe {
    let ear = EAR.load(SeqCst); if on == (ear != 0) { return true }
    if !on { EAR.store(0, SeqCst); let _ = PostThreadMessageW(ear, WM_QUIT, WPARAM(0), LPARAM(0)); let mut n = now(); (n.zones, n.hits, n.want) = (vec![], vec![], Want::default()); return true }
    { let mut n = now(); (n.hits, n.hand, n.held, n.mods, n.eaten, n.keys) = (vec![], None, 0, 0, vec![], vec![]); n.nudge = (tell.0 as isize, m) }
    let (tx, rx) = mpsc::channel(); std::thread::spawn(move || {
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL); let mut q = MSG::default(); let _ = PeekMessageW(&mut q, None, 0, 0, PM_NOREMOVE); // the first look makes the queue
        let down = |k: VIRTUAL_KEY| GetAsyncKeyState(k.0 as i32) < 0; now().mods = [(VK_LCONTROL, LCTRL), (VK_RCONTROL, RCTRL), (VK_LMENU, LALT), (VK_RMENU, RALT)].iter().filter(|x| down(x.0)).map(|x| x.1).sum();
        let hooks = || [SetWindowsHookExW(WH_MOUSE_LL, Some(on_mouse), None, 0), SetWindowsHookExW(WH_KEYBOARD_LL, Some(on_key), None, 0)]; let mut h = hooks(); let ok = h.iter().all(|x| x.is_ok()); let _ = tx.send(ok.then(|| GetCurrentThreadId()));
        // Windows silently drops a hook that once answered late. New ones every 3 seconds; the new one is there before the old one goes.
        if ok { SetTimer(None, 0, 3000, None); while GetMessageW(&mut q, None, 0, 0).as_bool() { if q.message == WM_TIMER { let new = hooks(); for (old, new) in h.iter_mut().zip(new) { if new.is_ok() { if let Ok(x) = std::mem::replace(old, new) { let _ = UnhookWindowsHookEx(x); } } } } } }
        for x in h.into_iter().flatten() { let _ = UnhookWindowsHookEx(x); }
    });
    match rx.recv_timeout(std::time::Duration::from_secs(3)) { Ok(Some(id)) => { EAR.store(id, SeqCst); true } _ => false }
} }
