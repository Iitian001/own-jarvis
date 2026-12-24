//! Click-through pointer ring and highlight box. Never takes focus, hidden from our own screenshots.
use std::sync::atomic::{AtomicIsize, Ordering::*};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub enum Cmd { Pointer(i32, i32), Box(RECT), Hide }
static TX: Mutex<Option<Sender<Cmd>>> = Mutex::new(None);
pub static HW: [AtomicIsize; 2] = [AtomicIsize::new(0), AtomicIsize::new(0)];
static TID: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
pub static ON: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(true);

pub fn cmd(c: Cmd) { if let Some(t) = TX.lock().unwrap().as_ref() { let _ = t.send(c); unsafe { let _ = PostThreadMessageW(TID.load(Relaxed), WM_APP, WPARAM(0), LPARAM(0)); } } }
pub fn pointer(x: i32, y: i32) { if ON.load(Relaxed) { cmd(Cmd::Pointer(x, y)) } }
unsafe extern "system" fn wp(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT { if m == WM_NCHITTEST { return LRESULT(-1) } DefWindowProcW(h, m, w, l) }
/// Uploads one premultiplied BGRA picture; f(x, y) gives the alpha of the accent colour.
unsafe fn paint(h: HWND, x: i32, y: i32, w: i32, ht: i32, f: &dyn Fn(i32, i32) -> u32) {
    let sdc = GetDC(None); let dc = CreateCompatibleDC(Some(sdc));
    let bi = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: 40, biWidth: w, biHeight: -ht, biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() };
    let mut p = std::ptr::null_mut(); if let Ok(b) = CreateDIBSection(Some(dc), &bi, DIB_RGB_COLORS, &mut p, None, 0) {
        let px = std::slice::from_raw_parts_mut(p as *mut u32, (w * ht) as usize);
        for j in 0..ht { for i in 0..w { let a = f(i, j); if a > 0 { px[(j * w + i) as usize] = a << 24 | (0x22 * a / 255) << 16 | (0xC8 * a / 255) << 8 | (0xFF * a / 255) } } }
        let o = SelectObject(dc, b.into());
        let _ = UpdateLayeredWindow(h, Some(sdc), Some(&POINT { x, y }), Some(&SIZE { cx: w, cy: ht }), Some(dc), Some(&POINT::default()), COLORREF(0), Some(&BLENDFUNCTION { BlendOp: 0, BlendFlags: 0, SourceConstantAlpha: 255, AlphaFormat: 1 }), ULW_ALPHA);
        SelectObject(dc, o); let _ = DeleteObject(b.into());
    }
    let _ = DeleteDC(dc); ReleaseDC(None, sdc); let _ = ShowWindow(h, SW_SHOWNOACTIVATE);
}
pub fn start() {
    let (tx, rx) = channel(); *TX.lock().unwrap() = Some(tx);
    std::thread::spawn(move || unsafe {
        let c = w!("JarvisOverlay"); RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(wp), lpszClassName: c, ..Default::default() });
        let mut h = [HWND::default(); 2];
        for k in 0..2 { h[k] = CreateWindowExW(WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST, c, w!("Jarvis"), WS_POPUP, 0, 0, 1, 1, None, None, None, None).unwrap_or_default();
            let _ = SetWindowDisplayAffinity(h[k], WDA_EXCLUDEFROMCAPTURE); HW[k].store(h[k].0 as isize, SeqCst) }
        TID.store(windows::Win32::System::Threading::GetCurrentThreadId(), SeqCst);
        let mut m = MSG::default(); let mut drawn = false;
        while GetMessageW(&mut m, None, 0, 0).as_bool() {
            if m.message != WM_APP { DispatchMessageW(&m); continue }
            let (mut last_p, mut last_b, mut hide) = (None, None, false); // only the newest of each matters
            while let Ok(c) = rx.try_recv() { match c { Cmd::Pointer(x, y) => { last_p = Some((x, y)); hide = false } Cmd::Box(r) => { last_b = Some(r); hide = false } Cmd::Hide => { hide = true; last_p = None; last_b = None } } }
            if hide { for w in h { let _ = ShowWindow(w, SW_HIDE); } }
            if let Some((x, y)) = last_p {
                if !drawn { drawn = true; paint(h[0], x - 18, y - 18, 36, 36, &|i, j| { let d = (((i - 18) * (i - 18) + (j - 18) * (j - 18)) as f32).sqrt(); if d < 3.0 { 255 } else if d < 13.0 { 40 } else if d < 16.5 { 230 } else { 0 } }) }
                else { let _ = SetWindowPos(h[0], Some(HWND_TOPMOST), x - 18, y - 18, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOREDRAW); }
            }
            if let Some(r) = last_b { let (w, t) = (r.right - r.left + 8, r.bottom - r.top + 8); if w > 0 && t > 0 && w < 9000 && t < 9000 { paint(h[1], r.left - 4, r.top - 4, w, t, &|i, j| if i < 4 || j < 4 || i >= w - 4 || j >= t - 4 { 220 } else { 0 }) } }
        }
    });
}
