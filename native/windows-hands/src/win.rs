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

/// `app`: file name in small letters. `path` and `pkg` say which program it really is, asked of the running process: a title can say anything.
pub struct Info { pub title: String, pub app: String, pub path: String, pub pkg: String, pub class: String, pub pid: u32, pub rect: RECT }
pub fn info(h: isize) -> Info { unsafe {
    let w = HWND(h as _); let mut t = [0u16; 512]; let n = GetWindowTextW(w, &mut t) as usize; let mut c = [0u16; 128]; let k = GetClassNameW(w, &mut c) as usize;
    let mut pid = 0; GetWindowThreadProcessId(w, Some(&mut pid)); let mut r = RECT::default(); let _ = GetWindowRect(w, &mut r);
    let mut r2 = RECT::default(); if DwmGetWindowAttribute(w, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r2 as *mut _ as _, 16).is_ok() && r2.right > r2.left { r = r2 }
    let class = String::from_utf16_lossy(&c[..k]); let own = program(pid); let app = file(&own.0);
    // Store apps sit in a frame that belongs to Windows. The app itself is the process of the window inside; when that is not there, which app it is stays unknown.
    let (path, pkg) = if class == "ApplicationFrameWindow" { core(h).map(program).unwrap_or_default() } else { own };
    Info { title: String::from_utf16_lossy(&t[..n]), app, path, pkg, class, pid, rect: r }
} }
fn file(path: &str) -> String { path.rsplit('\\').next().unwrap_or("").to_lowercase() }
fn core(h: isize) -> Option<u32> { unsafe { let c = FindWindowExW(Some(HWND(h as _)), None, w!("Windows.UI.Core.CoreWindow"), None).ok()?; let mut p = 0; GetWindowThreadProcessId(c, Some(&mut p)); (p != 0).then_some(p) } }
/// Full path of the running file, and the Store package it belongs to ("" = none). Both empty when Windows does not say.
pub fn program(pid: u32) -> (String, String) { unsafe {
    let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return Default::default() };
    let mut b = [0u16; 1024]; let mut n = 1024; let r = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(b.as_mut_ptr()), &mut n);
    let mut f = [0u16; 256]; let mut k = 256; let g = windows::Win32::Storage::Packaging::Appx::GetPackageFamilyName(p, &mut k, Some(PWSTR(f.as_mut_ptr()))); let _ = CloseHandle(p);
    if r.is_err() { return Default::default() } (String::from_utf16_lossy(&b[..n as usize]), if g == ERROR_SUCCESS && k > 0 { String::from_utf16_lossy(&f[..k as usize - 1]) } else { String::new() })
} }
/// The program behind one control. A part drawn by another process (a web view, the frame's own title bar) is that other program, not the one around it.
pub fn behind(w: &Info, pid: u32) -> (String, String) {
    let same = pid == 0 && w.class != "ApplicationFrameWindow" || pid != 0 && (pid == w.pid && w.class != "ApplicationFrameWindow" || w.class == "ApplicationFrameWindow" && !w.path.is_empty() && program(pid) == (w.path.clone(), w.pkg.clone()));
    if same { (w.path.clone(), w.pkg.clone()) } else if pid != 0 { program(pid) } else { Default::default() }
}
/// Consoles, password windows and system tools. Nothing is ever pressed or typed there.
pub fn off_limits(w: &Info) -> bool {
    matches!(w.class.as_str(), "ConsoleWindowClass" | "CASCADIA_HOSTING_WINDOW_CLASS" | "PseudoConsoleWindow") || w.pkg.to_lowercase().starts_with("microsoft.sechealthui") || matches!(w.app.trim_end_matches(".exe"), "windowsterminal" | "wt" | "conhost" | "openconsole" | "cmd" | "powershell" | "pwsh" | "bash" | "wsl" | "mintty"
        | "credentialuibroker" | "consent" | "sechealthui" | "regedit" | "mmc" | "taskmgr" | "lockapp" | "logonui" | "1password" | "bitwarden" | "keepass" | "keepassxc" | "lastpass" | "dashlane")
}
/// 0x2000 = normal, 0x3000 = administrator. None = we were not allowed to look, which we treat as higher than ours.
pub fn integrity(pid: Option<u32>) -> Option<u32> { unsafe {
    let p = match pid { Some(p) => OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, p).ok()?, None => GetCurrentProcess() };
    let mut t = HANDLE::default(); let r = OpenProcessToken(p, TOKEN_QUERY, &mut t); if pid.is_some() { let _ = CloseHandle(p); } r.ok()?;
    let mut b = [0u64; 32]; let mut n = 0; let r = GetTokenInformation(t, TokenIntegrityLevel, Some(b.as_mut_ptr() as _), 256, &mut n); let _ = CloseHandle(t); r.ok()?;
    let sid = (*(b.as_ptr() as *const TOKEN_MANDATORY_LABEL)).Label.Sid; let c = *GetSidSubAuthorityCount(sid); Some(*GetSidSubAuthority(sid, c as u32 - 1))
} }
pub fn above_us(h: isize) -> bool { let mut pid = 0; unsafe { GetWindowThreadProcessId(HWND(h as _), Some(&mut pid)); } if pid == 0 { return false } match (integrity(Some(pid)), integrity(None)) { (Some(a), Some(b)) => a > b, (None, Some(_)) => true, _ => false } }
/// Command bar, glass display, and the helper's own pointer ring. Screen control never sees these, never reads them, and never clicks them.
pub fn glass(h: isize) -> bool { unsafe {
    if h == 0 { return false }
    let w = GetAncestor(HWND(h as _), GA_ROOT); let mut c = [0u16; 32]; let n = GetClassNameW(if w.0.is_null() { HWND(h as _) } else { w }, &mut c) as usize;
    matches!(String::from_utf16_lossy(&c[..n]).as_str(), "JarvisGlass" | "JarvisTop" | "JarvisOverlay")
} }
/// The window the owner is working in. If the command bar is in front, the first real window behind it.
pub fn work() -> isize { unsafe {
    let mut h = GetForegroundWindow();
    for _ in 0..40 { if h.0.is_null() { return 0 } if !glass(h.0 as isize) { return h.0 as isize } h = GetWindow(h, GW_HWNDNEXT).unwrap_or_default(); }
    0
} }
pub fn at(x: i32, y: i32) -> isize { unsafe {
    let p = POINT { x, y }; let mut h = GetAncestor(WindowFromPoint(p), GA_ROOT);
    // Layered click-through windows should already be skipped. If Windows still names the bar, take the window under it.
    for _ in 0..40 { if h.0.is_null() || !glass(h.0 as isize) { return h.0 as isize } h = GetWindow(h, GW_HWNDNEXT).unwrap_or_default(); if !h.0.is_null() { let mut r = RECT::default(); if GetWindowRect(h, &mut r).is_err() || p.x < r.left || p.x >= r.right || p.y < r.top || p.y >= r.bottom { h = GetAncestor(WindowFromPoint(p), GA_ROOT); if glass(h.0 as isize) { continue } return h.0 as isize } h = GetAncestor(h, GA_ROOT); } }
    0
} }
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
        if glass(w.0 as isize) { return TRUE }
        let ex = GetWindowLongPtrW(w, GWL_EXSTYLE) as u32; if ex & WS_EX_TOOLWINDOW.0 != 0 { return TRUE }
        let mut cloak = 0u32; let _ = DwmGetWindowAttribute(w, DWMWA_CLOAKED, &mut cloak as *mut _ as _, 4); if cloak != 0 { return TRUE }
        let i = info(w.0 as isize);
        v.push(json!({"hwnd":w.0 as isize,"title":i.title,"app":i.app,"path":i.path,"pkg":i.pkg,"class":i.class,"pid":i.pid,"min":IsIconic(w).as_bool(),"rect":[i.rect.left,i.rect.top,i.rect.right-i.rect.left,i.rect.bottom-i.rect.top],"admin":above_us(w.0 as isize)})); TRUE
    }
    let mut v: Vec<Value> = vec![]; let _ = EnumWindows(Some(cb), LPARAM(&mut v as *mut _ as isize)); json!({"front":work(),"windows":v})
} }
pub fn front(h: isize) -> std::result::Result<(), String> { unsafe {
    let w = HWND(h as _); if !IsWindow(Some(w)).as_bool() { return Err("no_window".into()) }
    if IsIconic(w).as_bool() { let _ = ShowWindow(w, SW_RESTORE); }
    if GetForegroundWindow() == w { return Ok(()) }
    // An open Start menu or search keeps every other window behind it. Esc closes it, as the owner would.
    let i = info(GetForegroundWindow().0 as isize); if matches!(i.app.as_str(), "searchhost.exe" | "searchapp.exe" | "startmenuexperiencehost.exe") { let _ = crate::input::chord("esc"); for _ in 0..30 { if GetForegroundWindow().0 as isize != 0 && info(GetForegroundWindow().0 as isize).app != i.app { break } std::thread::sleep(std::time::Duration::from_millis(10)) } }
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
        // What "Show desktop" in the taskbar's menu does. Without the Windows key: when something swallows the D, Windows opens the search instead.
        "desktop" => match FindWindowW(w!("Shell_TrayWnd"), None) { Ok(t) => PostMessageW(Some(t), WM_COMMAND, WPARAM(419), LPARAM(0)).map_err(|e| e.message())?, Err(_) => crate::input::chord("win+d")? },
        "left" | "right" | "top" | "bottom" | "topleft" | "topright" | "bottomleft" | "bottomright" | "center" | "next" => place(w, what)?, _ => return Err(format!("unknown window action {what}")) } Ok(())
} }
/// Puts a window on a half, a quarter or the middle of its screen, or in the middle of the next screen. By numbers, not with Windows key shortcuts: those depend on settings and open a chooser that takes the keyboard.
unsafe fn place(w: HWND, what: &str) -> std::result::Result<(), String> {
    if IsIconic(w).as_bool() || IsZoomed(w).as_bool() { let _ = ShowWindow(w, SW_RESTORE); }
    let area = |m: HMONITOR| { let mut i = MONITORINFO { cbSize: 40, ..Default::default() }; let _ = GetMonitorInfoW(m, &mut i); i.rcWork };
    let mut m = MonitorFromWindow(w, MONITOR_DEFAULTTONEAREST);
    if what == "next" { unsafe extern "system" fn cb(m: HMONITOR, _d: HDC, _r: *mut RECT, l: LPARAM) -> BOOL { (*(l.0 as *mut Vec<HMONITOR>)).push(m); TRUE }
        let mut v: Vec<HMONITOR> = vec![]; let _ = EnumDisplayMonitors(None, None, Some(cb), LPARAM(&mut v as *mut _ as isize)); if v.len() < 2 { return Err("one_screen".into()) } let k = v.iter().position(|x| *x == m).unwrap_or(0); m = v[(k + 1) % v.len()]; }
    let a = area(m); let (aw, ah) = (a.right - a.left, a.bottom - a.top); let mut r = RECT::default(); GetWindowRect(w, &mut r).map_err(|e| e.message())?; let (ww, wh) = ((r.right - r.left).min(aw), (r.bottom - r.top).min(ah));
    let (x, y, cx, cy) = if matches!(what, "center" | "next") { (a.left + (aw - ww) / 2, a.top + (ah - wh) / 2, ww, wh) } else {
        let (l, rt, t, b) = (what.ends_with("left"), what.ends_with("right"), what.starts_with("top"), what.starts_with("bottom")); let cx = if l || rt { aw / 2 } else { aw }; let cy = if t || b { ah / 2 } else { ah }; (if rt { a.right - cx } else { a.left }, if b { a.bottom - cy } else { a.top }, cx, cy) };
    // Windows adds an invisible border. Without it two halves would leave a gap.
    let mut v = RECT::default(); let edge = if DwmGetWindowAttribute(w, DWMWA_EXTENDED_FRAME_BOUNDS, &mut v as *mut _ as _, 16).is_ok() && v.right > v.left { (v.left - r.left, v.top - r.top, r.right - v.right, r.bottom - v.bottom) } else { (0, 0, 0, 0) };
    let (x, y, cx, cy) = (x - edge.0, y - edge.1, cx + edge.0 + edge.2, cy + edge.1 + edge.3);
    // A program that has only just started sets its own size once more. Told again a few times; one that cannot be that size keeps its own.
    for n in 0..4 { SetWindowPos(w, None, x, y, cx, cy, SWP_NOZORDER | SWP_NOACTIVATE).map_err(|e| e.message())?; if n > 0 || !crate::state::nap(120) { let mut r = RECT::default(); let _ = GetWindowRect(w, &mut r); if (r.left, r.top, r.right - r.left, r.bottom - r.top) == (x, y, cx, cy) { break } } if !crate::state::nap(60) { break } }
    Ok(())
}
