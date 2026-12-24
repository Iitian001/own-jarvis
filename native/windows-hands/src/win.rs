//! Windows, monitors, integrity level.
use serde_json::{json, Value};
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Dwm::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Security::*;
use windows::Win32::System::StationsAndDesktops::*;
use windows::Win32::System::Threading::*;
use windows::Win32::UI::HiDpi::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub struct Info { pub title: String, pub app: String, pub class: String, pub pid: u32, pub rect: RECT }
pub fn info(h: isize) -> Info { unsafe {
    let w = HWND(h as _); let mut t = [0u16; 512]; let n = GetWindowTextW(w, &mut t) as usize; let mut c = [0u16; 128]; let k = GetClassNameW(w, &mut c) as usize;
    let mut pid = 0; GetWindowThreadProcessId(w, Some(&mut pid)); let mut r = RECT::default(); let _ = GetWindowRect(w, &mut r);
    let mut r2 = RECT::default(); if DwmGetWindowAttribute(w, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r2 as *mut _ as _, 16).is_ok() && r2.right > r2.left { r = r2 }
    Info { title: String::from_utf16_lossy(&t[..n]), app: exe(pid), class: String::from_utf16_lossy(&c[..k]), pid, rect: r }
} }
pub fn exe(pid: u32) -> String { unsafe {
    let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return String::new() };
    let mut b = [0u16; 600]; let mut n = 600; let r = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(b.as_mut_ptr()), &mut n); let _ = CloseHandle(p);
    if r.is_err() { return String::new() } String::from_utf16_lossy(&b[..n as usize]).rsplit('\\').next().unwrap_or("").to_lowercase()
} }
/// 0x2000 = normal, 0x3000 = administrator. None = we were not allowed to look, which we treat as higher than ours.
pub fn integrity(pid: Option<u32>) -> Option<u32> { unsafe {
    let p = match pid { Some(p) => OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, p).ok()?, None => GetCurrentProcess() };
    let mut t = HANDLE::default(); let r = OpenProcessToken(p, TOKEN_QUERY, &mut t); if pid.is_some() { let _ = CloseHandle(p); } r.ok()?;
    let mut b = [0u64; 32]; let mut n = 0; let r = GetTokenInformation(t, TokenIntegrityLevel, Some(b.as_mut_ptr() as _), 256, &mut n); let _ = CloseHandle(t); r.ok()?;
    let sid = (*(b.as_ptr() as *const TOKEN_MANDATORY_LABEL)).Label.Sid; let c = *GetSidSubAuthorityCount(sid); Some(*GetSidSubAuthority(sid, c as u32 - 1))
} }
pub fn above_us(h: isize) -> bool { let mut pid = 0; unsafe { GetWindowThreadProcessId(HWND(h as _), Some(&mut pid)); } if pid == 0 { return false } match (integrity(Some(pid)), integrity(None)) { (Some(a), Some(b)) => a > b, (None, Some(_)) => true, _ => false } }
pub fn at(x: i32, y: i32) -> isize { unsafe { GetAncestor(WindowFromPoint(POINT { x, y }), GA_ROOT).0 as isize } }
/// False on the lock screen and on the administrator prompt, where no program of ours can see or act.
pub fn normal_desktop() -> bool { unsafe {
    let Ok(d) = OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_ACCESS_FLAGS(1)) else { return false };
    let mut b = [0u16; 64]; let mut n = 0; let r = GetUserObjectInformationW(HANDLE(d.0), UOI_NAME, Some(b.as_mut_ptr() as _), 128, Some(&mut n)); let _ = CloseDesktop(d);
    r.is_ok() && String::from_utf16_lossy(&b).trim_end_matches('\0').eq_ignore_ascii_case("default")
} }
pub fn list() -> Value { unsafe {
    unsafe extern "system" fn cb(w: HWND, l: LPARAM) -> BOOL {
        let v = &mut *(l.0 as *mut Vec<Value>);
        if !IsWindowVisible(w).as_bool() || GetWindowTextLengthW(w) == 0 { return TRUE }
        let ex = GetWindowLongPtrW(w, GWL_EXSTYLE) as u32; if ex & WS_EX_TOOLWINDOW.0 != 0 { return TRUE }
        let mut cloak = 0u32; let _ = DwmGetWindowAttribute(w, DWMWA_CLOAKED, &mut cloak as *mut _ as _, 4); if cloak != 0 { return TRUE }
        let i = info(w.0 as isize);
        v.push(json!({"hwnd":w.0 as isize,"title":i.title,"app":i.app,"class":i.class,"pid":i.pid,"min":IsIconic(w).as_bool(),"rect":[i.rect.left,i.rect.top,i.rect.right-i.rect.left,i.rect.bottom-i.rect.top],"admin":above_us(w.0 as isize)})); TRUE
    }
    let mut v: Vec<Value> = vec![]; let _ = EnumWindows(Some(cb), LPARAM(&mut v as *mut _ as isize)); json!({"front":GetForegroundWindow().0 as isize,"windows":v})
} }
pub fn front(h: isize) -> std::result::Result<(), String> { unsafe {
    let w = HWND(h as _); if !IsWindow(Some(w)).as_bool() { return Err("no_window".into()) }
    if IsIconic(w).as_bool() { let _ = ShowWindow(w, SW_RESTORE); }
    if GetForegroundWindow() == w { return Ok(()) }
    crate::input::nudge(); let _ = SetForegroundWindow(w);
    let t = std::time::Instant::now(); let mut tries = 0; while GetForegroundWindow() != w { let ms = t.elapsed().as_millis(); if ms > 400 { return Err("not_activated".into()) }
        if ms >= 60 && tries == 0 { tries = 1; let me = GetCurrentThreadId(); let f = GetWindowThreadProcessId(GetForegroundWindow(), None); let on = f != 0 && f != me && windows::Win32::System::Threading::AttachThreadInput(me, f, true).as_bool(); let _ = BringWindowToTop(w); let _ = SetForegroundWindow(w); if on { let _ = windows::Win32::System::Threading::AttachThreadInput(me, f, false); } }
        if ms >= 200 && tries == 1 { tries = 2; SwitchToThisWindow(w, true) } std::thread::sleep(std::time::Duration::from_millis(1)) }
    Ok(())
} }
pub fn monitors() -> Value { unsafe {
    unsafe extern "system" fn cb(m: HMONITOR, _d: HDC, _r: *mut RECT, l: LPARAM) -> BOOL {
        let v = &mut *(l.0 as *mut Vec<Value>); let mut i = MONITORINFO { cbSize: 40, ..Default::default() }; let _ = GetMonitorInfoW(m, &mut i); let (mut x, mut y) = (96, 96); let _ = GetDpiForMonitor(m, MDT_EFFECTIVE_DPI, &mut x, &mut y);
        let r = i.rcMonitor; v.push(json!({"rect":[r.left,r.top,r.right-r.left,r.bottom-r.top],"scale":x as f64/96.0,"main":i.dwFlags&1==1})); TRUE }
    let mut v: Vec<Value> = vec![]; let _ = EnumDisplayMonitors(None, None, Some(cb), LPARAM(&mut v as *mut _ as isize)); Value::Array(v)
} }

/// Minimise, maximise, restore, ask a window to close (it may still ask to save), or show the desktop.
pub fn arrange(h: isize, what: &str) -> std::result::Result<(), String> { unsafe {
    let w = HWND(h as _); if what != "desktop" && !IsWindow(Some(w)).as_bool() { return Err("no_window".into()) }
    match what { "min" => { let _ = ShowWindowAsync(w, SW_MINIMIZE); } "max" => { let _ = ShowWindowAsync(w, SW_MAXIMIZE); } "restore" => { let _ = ShowWindowAsync(w, SW_RESTORE); }
        "close" => PostMessageW(Some(w), WM_CLOSE, WPARAM(0), LPARAM(0)).map_err(|e| e.to_string())?,
        "desktop" => crate::input::chord("win+d")?, _ => return Err(format!("unknown window action {what}")) } Ok(())
} }
