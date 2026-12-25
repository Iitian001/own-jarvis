//! Wake Chrome, Edge and Electron so UI Automation can read the page.
//! Those apps keep the renderer tree asleep until an assistive tool asks for it.
//! We send WM_GETOBJECT to each Chrome_RenderWidgetHostHWND, wait until a Document exists, then the caller reads.
//! We never set the global screen-reader flag, and we never start a browser with a debug port.
use crate::eyes::Uia;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::WindowsAndMessaging::*;

/// Chromium's renderer window. Chrome, Edge, Electron, WhatsApp Desktop (WebView2) and new Teams all use this class.
pub const RENDER_WIDGET: &str = "Chrome_RenderWidgetHostHWND";
/// WebView2 host. WhatsApp Desktop is WinUI with the page in this window; new Teams is the same.
pub fn is_webview_host(class: &str) -> bool { class == "Chrome_WidgetWin_0" || class == "Chrome_WidgetWin_1" }
/// WM_GETOBJECT. Asking this of the render widget is what makes Chromium build the page tree.
pub const WM_GETOBJECT_MSG: u32 = 0x003D;
/// OBJID_CLIENT as LPARAM (-4). Chromium answers this with the page's IAccessible and turns accessibility on.
pub const OBJID_CLIENT_LPARAM: isize = -4;
/// UiaRootObjectId (-25). What a UI Automation client asks for.
pub const UIA_ROOT_OBJECT_ID: isize = -25;
/// How long to wait for a Document after the wake, in milliseconds.
pub const WAIT_MS: u64 = 2000;

pub fn is_render_widget(class: &str) -> bool { class == RENDER_WIDGET }
pub fn needs_wake_class(class: &str) -> bool { is_render_widget(class) || is_webview_host(class) }

fn class_of(h: HWND) -> String { unsafe {
    let mut c = [0u16; 64]; let n = GetClassNameW(h, &mut c) as usize; String::from_utf16_lossy(&c[..n])
} }

/// Every Chromium render widget under this window, including nested ones (a page inside a page).
pub fn widgets(root: isize) -> Vec<isize> { unsafe {
    let mut v: Vec<isize> = Vec::new();
    unsafe extern "system" fn cb(w: HWND, l: LPARAM) -> BOOL {
        let v = &mut *(l.0 as *mut Vec<isize>);
        if v.len() < 16 && needs_wake_class(&class_of(w)) { v.push(w.0 as isize) }
        TRUE
    }
    if root != 0 { let _ = EnumChildWindows(Some(HWND(root as _)), Some(cb), LPARAM(&mut v as *mut _ as isize)); }
    v
} }

/// Blocking SendMessageW. A field report found SendMessageTimeoutW did not wake Chromium; only the blocking call did.
/// The send runs on its own thread so a hung window cannot freeze the helper.
fn poke_one(h: isize) {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        unsafe {
            let w = HWND(h as _);
            let _ = SendMessageW(w, WM_GETOBJECT_MSG, Some(WPARAM(0)), Some(LPARAM(OBJID_CLIENT_LPARAM)));
            let _ = SendMessageW(w, WM_GETOBJECT_MSG, Some(WPARAM(0)), Some(LPARAM(UIA_ROOT_OBJECT_ID)));
        }
        let _ = tx.send(());
    });
    let _ = rx.recv_timeout(Duration::from_millis(800));
}

/// Send the wake to every render widget of this window. Returns how many widgets were found.
pub fn wake(h: isize) -> usize {
    let found = widgets(h);
    for w in &found { poke_one(*w) }
    found.len()
}

fn document_exists(u: &Uia, h: isize) -> bool { unsafe {
    let Ok(el) = u.0.ElementFromHandle(HWND(h as _)) else { return false };
    let Ok(cond) = u.0.CreatePropertyCondition(UIA_ControlTypePropertyId, &VARIANT::from(UIA_DocumentControlTypeId.0)) else { return false };
    el.FindFirst(TreeScope_Descendants, &cond).is_ok()
} }

/// Wait until UI Automation shows a Document, or until the wait runs out. True when a Document was seen.
pub fn wait_document(u: &Uia, h: isize, ms: u64) -> bool {
    let start = Instant::now();
    loop {
        if document_exists(u, h) { return true }
        if start.elapsed() >= Duration::from_millis(ms) { return false }
        std::thread::sleep(Duration::from_millis(20));
    }
}

/// Last time we woke this window. A page that never shows a Document must not make every later read wait two seconds.
static WOKE: Mutex<Option<HashMap<isize, Instant>>> = Mutex::new(None);

/// If this window is Chrome, Edge, Electron, WhatsApp Desktop or Teams, wake the renderer, wait for a Document, then return so the caller can read.
/// A window that already shows a Document is left alone. A window with no Chromium or WebView2 child is not one of those, so nothing is sent. Qt apps such as Telegram Desktop are read as they are.
pub fn ready(u: &Uia, h: isize) {
    if h == 0 || widgets(h).is_empty() { return }
    if document_exists(u, h) {
        if let Ok(mut g) = WOKE.lock() { if let Some(m) = g.as_mut() { m.remove(&h); } }
        return
    }
    let recent = WOKE.lock().ok().and_then(|g| g.as_ref().and_then(|m| m.get(&h).copied())).is_some_and(|t| t.elapsed() < Duration::from_millis(400));
    wake(h);
    if let Ok(mut g) = WOKE.lock() {
        let m = g.get_or_insert_with(HashMap::new);
        if m.len() > 32 { m.clear() }
        m.insert(h, Instant::now());
    }
    if !recent { let _ = wait_document(u, h, WAIT_MS); }
}
