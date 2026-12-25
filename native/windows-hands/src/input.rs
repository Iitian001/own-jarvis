//! SendInput with our tag. Moves and clicks go in one call, so the owner's input cannot land in the middle.
use crate::state::*;
use std::sync::atomic::Ordering::*;
use std::sync::Mutex;
use windows::Win32::Foundation::POINT;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;

static HELD_KEYS: Mutex<Vec<u16>> = Mutex::new(Vec::new());
static HELD_BTN: Mutex<Option<u8>> = Mutex::new(None);

fn mi(flags: MOUSE_EVENT_FLAGS, x: i32, y: i32, data: i32) -> INPUT {
    INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: x, dy: y, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: TAG.load(Relaxed) } } }
}
fn ki(vk: u16, scan: u16, flags: KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(vk), wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: TAG.load(Relaxed) } } }
}
/// Nothing goes out while nobody watches the owner's hands. Sends, then proves the hook saw it. Err = Windows refused it (administrator window or secure desktop) or our hook is dead.
fn fire(v: &[INPUT]) -> Result<(), String> {
    if !watched() { return Err("no_watcher".into()) } let before = OWN_SEEN.load(SeqCst);
    let n = unsafe { SendInput(v, std::mem::size_of::<INPUT>() as i32) } as usize;
    if n != v.len() { return Err("input_blocked".into()); }
    let t = now_ms();
    while OWN_SEEN.load(SeqCst) == before {
        // Another program's hook, or a watcher that hangs, may hold our own input up for as long as Windows lets it.
        if now_ms() - t > 1000 { crate::hooks::rehook(); return Err(if watched() { "hook_lost" } else { "no_watcher" }.into()); }
        if now_ms() - t < 20 { std::thread::yield_now() } else { std::thread::sleep(std::time::Duration::from_millis(1)) }
    }
    Ok(())
}
fn abs(x: i32, y: i32) -> (i32, i32) {
    unsafe {
        let (vx, vy, w, h) = (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN), GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN));
        // Aim at the middle of the pixel so rounding lands on it at any size.
        ((((x - vx) as i64 * 65536 + 32768) / w.max(1) as i64) as i32, (((y - vy) as i64 * 65536 + 32768) / h.max(1) as i64) as i32)
    }
}
const MV: MOUSE_EVENT_FLAGS = MOUSE_EVENT_FLAGS(0x0001 | 0x8000 | 0x4000); // MOVE | ABSOLUTE | VIRTUALDESK
fn btn(b: &str) -> (u8, MOUSE_EVENT_FLAGS, MOUSE_EVENT_FLAGS) {
    match b { "right" => (2, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP), "middle" => (3, MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP), _ => (1, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP) }
}
/// Left and right are swapped at a lower level when the owner set a left-handed mouse; undo that.
fn side(b: &str) -> &str {
    if unsafe { GetSystemMetrics(SM_SWAPBUTTON) } != 0 { match b { "left" => "right", "right" => "left", o => o } } else { b }
}
pub fn cursor() -> (i32, i32) { let mut p = POINT::default(); unsafe { let _ = GetCursorPos(&mut p); } (p.x, p.y) }
pub fn move_to(x: i32, y: i32) -> Result<(), String> { let (a, b) = abs(x, y); fire(&[mi(MV, a, b, 0)]) }
pub fn click(x: i32, y: i32, b: &str, count: u32) -> Result<(), String> {
    let (ax, ay) = abs(x, y); let (_, d, u) = btn(side(b));
    let mut v = vec![mi(MV, ax, ay, 0)];
    for _ in 0..count.clamp(1, 3) { v.push(mi(d, 0, 0, 0)); v.push(mi(u, 0, 0, 0)); }
    fire(&v)
}
pub fn wheel(x: i32, y: i32, dx: i32, dy: i32) -> Result<(), String> {
    let (ax, ay) = abs(x, y); let mut v = vec![mi(MV, ax, ay, 0)];
    if dy != 0 { v.push(mi(MOUSEEVENTF_WHEEL, 0, 0, dy)); } if dx != 0 { v.push(mi(MOUSEEVENTF_HWHEEL, 0, 0, dx)); }
    fire(&v)
}
pub fn drag(a: (i32, i32), b: (i32, i32), ms: u64) -> Result<(), String> { let r = pull(a, b, ms); if r.is_err() { release_all() } r } // whatever went wrong, the button comes up
fn pull(a: (i32, i32), b: (i32, i32), ms: u64) -> Result<(), String> {
    let (id, d, u) = btn(side("left")); let (ax, ay) = abs(a.0, a.1);
    *HELD_BTN.lock().unwrap() = Some(id);
    fire(&[mi(MV, ax, ay, 0), mi(d, 0, 0, 0)])?;
    let n = (ms / 8).max(4);
    for i in 1..=n {
        if !nap(ms / n) { release_all(); return Err(halt_reason().into()); }
        let f = |p: i32, q: i32| p + ((q - p) as i64 * i as i64 / n as i64) as i32;
        let (x, y) = abs(f(a.0, b.0), f(a.1, b.1)); fire(&[mi(MV, x, y, 0)])?;
    }
    if halted() { release_all(); return Err(halt_reason().into()); }
    fire(&[mi(u, 0, 0, 0)])?; *HELD_BTN.lock().unwrap() = None; Ok(())
}
/// The real key for a letter on an English keyboard: (key, with shift). None = has to go as Unicode: another language, an input method, a letter this keyboard does not have, a dead key, or Caps Lock.
fn real(c: char, front: isize) -> Option<(u16, bool)> { unsafe {
    let l = GetKeyboardLayout(GetWindowThreadProcessId(windows::Win32::Foundation::HWND(front as _), None)); if l.0 as usize & 0x3FF != 9 || !(' '..='~').contains(&c) || (c.is_ascii_alphabetic() && GetKeyState(VK_CAPITAL.0 as i32) & 1 != 0) { return None }
    let r = VkKeyScanExW(c as u16, l); let (k, m) = (r as u16 & 0xFF, r as u16 >> 8); if r == -1 || m > 1 || MapVirtualKeyExW(k as u32, MAPVK_VK_TO_CHAR, Some(l)) & 0x8000_0000 != 0 { return None } Some((k, m == 1))
} }
/// A sign that a Store program takes as a real key. They read Shift late, so what needs it goes another way.
pub fn quick(c: char, front: isize) -> bool { real(c, front).is_some_and(|(_, shift)| !shift) }
/// Types any language. Newlines and tabs become real keys, and so does English on an English keyboard: the new Notepad and other Store programs
/// mix up letters when a Unicode one comes before they have read the others ("Rice and dal" became "Rice lllllll"). What has to go as Unicode goes to them one letter at a time.
/// Checks for a pause every 8 characters. Stops too if another window comes to the front, so half a sentence never lands in the wrong program.
/// `arrived` waits until the program shows the text it is given; at the end too, so the next step does not overtake the last letters.
pub fn type_text(s: &str, front: isize, arrived: &mut dyn FnMut(&str)) -> Result<usize, (usize, String)> {
    let bad = || if halted() { Some(halt_reason()) } else if crate::win::glass(unsafe { GetForegroundWindow().0 as isize }) || unsafe { GetForegroundWindow().0 as isize } != front { Some("window_changed") } else { None };
    let mut v: Vec<INPUT> = Vec::with_capacity(40); let (mut done, mut pending) = (0, 0); let store = !crate::win::info(front).pkg.is_empty(); let mut sent = String::new(); // the line so far
    fn last(s: &str) -> &str { s.char_indices().rev().nth(23).map(|(k, _)| &s[k..]).unwrap_or(s) }
    let sc = |k: u16| unsafe { MapVirtualKeyW(k as u32, MAPVK_VK_TO_VSC) as u16 };
    for c in s.chars() {
        let key = real(c, front).filter(|(_, shift)| !(store && *shift)); // they read Shift late as well: "@ Rs 250!" became "2 rs 2501"
        let slow = store && key.is_none() && !matches!(c, '\r' | '\n' | '\t');
        if slow && pending > 0 { if let Some(b) = bad() { return Err((done, b.into())); } fire(&v).map_err(|e| (done, e))?; done += pending; pending = 0; v.clear() }
        if slow { arrived(last(&sent)) }
        match c {
            '\r' => {}
            '\n' => { v.push(ki(0x0D, 0x1C, KEYBD_EVENT_FLAGS(0))); v.push(ki(0x0D, 0x1C, KEYEVENTF_KEYUP)); }
            '\t' => { v.push(ki(0x09, 0x0F, KEYBD_EVENT_FLAGS(0))); v.push(ki(0x09, 0x0F, KEYEVENTF_KEYUP)); }
            _ if key.is_some() => { let (k, shift) = key.unwrap(); if shift { v.push(ki(0x10, 0x2A, KEYBD_EVENT_FLAGS(0))) } v.push(ki(k, sc(k), KEYBD_EVENT_FLAGS(0))); v.push(ki(k, sc(k), KEYEVENTF_KEYUP)); if shift { v.push(ki(0x10, 0x2A, KEYEVENTF_KEYUP)) } }
            c => { let mut b = [0u16; 2]; for u in c.encode_utf16(&mut b) { v.push(ki(0, *u, KEYEVENTF_UNICODE)); v.push(ki(0, *u, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP)); } }
        }
        if c == '\n' || c == '\r' { sent.clear() } else { sent.push(c) } pending += 1;
        if pending >= 8 || slow { if let Some(b) = bad() { return Err((done, b.into())); } fire(&v).map_err(|e| (done, e))?; done += pending; pending = 0; v.clear(); if store { arrived(last(&sent)) } }
    }
    if !v.is_empty() { if let Some(b) = bad() { return Err((done, b.into())); } fire(&v).map_err(|e| (done, e))?; done += pending; }
    arrived(last(&sent)); Ok(done)
}
pub fn vk(name: &str) -> Option<u16> {
    Some(match name.to_lowercase().as_str() {
        "ctrl" | "control" => 0x11, "shift" => 0x10, "alt" => 0x12, "win" | "meta" => 0x5B, "enter" | "return" => 0x0D, "esc" | "escape" => 0x1B, "tab" => 0x09, "space" => 0x20,
        "backspace" => 0x08, "delete" | "del" => 0x2E, "insert" => 0x2D, "home" => 0x24, "end" => 0x23, "pageup" => 0x21, "pagedown" => 0x22, "left" => 0x25, "up" => 0x26, "right" => 0x27, "down" => 0x28,
        "apps" | "menu" => 0x5D, "printscreen" => 0x2C, "plus" => 0xBB, "minus" => 0xBD, "comma" => 0xBC, "period" => 0xBE,
        "numplus" => 0x6B, "numminus" => 0x6D, "nummultiply" => 0x6A, "numdivide" => 0x6F, "numpoint" => 0x6E, "numenter" => 0x0D, // the number pad: the same on every keyboard language
        s if s.len() == 4 && s.starts_with("num") && s.as_bytes()[3].is_ascii_digit() => 0x60 + (s.as_bytes()[3] - b'0') as u16,
        s if s.starts_with('f') && s[1..].parse::<u16>().is_ok_and(|n| (1..=24).contains(&n)) => 0x6F + s[1..].parse::<u16>().unwrap(),
        s if s.chars().count() == 1 => { let c = s.chars().next().unwrap().to_ascii_uppercase(); if c.is_ascii_alphanumeric() { c as u16 } else { let r = unsafe { VkKeyScanW(c as u16) }; if r == -1 { return None } r as u16 & 0xFF } }
        _ => return None,
    })
}
fn ext(k: u16) -> KEYBD_EVENT_FLAGS { if matches!(k, 0x21..=0x28 | 0x2D | 0x2E | 0x5B | 0x5D) { KEYEVENTF_EXTENDEDKEY } else { KEYBD_EVENT_FLAGS(0) } }
pub fn chord(keys: &str) -> Result<(), String> {
    let ks: Vec<u16> = keys.split('+').map(|k| vk(k.trim()).ok_or(format!("unknown_key {k}"))).collect::<Result<_, _>>()?;
    let sc = |k: u16| unsafe { MapVirtualKeyW(k as u32, MAPVK_VK_TO_VSC) as u16 };
    let mut v: Vec<INPUT> = ks.iter().map(|k| ki(*k, sc(*k), ext(*k))).collect();
    v.extend(ks.iter().rev().map(|k| ki(*k, sc(*k), ext(*k) | KEYEVENTF_KEYUP)));
    *HELD_KEYS.lock().unwrap() = ks; let r = fire(&v); HELD_KEYS.lock().unwrap().clear(); r
}
pub fn holding() -> bool { HELD_BTN.lock().map(|b| b.is_some()).unwrap_or(false) }
/// Lets go of whatever we hold. Also called at start, in case an earlier helper was killed mid-press.
pub fn release_all() {
    let mut v = Vec::new();
    if let Ok(mut b) = HELD_BTN.lock() { if let Some(b) = b.take() { v.push(mi(match b { 2 => MOUSEEVENTF_RIGHTUP, 3 => MOUSEEVENTF_MIDDLEUP, _ => MOUSEEVENTF_LEFTUP }, 0, 0, 0)); } }
    if let Ok(mut k) = HELD_KEYS.lock() { for k in k.drain(..) { v.push(ki(k, 0, ext(k) | KEYEVENTF_KEYUP)); } }
    if !v.is_empty() { unsafe { SendInput(&v, std::mem::size_of::<INPUT>() as i32); } }
}
/// A harmless tagged event. Windows lets the process that sent the last input change the foreground window.
/// A move by zero may never reach the hook, so it is not used as proof that the hook lives.
pub fn nudge() { unsafe { SendInput(&[mi(MOUSEEVENTF_MOVE, 0, 0, 0)], std::mem::size_of::<INPUT>() as i32); } }
/// After a crash or a kill, Windows still believes our button or modifier is down. Lift whatever is down.
pub fn recover() { unsafe {
    let down = |k: u16| GetAsyncKeyState(k as i32) < 0; let mut v = vec![];
    if down(1) { v.push(mi(MOUSEEVENTF_LEFTUP, 0, 0, 0)) } if down(2) { v.push(mi(MOUSEEVENTF_RIGHTUP, 0, 0, 0)) }
    for k in [0xA0u16, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0x5B, 0x5C] { if down(k) { v.push(ki(k, 0, ext(k) | KEYEVENTF_KEYUP)) } }
    if !v.is_empty() { SendInput(&v, std::mem::size_of::<INPUT>() as i32); }
} }
