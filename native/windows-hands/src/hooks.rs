//! Owner's input versus ours, and window events. The input hooks have a thread of their own: a browser that loads a page makes thousands of window events a second,
//! and behind those the owner's input would wait. Windows also drops a hook that answers late. The watcher's messages have their own thread too (guard::listen).
use crate::state::*;
use serde_json::json;
use std::sync::atomic::{AtomicI32, AtomicU64, Ordering::*};
use windows::Win32::Foundation::*;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::WindowsAndMessaging::*;

static ESC: AtomicU64 = AtomicU64::new(0);
static ESC_UP: AtomicU64 = AtomicU64::new(1);
static LX: AtomicI32 = AtomicI32::new(i32::MIN);
static LY: AtomicI32 = AtomicI32::new(0);
// Where the movement that is going on now began, so that slow movement adds up. It ends after a second without any.
static AX: AtomicI32 = AtomicI32::new(0); static AY: AtomicI32 = AtomicI32::new(0); static AT: AtomicU64 = AtomicU64::new(0);

/// 0 = ours, 1 = a person, 2 = injected by some other program
fn origin(injected: bool, extra: usize) -> u8 {
    if injected && extra == TAG.load(Relaxed) { OWN_SEEN.fetch_add(1, SeqCst); 0 }
    else if injected { FOREIGN_SEEN.fetch_add(1, Relaxed); 2 }
    else { OWNER_SEEN.fetch_add(1, Relaxed); 1 }
}
fn owner(why: &str, org: u8) {
    if org == 2 && IGNORE_FOREIGN.load(Relaxed) { return; }
    if WATCHER.load(Relaxed) { crate::guard::tell(false); return }
    OWNER_LAST.store(now_ms(), Relaxed);
    if ACTING.load(SeqCst) || TASK.load(SeqCst) { pause(why); } // the whole task, also between two messages
}
unsafe extern "system" fn mouse(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code == 0 {
        let m = &*(l.0 as *const MSLLHOOKSTRUCT);
        let org = origin(m.flags & (LLMHF_INJECTED | LLMHF_LOWER_IL_INJECTED) != 0, m.dwExtraInfo);
        if org != 0 {
            if w.0 as u32 == WM_MOUSEMOVE {
                let (x, y) = (LX.load(Relaxed), LY.load(Relaxed));
                let t = now_ms() + 1; if t.saturating_sub(AT.swap(t, Relaxed)) > 1000 { AX.store(x, Relaxed); AY.store(y, Relaxed); }
                let far = x == i32::MIN || (m.pt.x - AX.load(Relaxed)).abs().max((m.pt.y - AY.load(Relaxed)).abs()) > SLOP.load(Relaxed);
                if far { owner("mouse", org); }
            } else { owner("click", org); }
        }
        LX.store(m.pt.x, Relaxed); LY.store(m.pt.y, Relaxed);
    }
    CallNextHookEx(None, code, w, l)
}
unsafe extern "system" fn key(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code == 0 {
        let k = &*(l.0 as *const KBDLLHOOKSTRUCT);
        let org = origin((k.flags & (LLKHF_INJECTED | LLKHF_LOWER_IL_INJECTED)).0 != 0, k.dwExtraInfo);
        let up = k.flags.contains(LLKHF_UP);
        let talk = TALK_VK.load(Relaxed);
        match crate::approve::key(k.vkCode, up, org) {
            crate::approve::How::Swallow | crate::approve::How::Answer(_) => return LRESULT(1),
            crate::approve::How::Hold => {}
            crate::approve::How::Pass if org != 0 && talk != 0 && k.vkCode == talk => {
                event(json!({"ev":"talk","down":!up,"t":now_ms()}));
            }
            crate::approve::How::Pass if org != 0 => {
                if k.vkCode == 0x1B {
                    if up { ESC_UP.store(1, Relaxed) } else if ESC_UP.swap(0, Relaxed) == 1 {
                        let t = now_ms() + 1; let last = ESC.swap(t, Relaxed);
                        if last != 0 && t - last < 500 { if WATCHER.load(Relaxed) { crate::guard::tell(true) } else if TASK.load(SeqCst) || ACTING.load(SeqCst) { stop("esc esc") } }
                    }
                }
                if !up { owner("key", org) }
            }
            crate::approve::How::Pass => {}
        }
    }
    CallNextHookEx(None, code, w, l)
}
unsafe extern "system" fn win_event(_h: HWINEVENTHOOK, ev: u32, hwnd: HWND, obj: i32, _child: i32, _thr: u32, _t: u32) {
    if hwnd.0.is_null() { return; }
    match ev {
        EVENT_SYSTEM_FOREGROUND => { crate::eyes::foreground(hwnd.0 as isize); }
        EVENT_SYSTEM_DESKTOPSWITCH => { crate::approve::desktop_switch(); event(json!({"ev":"desktop_switch","t":now_ms()})); }
        EVENT_OBJECT_LOCATIONCHANGE if obj != OBJID_WINDOW.0 => {}
        EVENT_SYSTEM_MENUPOPUPSTART | EVENT_SYSTEM_MENUPOPUPEND => crate::eyes::dirty(0),
        _ => if obj != OBJID_CURSOR.0 && obj != OBJID_CARET.0 { crate::eyes::dirty(hwnd.0 as isize) },
    }
}
pub fn start() {
    std::thread::spawn(|| unsafe {
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL);
        let mut hm = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse), None, 0);
        let mut hk = SetWindowsHookExW(WH_KEYBOARD_LL, Some(key), None, 0);
        HOOK_OK.store(hm.is_ok() && hk.is_ok(), SeqCst);
        HOOK_TID.store(GetCurrentThreadId(), SeqCst);
        let mut m = MSG::default();
        while GetMessageW(&mut m, None, 0, 0).as_bool() {
            if m.message == WM_APP { // Windows silently drops a slow hook; put it back. The new one comes first, so there is no moment without.
                let (a, b) = (SetWindowsHookExW(WH_MOUSE_LL, Some(mouse), None, 0), SetWindowsHookExW(WH_KEYBOARD_LL, Some(key), None, 0));
                HOOK_OK.store(a.is_ok() && b.is_ok(), SeqCst);
                if a.is_ok() { if let Ok(h) = std::mem::replace(&mut hm, a) { let _ = UnhookWindowsHookEx(h); } } if b.is_ok() { if let Ok(h) = std::mem::replace(&mut hk, b) { let _ = UnhookWindowsHookEx(h); } }
                HOOK_ASKED.store(0, SeqCst);
            }
            let _ = TranslateMessage(&m); DispatchMessageW(&m);
        }
    });
}
pub static HOOK_TID: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
pub fn rehook() { let _ = HOOK_ASKED.compare_exchange(0, now_ms().max(1), SeqCst, SeqCst); unsafe { let _ = PostThreadMessageW(HOOK_TID.load(SeqCst), WM_APP, WPARAM(0), LPARAM(0)); } }
/// Which window is in front, menus and the lock screen on one thread; the flood of changes inside windows on another, so it delays only itself.
pub fn events() {
    for few in [true, false] { std::thread::spawn(move || unsafe {
        let f = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS; let on = |a: u32, b: u32| { SetWinEventHook(a, b, None, Some(win_event), 0, 0, f); };
        if few { on(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND); on(EVENT_SYSTEM_MENUPOPUPSTART, EVENT_SYSTEM_MENUPOPUPEND); on(EVENT_SYSTEM_DESKTOPSWITCH, EVENT_SYSTEM_DESKTOPSWITCH); } else { on(EVENT_OBJECT_CREATE, EVENT_OBJECT_VALUECHANGE); }
        let mut m = MSG::default(); while GetMessageW(&mut m, None, 0, 0).as_bool() { DispatchMessageW(&m); }
    }); }
}
