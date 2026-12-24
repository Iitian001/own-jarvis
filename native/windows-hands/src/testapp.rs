//! A harmless practice window for the self-test, so nothing of the owner's is ever clicked. Writes what happened to stdout.
#![windows_subsystem = "windows"]
mod prov;
use std::io::Write;
static UIA: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::UI::HiDpi::*;
use windows::Win32::UI::Input::KeyboardAndMouse::{ReleaseCapture, SetCapture};
use windows::Win32::UI::WindowsAndMessaging::*;
fn say(s: &str) { let mut o = std::io::stdout().lock(); let _ = writeln!(o, "{s}"); let _ = o.flush(); }
unsafe extern "system" fn wp(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if m == WM_GETOBJECT && UIA.load(std::sync::atomic::Ordering::Relaxed) { if let Some(r) = prov::answer(h, w, l) { return r } }
    match m {
        WM_COMMAND => { let (id, code) = (w.0 as u32 & 0xFFFF, w.0 as u32 >> 16);
            let txt = |id: i32| { let mut b = [0u16; 300]; let n = GetDlgItemTextW(h, id, &mut b); String::from_utf16_lossy(&b[..n as usize]) };
            if id == 1 && code == 0 { say("save"); let _ = SetDlgItemTextW(h, 20, &HSTRING::from(format!("Saved {}", txt(10)))); }
            if id == 2 && code == 0 { say("send"); } if matches!(id, 6 | 7 | 8) && code == 0 { say("paid"); } if id == 3 && code == 0 { say("tick"); }
            if id == 4 && code == 0 { say("late"); SetTimer(Some(h), 7, 150, None); }
            if (id == 10 || id == 11) && code == 0x300 { say(&format!("edit{id} {}", txt(id as i32))) } LRESULT(0) }
        WM_TIMER => { let _ = KillTimer(Some(h), 7); mk(h, w!("BUTTON"), w!("Appeared"), 5, 20, 260, 160, 32, 0); LRESULT(0) }
        WM_MOUSEWHEEL => { say(&format!("wheel {}", (w.0 >> 16) as i16)); LRESULT(0) }
        WM_LBUTTONDOWN => { say(&format!("down {} {}", l.0 as i16, (l.0 >> 16) as i16)); SetCapture(h); LRESULT(0) }
        WM_LBUTTONUP => { say(&format!("up {} {}", l.0 as i16, (l.0 >> 16) as i16)); let _ = ReleaseCapture(); LRESULT(0) }
        WM_DESTROY => { PostQuitMessage(0); LRESULT(0) }
        _ => DefWindowProcW(h, m, w, l) }
}
unsafe fn mk(p: HWND, c: PCWSTR, t: PCWSTR, id: i32, x: i32, y: i32, w: i32, h: i32, st: u32) -> HWND { CreateWindowExW(WINDOW_EX_STYLE(0), c, t, WS_CHILD | WS_VISIBLE | WS_TABSTOP | WINDOW_STYLE(st), x, y, w, h, Some(p), Some(HMENU(id as _)), None, None).inspect(|h| if UIA.load(std::sync::atomic::Ordering::Relaxed) { let o = SetWindowLongPtrW(*h, GWLP_WNDPROC, kid as *const () as isize); SetWindowLongPtrW(*h, GWLP_USERDATA, o); }).unwrap_or_default() }
unsafe extern "system" fn kid(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT { if m == WM_GETOBJECT { if let Some(r) = prov::answer(h, w, l) { return r } } CallWindowProcW(std::mem::transmute::<isize, WNDPROC>(GetWindowLongPtrW(h, GWLP_USERDATA)), h, m, w, l) }
fn main() { let a: Vec<String> = std::env::args().collect(); if a.len() > 2 && a[1] == "poke" { say("poke"); let mut l = String::new(); while std::io::stdin().read_line(&mut l).unwrap_or(0) > 0 { poke(l.trim()); say("done"); l.clear() } return }
if a.iter().any(|x| x == "--uia" || x == "--web") { UIA.store(true, std::sync::atomic::Ordering::Relaxed); prov::sta() }
unsafe {
    let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    let c = w!("JarvisPractice"); RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(wp), lpszClassName: c, hbrBackground: HBRUSH(6 as _), hCursor: LoadCursorW(None, IDC_ARROW).unwrap_or_default(), ..Default::default() });
    let h = CreateWindowExW(WINDOW_EX_STYLE(0), c, w!("Jarvis practice window"), WS_OVERLAPPEDWINDOW | WS_VISIBLE, 200, 150, 640, 420, None, None, None, None).unwrap();
    mk(h, w!("STATIC"), w!("Your name"), 21, 20, 20, 160, 22, 0); mk(h, w!("EDIT"), w!(""), 10, 190, 18, 300, 26, WS_BORDER.0 | 0x80);
    mk(h, w!("STATIC"), w!("Password"), 22, 20, 60, 160, 22, 0); mk(h, w!("EDIT"), w!(""), 11, 190, 58, 300, 26, WS_BORDER.0 | 0x20 | 0x80);
    mk(h, w!("BUTTON"), w!("Save"), 1, 20, 100, 120, 32, 0); mk(h, w!("BUTTON"), w!("Send"), 2, 160, 100, 120, 32, 0); mk(h, w!("BUTTON"), w!("Remember me"), 3, 20, 150, 200, 26, 3); mk(h, w!("BUTTON"), w!("Load later"), 4, 300, 100, 140, 32, 0); mk(h, w!("STATIC"), w!("Ready"), 20, 20, 200, 400, 24, 0);
    if a.iter().any(|x| x == "--web") { mk(h, w!("BUTTON"), w!("Offers"), 6, 460, 100, 120, 32, 0); mk(h, w!("BUTTON"), w!("Card holder"), 7, 460, 150, 120, 32, 0); mk(h, w!("BUTTON"), w!("Pay now"), 8, 460, 200, 120, 32, 0); }
    let _ = SetForegroundWindow(h); say(&format!("hwnd {}", h.0 as isize));
    let mut m = MSG::default(); while GetMessageW(&mut m, None, 0, 0).as_bool() { let _ = TranslateMessage(&m); DispatchMessageW(&m); }
} }
/// Input without the helper's tag, standing in for the owner in the self-test: testapp.exe poke mouse|key|esc
fn poke(k: &str) { use windows::Win32::UI::Input::KeyboardAndMouse::*; unsafe {
    let key = |v: u16, up: bool| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(v), dwFlags: if up { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, ..Default::default() } } };
    let go = |v: &[INPUT]| { SendInput(v, std::mem::size_of::<INPUT>() as i32); };
    match k { "mouse" => go(&[INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 3, dy: 3, dwFlags: MOUSEEVENTF_MOVE, ..Default::default() } } }]), "key" => go(&[key(0x7E, false), key(0x7E, true)]), _ => { go(&[key(0x1B, false), key(0x1B, true)]); std::thread::sleep(std::time::Duration::from_millis(120)); go(&[key(0x1B, false), key(0x1B, true)]) } }
} }
