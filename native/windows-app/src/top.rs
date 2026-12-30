//! On top of every program: the command bar (Ctrl+Alt+Space) and the glass display that shows what Jarvis does. A process of its own, started by side.rs.
//! None of these windows can be clicked by a program: clicks fall through to what is under them, and only the owner's real hands count (real.rs).
//! Nothing runs while nothing is shown: one thread waits for the server, one for the shortcut.
use crate::{conf::log, keys::Question, draw::{self, Bar, EDGE}, glow::{self, Core}, live::{self, In, Live}, pal::{self, Mood, Pal}, pic::{Art, Pic}, real::{self, Hit, Id, Want, Zone}, side, work::{self, Is, Kind, Shape, Show, Work}};
use serde_json::{json, Value};
use std::{cell::Cell, collections::VecDeque, sync::{Arc, Mutex}, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use windows::{core::*, Win32::{Foundation::*, Graphics::{Dwm::*, Gdi::*}, System::{DataExchange::*, LibraryLoader::GetModuleHandleW, Memory::*, Ole::CF_UNICODETEXT, Threading::*}, UI::{HiDpi::*, Input::{Ime::ImmDisableIME, KeyboardAndMouse::*, *}, WindowsAndMessaging::*}}};

const M_LIVE: u32 = WM_APP + 1; const M_HIT: u32 = WM_APP + 2; const M_FOCUS: u32 = WM_APP + 3; const M_PLACE: u32 = WM_APP + 4;
const T_TICK: usize = 1;
pub const KEYS: &str = "Ctrl+Alt+Space";
/// So long the same conversation goes on when the bar opens again.
const SAME: Duration = Duration::from_secs(600);
/// A question must have stood there this long before a yes counts, so nobody says yes to something that has only just come.
const LOOK: Duration = Duration::from_millis(700);
const LONG: usize = 4000; const PASTE: usize = 200_000;
thread_local! { static MAIN: Cell<isize> = const { Cell::new(0) }; /** the small Jarvis, the only window here that a mouse can touch */ static SMALL: Cell<isize> = const { Cell::new(0) }; }

/* ---------- small things of Windows ---------- */
/// Ctrl+Alt+Space as Windows wants it.
pub fn chord(t: &str) -> Option<(HOT_KEY_MODIFIERS, u32)> {
    let mut m = HOT_KEY_MODIFIERS(0); let mut key = None;
    for p in t.split('+').map(str::trim) { match p.to_ascii_lowercase().as_str() { "ctrl" => m |= MOD_CONTROL, "alt" => m |= MOD_ALT, "shift" => m |= MOD_SHIFT, "win" => m |= MOD_WIN, k => { if key.is_some() { return None } key = Some(match k { "space" => 32, _ if k.len() == 1 && k.as_bytes()[0].is_ascii_alphanumeric() => k.to_ascii_uppercase().as_bytes()[0] as u32, _ => { let n: u32 = k.strip_prefix('f')?.parse().ok()?; if !(1..=12).contains(&n) { return None } 111 + n } }) } } }
    let two = [MOD_CONTROL, MOD_ALT, MOD_SHIFT, MOD_WIN].iter().filter(|x| m.0 & x.0 != 0).count() >= 2; (two && m.0 & (MOD_CONTROL | MOD_ALT | MOD_WIN).0 != 0).then_some((m, key?))
}
fn monitor(h: HWND) -> (HMONITOR, [i32; 4], [i32; 4], f32) { unsafe {
    let mut p = POINT::default(); let _ = GetCursorPos(&mut p); let m = if h.is_invalid() { MonitorFromPoint(p, MONITOR_DEFAULTTOPRIMARY) } else { MonitorFromWindow(h, MONITOR_DEFAULTTOPRIMARY) }; let mut i = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() }; let _ = GetMonitorInfoW(m, &mut i);
    let (mut x, mut y) = (96, 96); let _ = GetDpiForMonitor(m, MDT_EFFECTIVE_DPI, &mut x, &mut y); let r = |r: RECT| [r.left, r.top, r.right, r.bottom]; (m, r(i.rcWork), r(i.rcMonitor), (x as f32 / 96.0).clamp(1.0, 5.0))
} }
unsafe extern "system" fn proc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    let tell = |m: u32| { let _ = PostMessageW(Some(HWND(MAIN.get() as _)), m, WPARAM(0), LPARAM(0)); };
    match m { WM_NCHITTEST if h.0 as isize == SMALL.get() => LRESULT(HTCLIENT as isize), WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize), WM_MOUSEACTIVATE => LRESULT(MA_NOACTIVATE as isize), WM_SETFOCUS | WM_KILLFOCUS => { tell(M_FOCUS); LRESULT(0) } WM_DISPLAYCHANGE | WM_DPICHANGED | WM_SETTINGCHANGE => { tell(M_PLACE); LRESULT(0) } WM_ERASEBKGND => LRESULT(1), WM_CLOSE | WM_CHAR | WM_SYSCHAR | WM_SYSCOMMAND => LRESULT(0), _ => DefWindowProcW(h, m, w, l) }
}
/// A window that is only a picture. `front`: may have the keyboard.
fn pane(inst: HINSTANCE, front: bool) -> Result<HWND> { unsafe {
    let ex = WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_TOPMOST; let h = CreateWindowExW(if front { ex } else { ex | WS_EX_NOACTIVATE }, w!("JarvisGlass"), w!("Jarvis"), WS_POPUP, 0, 0, 1, 1, None, None, Some(inst), None)?;
    // Jarvis's own look at the screen (and every other picture of it) does not contain these windows.
    if let Err(e) = SetWindowDisplayAffinity(h, WDA_EXCLUDEFROMCAPTURE) { log(&format!("pictures of the screen will show the glass: {e}")) } Ok(h)
} }
fn show(h: HWND) { unsafe { let _ = SetWindowPos(h, Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOOWNERZORDER); } }
fn question(e: &Value) -> Option<Question> { let s = |k: &str| e[k].as_str().filter(|s| !s.is_empty()).map(String::from); Some(Question { id: s("id")?, digest: s("digest")? }) }
fn hide(h: HWND) { unsafe { let _ = ShowWindow(h, SW_HIDE); } }
/// Is this the window with the page of Jarvis?
fn ours(h: HWND) -> bool { unsafe { let mut c = [0u16; 16]; let n = GetClassNameW(h, &mut c) as usize; String::from_utf16_lossy(&c[..n]) == "JarvisApp" } }
/// Does this window fill the whole screen, like a film or a game? One with a title line is only made big: he stays.
fn whole(r: [i32; 4], full: [i32; 4], title: bool) -> bool { r == full || !title && r[0] <= full[0] && r[1] <= full[1] && r[2] >= full[2] && r[3] >= full[3] }
unsafe extern "system" fn shut_menu(_: HWND, _: u32, _: usize, _: u32) { unsafe { let _ = EndMenu(); } }
fn front() -> HWND { unsafe { GetForegroundWindow() } }
/// Brings a window to the front. After the shortcut Windows allows it at once; the other ways are for a click in the bar or a wish from the page.
fn raise(h: HWND) -> bool { unsafe {
    let _ = SetForegroundWindow(h); if front() == h { return true } let f = front(); let t = GetWindowThreadProcessId(f, None); let me = GetCurrentThreadId();
    if t != 0 && t != me && !IsHungAppWindow(f).as_bool() && AttachThreadInput(me, t, true).as_bool() { let _ = BringWindowToTop(h); let _ = SetForegroundWindow(h); let _ = AttachThreadInput(me, t, false); }
    for _ in 0..20 { if front() == h { return true } std::thread::sleep(Duration::from_millis(5)) } false
} }
/// The program the owner was in. The desktop, the taskbar and hidden windows (the menu next to the clock) are none: then the first real window behind them.
fn before(f: HWND) -> HWND { unsafe {
    let fits = |h: HWND| { let mut c = [0u16; 64]; let n = GetClassNameW(h, &mut c) as usize; let c = String::from_utf16_lossy(&c[..n]); let mut cloak = 0u32; let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloak as *mut _ as _, 4); IsWindowVisible(h).as_bool() && !IsIconic(h).as_bool() && cloak == 0 && GetWindowTextLengthW(h) > 0 && GetWindowLongPtrW(h, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 == 0 && !matches!(c.as_str(), "Progman" | "WorkerW" | "#32769" | "Shell_TrayWnd" | "JarvisGlass") };
    if !f.is_invalid() && fits(f) { return f } let mut h = GetTopWindow(None).unwrap_or_default(); for _ in 0..500 { if h.is_invalid() { break } if fits(h) { return h } h = GetWindow(h, GW_HWNDNEXT).unwrap_or_default() } GetShellWindow()
} }
fn clip() -> Option<String> { unsafe { OpenClipboard(None).ok()?; let t = GetClipboardData(CF_UNICODETEXT.0 as u32).ok().and_then(|d| { let g = HGLOBAL(d.0); let p = GlobalLock(g) as *const u16; if p.is_null() { return None } let n = GlobalSize(g) / 2; let s = std::slice::from_raw_parts(p, n); let t = String::from_utf16_lossy(&s[..s.iter().position(|c| *c == 0).unwrap_or(n)]); let _ = GlobalUnlock(g); Some(t) }); let _ = CloseClipboard(); t } }
fn to_clip(t: &str) { unsafe { let u: Vec<u16> = t.encode_utf16().chain([0]).collect(); let Ok(g) = GlobalAlloc(GMEM_MOVEABLE, u.len() * 2) else { return }; let p = GlobalLock(g) as *mut u16; if p.is_null() { return } std::ptr::copy_nonoverlapping(u.as_ptr(), p, u.len()); let _ = GlobalUnlock(g); if OpenClipboard(Some(HWND(MAIN.get() as _))).is_ok() { let _ = EmptyClipboard(); if SetClipboardData(CF_UNICODETEXT.0 as u32, Some(HANDLE(g.0))).is_err() { let _ = GlobalFree(Some(g)); } let _ = CloseClipboard(); } else { let _ = GlobalFree(Some(g)); } } }

/* ---------- the text field ---------- */
/// What the owner types. Places count in UTF-16, as Windows does.
#[derive(Default)]
pub struct Field { pub t: Vec<u16>, pub from: usize, pub at: usize, old: Vec<(Vec<u16>, usize)> }
/// Belongs to the letter before it: second half of an emoji, accents, vowel signs of Indian scripts, joiners.
fn joined(c: u16) -> bool { matches!(c, 0xDC00..=0xDFFF | 0x0300..=0x036F | 0x0900..=0x0903 | 0x093A..=0x094F | 0x0951..=0x0957 | 0x0981..=0x0983 | 0x09BC..=0x09CD | 0x0A3C..=0x0A4D | 0x0ABC..=0x0ACD | 0x0B82 | 0x0BBE..=0x0BCD | 0x0C3E..=0x0C4D | 0x0CBC..=0x0CCD | 0x0D3E..=0x0D4D | 0x200C | 0x200D | 0xFE0E | 0xFE0F) }
impl Field {
    pub fn text(&self) -> String { String::from_utf16_lossy(&self.t) }
    fn sel(&self) -> (usize, usize) { (self.from.min(self.at), self.from.max(self.at)) }
    pub fn set(&mut self, t: &str) { self.keep(); self.t = t.encode_utf16().collect(); self.go(self.t.len(), false) }
    fn keep(&mut self) { if self.old.last().is_none_or(|o| o.0 != self.t) { self.old.push((self.t.clone(), self.at)); if self.old.len() > 100 { self.old.remove(0); } } }
    pub fn undo(&mut self) { while let Some((t, at)) = self.old.pop() { if t != self.t { self.t = t; self.go(at, false); return } } }
    pub fn go(&mut self, at: usize, more: bool) { self.at = at.min(self.t.len()); if !more { self.from = self.at } }
    pub fn put(&mut self, s: &str) -> bool { let u: Vec<u16> = s.replace("\r\n", "\n").encode_utf16().filter(|c| *c == 10 || *c >= 32 && *c != 127).collect(); let (a, b) = self.sel(); if self.t.len() - (b - a) + u.len() > LONG { return false } self.keep(); let n = a + u.len(); self.t.splice(a..b, u); self.go(n, false); true }
    pub fn picked(&self) -> String { let (a, b) = self.sel(); String::from_utf16_lossy(&self.t[a..b]) }
    pub fn left(&self, word: bool) -> usize { let mut i = self.at; if word { while i > 0 && self.t[i - 1] <= 32 { i -= 1 } while i > 0 && self.t[i - 1] > 32 { i -= 1 } } else if i > 0 { i -= 1; while i > 0 && (joined(self.t[i]) || self.t[i - 1] == 0x200D) { i -= 1 } } i }
    pub fn right(&self, word: bool) -> usize { let n = self.t.len(); let mut i = self.at; if word { while i < n && self.t[i] > 32 { i += 1 } while i < n && self.t[i] <= 32 { i += 1 } } else if i < n { i += 1; while i < n && (joined(self.t[i]) || self.t[i - 1] == 0x200D) { i += 1 } } i }
    pub fn cut(&mut self, to: usize) { let (a, b) = if self.from != self.at { self.sel() } else { (to.min(self.at), to.max(self.at)) }; if a == b { return } self.keep(); self.t.drain(a..b); self.go(a, false) }
}

/* ---------- everything together ---------- */
struct Cfg { bar: bool, glass: bool, /** the small Jarvis on the desktop */ pal: bool, keys: String }
/// How much room he needs around his middle, and how long half his length is, in points.
const ROOM: f32 = 132.0; const HALF: f32 = 78.0;
/// Without anything to do he falls asleep after this: one picture that stays, and no work for the processor.
const SLEEP: Duration = Duration::from_secs(90);
/// A shape stays at least this long, so quick steps do not flicker.
const HOLD: Duration = Duration::from_millis(1500);
/// The small Jarvis: his window, where he is and where he belongs.
struct Small { win: HWND, pal: Pal, pic: Option<Pic>, on: bool, /** his middle now, and how fast */ at: (f32, f32), v: (f32, f32), /** where the owner put him */ home: Option<(i32, i32)>, area: [i32; 4], s: f32, /** the owner holds him: where he took him */ held: Option<((i32, i32), (i32, i32), bool)>, woke: Instant, drawn: Option<Instant>, shape: (Mood, Option<pal::Tool>, usize, Option<Instant>), mark: Option<([i32; 4], Instant)>, steps: usize, through: bool, /** the bar was opened with a click on him */ bar: bool, shut: Option<Instant> }
#[derive(Default)]
struct Open { on: bool, field: Field, talk: String, last: Option<Instant>, /** the program that was in front */ was: isize, pasted: Vec<String>, error: String, scroll: f32, max: f32, follow: bool, focus: bool, drawn: Option<Instant>, dirty: bool, since: Option<Instant>, pic: Option<Pic>, core: [f32; 3], at: (i32, i32), zones: Vec<(Id, [f32; 4])>, s: f32, area: [i32; 4], home: HMONITOR, said: Vec<String>, back: usize }
#[derive(Default)]
struct Glass { on: bool, pic: Option<Pic>, core: [f32; 3], at: (i32, i32), zones: Vec<(Id, [f32; 4])>, s: f32, scroll: f32, max: f32, /** the question, and since when it stands there */ ask: String, since: Option<Instant>, /** the owner saw all of it */ read: bool, /** what was answered; nothing can be pressed any more */ sent: Option<String>, seen: Option<(Show, String, f32, String, HMONITOR, bool)>, /** the server lets our own Ctrl+Alt+Y and N answer this one */ keys: Option<Question>, /** what the server knows of the question here */ told: Value }
struct Top { main: HWND, bar: HWND, glass: HWND, mark: HWND, edges: [HWND; 4], art: Art, live: Arc<Live>, news: Arc<Mutex<VecDeque<In>>>, work: Work, cfg: Cfg, /** the shortcut that works now */ hot: String, why: String, b: Open, g: Glass, bcore: Core, gcore: Core, tick: u32, step: Instant, /** the target that is marked: its time and how it was drawn */ m: (Option<Instant>, f32), edge: Option<(HMONITOR, String)>, watching: bool, /** Windows refused the hooks, and when */ deaf: Option<Instant>, typing: bool, p: Small }

/// Runs until the program that started us is gone.
pub fn run(parent: u32) -> Result<()> { unsafe {
    std::thread::spawn(move || { if let Ok(p) = OpenProcess(PROCESS_SYNCHRONIZE, false, parent) { WaitForSingleObject(p, INFINITE); } std::process::exit(0) });
    let _ = ImmDisableIME(0); // an input method would swallow every key before we see it; without it at least the plain letters arrive
    let inst: HINSTANCE = GetModuleHandleW(None)?.into(); for c in [side::CLASS, w!("JarvisGlass"), w!("JarvisOverlay")] { RegisterClassExW(&WNDCLASSEXW { style: CS_DBLCLKS, cbSize: size_of::<WNDCLASSEXW>() as u32, lpfnWndProc: Some(proc), hInstance: inst, hCursor: LoadCursorW(None, IDC_ARROW)?, lpszClassName: c, ..Default::default() }); }
    let main = CreateWindowExW(WS_EX_TOOLWINDOW, side::CLASS, w!("Jarvis"), WS_POPUP, 0, 0, 0, 0, None, None, Some(inst), None)?; MAIN.set(main.0 as isize);
    let news: Arc<Mutex<VecDeque<In>>> = Default::default(); let (n, h) = (news.clone(), main.0 as isize);
    let live = Live::start(move |i| { let mut q = n.lock().unwrap_or_else(|e| e.into_inner()); q.push_back(i); if q.len() == 1 { let _ = PostMessageW(Some(HWND(h as _)), M_LIVE, WPARAM(0), LPARAM(0)); } });
    let was = side::read(); let cfg = Cfg { bar: was["bar"] != false, glass: was["glass"] != false, pal: was["pal"] != false, keys: was["wish"].as_str().filter(|k| chord(k).is_some()).unwrap_or(KEYS).into() };
    let small = CreateWindowExW(WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE, w!("JarvisOverlay"), w!("Jarvis"), WS_POPUP, 0, 0, 1, 1, None, None, Some(inst), None)?; SMALL.set(small.0 as isize); let _ = SetWindowDisplayAffinity(small, WDA_EXCLUDEFROMCAPTURE); let home = was["at"].as_array().and_then(|a| Some((a.first()?.as_i64()? as i32, a.get(1)?.as_i64()? as i32)));
    let p = Small { win: small, pal: Pal::new(), pic: None, on: false, at: (0.0, 0.0), v: (0.0, 0.0), home, area: [0; 4], s: 1.0, held: None, woke: Instant::now(), drawn: None, shape: (Mood::Offline, None, 0, None), mark: None, steps: 0, through: false, bar: false, shut: None };
    let mut t = Top { main, bar: pane(inst, true)?, glass: pane(inst, false)?, mark: pane(inst, false)?, edges: [pane(inst, false)?, pane(inst, false)?, pane(inst, false)?, pane(inst, false)?], art: Art::new()?, live, news, work: Work::new(), cfg, hot: String::new(), why: String::new(), b: Open::default(), g: Glass::default(), bcore: Core::new(), gcore: Core::new(), tick: 0, step: Instant::now(), m: (None, 0.0), edge: None, watching: false, deaf: None, typing: false, p };
    if let Some(theme) = was["theme"].as_str() { t.work.theme = theme.into() } t.keys(); t.place(); let _ = t.draw_bar(); t.b.pic = None; t.b.drawn = None; /* the first picture takes long: letters and drawing tools are loaded */ log(&format!("ready, {}", if t.hot.is_empty() { "without a shortcut" } else { &t.hot }));
    draw::ALONE.set(t.cfg.pal); t.update();
    let mut m = MSG::default(); while GetMessageW(&mut m, None, 0, 0).as_bool() {
        if m.hwnd == t.main && m.message == side::show_msg() { t.open(); continue }
        match m.message {
            WM_HOTKEY => t.toggle(), M_LIVE => t.events(), M_HIT => { for h in real::hits() { t.hit(h) } } M_FOCUS => t.focus(), M_PLACE => { t.p.area = [0; 4]; t.edge = None; t.g.seen = None; if t.b.on { t.place(); t.b.dirty = true } }
            WM_TIMER if m.hwnd == t.main => {} // `update` below does the rest
            WM_KEYDOWN | WM_SYSKEYDOWN if m.hwnd == t.bar => t.key(&m), WM_LBUTTONDOWN | WM_LBUTTONUP | WM_LBUTTONDBLCLK | WM_MOUSEMOVE | WM_RBUTTONUP if m.hwnd == t.p.win => t.touch(&m),
            _ => { DispatchMessageW(&m); continue }
        } t.update()
    } Ok(())
} }

impl Top {
    /* ---------- settings and the shortcut ---------- */
    fn keys(&mut self) { unsafe {
        let _ = UnregisterHotKey(Some(self.main), 1); self.hot.clear(); self.why.clear(); if self.cfg.bar {
            let with = |k: &str| if k.contains("Shift") { None } else { let (a, b) = k.rsplit_once('+')?; Some(format!("{a}+Shift+{b}")) }; let wish = self.cfg.keys.clone(); let more = [Some(wish.clone()), with(&wish)];
            for k in more.into_iter().flatten() { if let Some((m, v)) = chord(&k) { if RegisterHotKey(Some(self.main), 1, m | MOD_NOREPEAT, v).is_ok() { self.hot = k; break } } }
            if self.hot.is_empty() { self.why = format!("Another program already uses {wish}, so the command bar has no shortcut. Choose another one in Settings, On top.") } else if self.hot != wish { self.why = format!("Another program already uses {wish}, so the command bar opens with {}. You can choose another one in Settings, On top.", self.hot) }
        }
        self.work.keys = self.hot.clone(); let was = side::read(); if !self.why.is_empty() { log(&self.why) } self.note(); if !self.why.is_empty() && was["why"] != json!(self.why) { side::main_window(4) } self.report()
    } }
    /// For the next start, before the server answers, and for the menu next to the clock.
    fn note(&self) { let v = json!({"bar": self.cfg.bar, "glass": self.cfg.glass, "pal": self.cfg.pal, "at": self.p.home.map(|h| [h.0, h.1]), "wish": self.cfg.keys, "keys": self.hot, "why": self.why, "theme": self.work.theme}); if side::read() != v { side::write(&v) } }
    fn report(&self) { self.live.send(json!({"type": "overlay.status", "keys": self.hot, "why": self.why, "bar": self.cfg.bar, "glass": self.cfg.glass, "eyes": true})); }
    fn settings(&mut self, v: &Value) {
        let o = &v["overlay"]; if o.is_object() { let keys = o["keys"].as_str().filter(|k| chord(k).is_some()).unwrap_or(KEYS).to_string(); let (bar, glass) = (o["bar"] != false, o["glass"] != false); let new = bar != self.cfg.bar || keys != self.cfg.keys || (bar && !self.why.is_empty()); let off = self.cfg.bar && !bar; let pal = o["pal"] != false; if pal != self.cfg.pal { draw::ALONE.set(pal); self.g.seen = None; self.b.dirty = true; self.p.woke = Instant::now() } self.cfg = Cfg { bar, glass, pal, keys }; if off { self.close(true) } if new { self.keys() } else { self.report() } }
    }

    /* ---------- news from the server ---------- */
    fn events(&mut self) {
        let l = std::mem::take(&mut *self.news.lock().unwrap_or_else(|e| e.into_inner())); let now = Instant::now();
        for i in l { let t = match i { In::Lost => { self.work.lost(now); self.g.keys = None; self.g.told = Value::Null; self.g.sent = None; self.b.dirty = true; continue } In::Event(t) => t }; let Ok(e) = serde_json::from_str::<Value>(&t) else { continue };
            match e["type"].as_str().unwrap_or("") { "overlay" => { match e["do"].as_str().unwrap_or("") { "bar" => self.open(), "small" => side::main_window(5), "big" => { self.close(true); side::main_window(1) } _ => self.close(true) } self.p.woke = now; continue } "overlay.keys" => { self.g.keys = question(&e); continue } "overlay.read" => { if question(&e).is_some_and(|q| self.g.on && self.g.ask == format!("{} {}", q.id, q.digest)) { self.read(200.0) } continue } "hello" | "settings" => { self.settings(&e["settings"]); if e["type"] == "hello" { self.typing = false; self.g.keys = None; self.g.told = Value::Null } } _ => {} }
            if self.work.hear(&e, now) { self.b.dirty = true } if matches!(e["type"].as_str(), Some("hello" | "settings")) { self.note() }
            if let Some(t) = self.work.error.take() { if self.g.sent.is_some() { self.g.sent = Some(t) } else if self.b.on { self.b.error = t; self.b.dirty = true } }
        }
        self.focus();
        // The work is on the screen now: the bar makes room, and the glass display goes on. Not when the owner has opened it again to say or stop something.
        if self.b.on && !self.b.focus && self.cfg.glass && self.b.field.t.is_empty() && self.b.pasted.is_empty() && self.work.of(&self.b.talk).is_some_and(|t| t.screen && t.end.is_none()) { self.close(true) }
    }

    /* ---------- the bar ---------- */
    fn toggle(&mut self) { if self.b.on && front() == self.bar { self.close(true) } else { self.open() } }
    fn open(&mut self) {
        let f = front(); if f != self.bar { self.b.was = before(f).0 as isize }
        if !self.b.on {
            if self.b.talk.is_empty() || self.b.last.is_none_or(|t| t.elapsed() > SAME) { self.b.talk = live::uuid() } self.b.on = true; self.b.error.clear(); self.listen(); /* first of all: the owner may type at once */ self.b.follow = true; self.b.scroll = 0.0; self.b.back = 0; self.place(); self.b.dirty = true; self.b.since = Some(Instant::now()); unsafe { let _ = SetWindowPos(self.bar, None, -32000, -32000, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE); } /* what it showed the last time must not flash up at the old place */ show(self.bar); // see-through until it is drawn, but the keys land here from now on
        }
        if !raise(self.bar) { log("Windows kept another program in front of the bar") } self.focus(); if self.b.pic.is_none() && !self.draw_bar() { side::main_window(1); self.close(false) }
    }
    fn place(&mut self) { let (m, area, _, s) = monitor(HWND(self.b.was as _)); self.b.home = m; self.b.area = area; self.b.s = s; self.b.pic = None }
    /// `back`: the program from before gets the keyboard again.
    fn close(&mut self, back: bool) { if !self.b.on { return } if back { self.give_back() } self.b.on = false; self.p.bar = false; self.p.shut = Some(Instant::now()); self.b.pic = None; self.b.zones.clear(); self.b.last = Some(Instant::now()); hide(self.bar); self.focus() }
    fn give_back(&mut self) { unsafe {
        if front() != self.bar { return } let w = HWND(self.b.was as _); let ok = IsWindow(Some(w)).as_bool() && IsWindowVisible(w).as_bool() && !IsIconic(w).as_bool(); let to = if ok { w } else { before(HWND::default()) }; let _ = SetForegroundWindow(to);
        for _ in 0..40 { if front() != self.bar { break } std::thread::sleep(Duration::from_millis(5)) } show(self.bar); if self.g.on { show(self.glass) } self.focus()
    } }
    /// While the owner types here, work on the screen holds still: its keys would land in the bar.
    fn focus(&mut self) { let on = self.b.on && front() == self.bar; if on != self.b.focus { self.b.focus = on; self.b.dirty = true } if on != self.typing && self.live.send(json!({"type": "overlay.typing", "on": on})) { self.typing = on } if on && self.g.on { show(self.glass) /* a question stays above the bar, or a click on the bar could mean yes */ } }
    fn ask_server(&mut self, v: Value) -> bool { let ok = self.live.send(v); if !ok { self.b.error = "Jarvis does not answer yet. It is starting, or starting again.".into(); self.b.dirty = true } ok }
    fn send(&mut self) {
        let text = self.b.field.text().trim().to_string(); self.b.dirty = true; if text.is_empty() && self.b.pasted.is_empty() { return } if self.work.halted { self.b.error = "Everything is switched off. Open Jarvis to turn it back on.".into(); return }
        if !self.work.online { self.b.error = "Jarvis is still starting. Your sentence stays here; press Enter again in a moment.".into(); return }
        self.give_back(); // before the sentence goes: Jarvis works in the program that is in front then
        let mut m = json!({"type": "chat.send", "conversationId": self.b.talk, "text": text, "clientId": live::uuid(), "source": "typed"}); if !self.b.pasted.is_empty() { m["pasted"] = json!(self.b.pasted) }
        if self.ask_server(m) { self.b.error.clear(); self.b.field = Field::default(); self.b.pasted.clear(); if !text.is_empty() && self.b.said.last() != Some(&text) { self.b.said.push(text); if self.b.said.len() > 50 { self.b.said.remove(0); } } self.b.back = 0; self.b.follow = true; self.b.last = Some(Instant::now()) }
    }
    fn paste(&mut self) {
        let Some(t) = clip() else { return }; if t.chars().count() > 400 || t.trim().lines().count() > 3 { // the same as in the page: a long text counts as text from outside, not as the owner's words
            if t.encode_utf16().count() > PASTE { self.b.error = "That is too long to paste. Save it as a file and ask Jarvis to read it.".into() } else if self.b.pasted.len() >= 3 { self.b.error = "Three pasted texts are the most at once.".into() } else { self.b.pasted.push(t) }
        } else if !self.b.field.put(&t) { self.b.error = "The sentence is getting too long.".into() }
    }
    /// A key for the bar. Only one that a real hand pressed.
    fn key(&mut self, m: &MSG) { unsafe {
        let scan = (m.lParam.0 >> 16) as u32 & 0x1ff; if !self.b.on || !real::pressed(scan) { return } let held = |k: VIRTUAL_KEY| GetKeyState(k.0 as i32) < 0; let (ctrl, alt, shift) = (held(VK_CONTROL), held(VK_MENU), held(VK_SHIFT)); let only = ctrl && !alt; let f = &mut self.b.field; self.b.dirty = true; self.b.since = Some(Instant::now());
        match VIRTUAL_KEY(m.wParam.0 as u16) {
            VK_ESCAPE => return self.close(true), VK_F4 if alt => return self.close(true), VK_RETURN if shift => { f.put("\n"); } VK_RETURN => return self.send(),
            VK_BACK => { let to = f.left(ctrl); f.cut(to) } VK_DELETE => { let to = f.right(ctrl); f.cut(to) } VK_LEFT => { let to = f.left(ctrl); f.go(to, shift) } VK_RIGHT => { let to = f.right(ctrl); f.go(to, shift) }
            VK_HOME => { let to = if ctrl { 0 } else { f.t[..f.at].iter().rposition(|c| *c == 10).map_or(0, |i| i + 1) }; f.go(to, shift) } VK_END => { let to = if ctrl { f.t.len() } else { f.t[f.at..].iter().position(|c| *c == 10).map_or(f.t.len(), |i| i + f.at) }; f.go(to, shift) }
            k @ (VK_UP | VK_DOWN) => self.line(k == VK_UP, shift), k @ (VK_PRIOR | VK_NEXT) => self.scroll_bar(if k == VK_PRIOR { -200.0 } else { 200.0 }),
            VK_A if only => { f.from = 0; f.at = f.t.len() } VK_Z if only => f.undo(), VK_V if only => self.paste(), k @ (VK_C | VK_X) if only => { let t = f.picked(); if !t.is_empty() { to_clip(&t); if k == VK_X { let to = f.at; f.cut(to) } } }
            _ if only => {} k => { let mut st = [0u8; 256]; let _ = GetKeyboardState(&mut st); let mut b = [0u16; 8]; let n = ToUnicodeEx(k.0 as u32, scan & 0xff, &st, &mut b, 0, Some(GetKeyboardLayout(0))); if n > 0 { let t = String::from_utf16_lossy(&b[..n as usize]); if t.chars().all(|c| !c.is_control()) && !self.b.field.put(&t) { self.b.error = "The sentence is getting too long.".into() } } }
        }
    } }
    /// Up and down: from line to line, and past the first line to the sentences from before.
    fn line(&mut self, up: bool, more: bool) {
        let t = self.b.field.text(); if let Ok((l, _, _)) = draw::field(&self.art, &t) { let (mut x, mut y, mut m) = (0.0, 0.0, Default::default()); unsafe { if l.l.HitTestTextPosition(self.b.field.at as u32, false, &mut x, &mut y, &mut m).is_ok() { let to = if up { y - 13.0 } else { y + 40.0 }; if to > 0.0 && to < l.h { let to = self.spot(&l, x, to); return self.b.field.go(to, more) } } } }
        let n = self.b.said.len(); if up && self.b.back < n && (t.is_empty() || self.b.back > 0) { self.b.back += 1 } else if !up && self.b.back > 0 { self.b.back -= 1 } else { return } let t = if self.b.back == 0 { String::new() } else { self.b.said[n - self.b.back].clone() }; self.b.field.set(&t)
    }
    fn spot(&self, l: &crate::pic::Text, x: f32, y: f32) -> usize { let (mut late, mut inside, mut m) = (BOOL(0), BOOL(0), Default::default()); unsafe { if l.l.HitTestPoint(x, y, &mut late, &mut inside, &mut m).is_err() { return self.b.field.at } } m.textPosition as usize + if late.as_bool() { m.length as usize } else { 0 } }
    fn scroll_bar(&mut self, by: f32) { let to = (self.b.scroll + by).clamp(0.0, self.b.max); self.b.follow = to >= self.b.max - 1.0; self.b.scroll = to; self.b.dirty = true }
    /// The conversation goes on in the big window.
    fn big(&mut self) { let id = self.b.talk.clone(); let known = self.work.of(&id).is_some(); raise(self.bar); if known { self.live.send(json!({"type": "overlay.open", "conversationId": id})); } side::main_window(1); self.close(false) }

    fn hit(&mut self, h: Hit) {
        self.b.dirty = true; match h {
            Hit::Esc => { if self.b.on { self.close(true) } }
            Hit::Away => { let t = self.work.of(&self.b.talk); if self.b.on && self.b.field.t.is_empty() && self.b.pasted.is_empty() && t.is_none_or(|t| t.end.is_some()) { self.close(false) } }
            Hit::Key(yes, q) => { self.live.send(json!({"type": "overlay.key", "id": q.id, "digest": q.digest, "yes": yes})); } // the server decides
            Hit::Wheel(w, d) if w == self.glass.0 as isize => self.read(d as f32 * -0.5), Hit::Wheel(_, d) => self.scroll_bar(d as f32 * -0.5),
            Hit::Click(id, _, p) => match id {
                Id::Yes => self.answer(true), Id::No => self.answer(false), Id::Open => self.big(), Id::Stop => { self.ask_server(json!({"type": "stop.all"})); }
                Id::Mic => { self.give_back(); self.b.error.clear(); self.b.last = Some(Instant::now()); let id = self.b.talk.clone(); self.ask_server(json!({"type": "overlay.talk", "conversationId": id})); }
                Id::Chip(i) => { if (i as usize) < self.b.pasted.len() { self.b.pasted.remove(i as usize); } }
                Id::Field => { let f = front(); if f != self.bar { self.b.was = before(f).0 as isize } raise(self.bar); self.focus(); let t = self.b.field.text(); if let Ok((l, x, y)) = draw::field(&self.art, &t) { let to = self.spot(&l, (p.x - self.b.at.0) as f32 / self.b.s - x, (p.y - self.b.at.1) as f32 / self.b.s - y + draw::caret(&l, self.b.field.at as u32).2); self.b.field.go(to, false) } self.b.since = Some(Instant::now()) }
                Id::Body | Id::Pane => {}
            },
        }
    }

    /* ---------- the small Jarvis ---------- */
    /// The owner's mouse on him. What a program makes up does not count, and while Jarvis itself has the mouse every click goes through him.
    fn touch(&mut self, m: &MSG) { unsafe {
        let mut from = INPUT_MESSAGE_SOURCE::default(); if !cfg!(feature = "practice") && GetCurrentInputMessageSource(&mut from).is_ok() && from.originId == IMO_INJECTED { return } let now = Instant::now(); let p = (m.pt.x, m.pt.y); self.p.woke = now;
        match m.message {
            WM_LBUTTONDOWN => { SetCapture(self.p.win); self.p.held = Some((p, (p.0 - self.p.at.0 as i32, p.1 - self.p.at.1 as i32), false)) }
            WM_MOUSEMOVE => self.carry(p), WM_LBUTTONUP => self.drop(p),
            WM_LBUTTONDBLCLK => { self.p.held = None; self.close(false); side::main_window(1) }
            WM_RBUTTONUP => self.menu(p), _ => {}
        }
    } }
    fn carry(&mut self, p: (i32, i32)) { if let Some((a, off, moved)) = self.p.held { if moved || (p.0 - a.0).abs().max((p.1 - a.1).abs()) as f32 > 5.0 * self.p.s { self.p.held = Some((a, off, true)); self.p.at = ((p.0 - off.0) as f32, (p.1 - off.1) as f32); self.p.v = (0.0, 0.0) } } }
    /// Let go: moved, he stays there. Not moved, it was a click: the bar comes, or goes when it was there.
    fn drop(&mut self, p: (i32, i32)) {
        self.carry(p); let held = self.p.held.take(); unsafe { let _ = ReleaseCapture(); } match held { Some((_, _, true)) => { self.p.home = Some((self.p.at.0 as i32, self.p.at.1 as i32)); self.p.area = [0; 4]; self.g.seen = None; self.note() } Some(_) if self.b.on || self.p.shut.is_some_and(|t| t.elapsed() < Duration::from_millis(400)) => self.close(true), Some(_) if self.cfg.bar => { self.p.bar = true; self.open() } Some(_) => side::main_window(1), None => {} }
    }
    fn menu(&mut self, p: (i32, i32)) { unsafe {
        let Ok(m) = CreatePopupMenu() else { return }; for (id, t) in [(1, "Open Jarvis"), (2, "Write to Jarvis"), (3, "Talk to Jarvis"), (4, "Stop everything"), (0, ""), (5, "Hide me (say \"show yourself\" to bring me back)")] { if t.is_empty() { let _ = AppendMenuW(m, MF_SEPARATOR, 0, None); } else if id != 2 || self.cfg.bar { let _ = AppendMenuW(m, MF_STRING, id, &HSTRING::from(t)); } } let _ = SetMenuDefaultItem(m, 1, 0);
        let was = front(); let _ = SetForegroundWindow(self.main); let clock = SetTimer(None, 0, 10_000, Some(shut_menu)); /* nothing else here moves while a menu is open, also no question */ let id = TrackPopupMenu(m, TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_NONOTIFY, p.0, p.1, None, self.main, None).0; let _ = KillTimer(None, clock); let _ = PostMessageW(Some(self.main), WM_NULL, WPARAM(0), LPARAM(0)); let _ = DestroyMenu(m); if id != 1 && !was.is_invalid() && was != self.main { let _ = SetForegroundWindow(was); }
        match id { 1 => side::main_window(1), 2 => { self.p.bar = true; self.open() } 3 => { if self.b.talk.is_empty() || self.b.last.is_none_or(|t| t.elapsed() > SAME) { self.b.talk = live::uuid() } self.b.last = Some(Instant::now()); let id = self.b.talk.clone(); self.ask_server(json!({"type": "overlay.talk", "conversationId": id})); } 4 => { self.ask_server(json!({"type": "stop.all"})); } 5 => { self.ask_server(json!({"type": "overlay.pal", "on": false})); } _ => {} }
    } }
    /// The owner looks at something that fills the whole screen, or at our own window, where the big one is.
    fn away(&self) -> bool { unsafe {
        let f = front(); if f.is_invalid() { return false } if ours(f) { return !self.work.using_screen() } let mut c = [0u16; 32]; let n = GetClassNameW(f, &mut c) as usize; if matches!(String::from_utf16_lossy(&c[..n]).as_str(), "Progman" | "WorkerW" | "#32769" | "Shell_TrayWnd" | "JarvisGlass" | "JarvisOverlay" | "JarvisTop") { return false }
        let (m, _, full, _) = monitor(f); let mine = MonitorFromPoint(POINT { x: self.p.at.0 as i32, y: self.p.at.1 as i32 }, MONITOR_DEFAULTTONEAREST); let mut r = RECT::default(); m == mine && GetWindowRect(f, &mut r).is_ok() && whole([r.left, r.top, r.right, r.bottom], full, GetWindowLongPtrW(f, GWL_STYLE) as u32 & WS_CAPTION.0 == WS_CAPTION.0) && !self.work.using_screen() && self.work.asks.is_empty() && !matches!(self.work.voice.as_str(), "listening" | "hearing")
    } }
    /// Moves him, and draws him when it is time. The answer: how soon he wants to be looked at again, in milliseconds.
    fn small(&mut self, now: Instant) -> u32 {
        if !self.cfg.pal { if self.p.on { self.p.on = false; hide(self.p.win); self.p.pic = None } return 0 }
        if self.p.area == [0; 4] { // the first time, or the screens have changed
            let h = self.p.home; let m = unsafe { MonitorFromPoint(h.map_or(POINT::default(), |h| POINT { x: h.0, y: h.1 }), if h.is_some() { MONITOR_DEFAULTTONEAREST } else { MONITOR_DEFAULTTOPRIMARY }) }; let mut i = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() }; let (mut x, mut y) = (96, 96); unsafe { let _ = GetMonitorInfoW(m, &mut i); let _ = GetDpiForMonitor(m, MDT_EFFECTIVE_DPI, &mut x, &mut y); }
            self.p.area = [i.rcWork.left, i.rcWork.top, i.rcWork.right, i.rcWork.bottom]; self.p.s = (x as f32 / 96.0).clamp(1.0, 5.0); self.p.pic = None; if self.p.at == (0.0, 0.0) { let c = self.rest(); self.p.at = (c.0 as f32, c.1 as f32) }
        }
        // He follows the pointer itself: Windows does not always say when it left him, or that the button was let go.
        if self.p.held.is_some() { unsafe { let mut p = POINT::default(); let down = [VK_LBUTTON, VK_RBUTTON].iter().any(|k| GetAsyncKeyState(k.0 as i32) < 0); if GetCursorPos(&mut p).is_ok() { if down { self.carry((p.x, p.y)) } else { self.drop((p.x, p.y)) } } } }
        if self.p.held.is_none() && self.away() { if self.p.on { self.p.on = false; hide(self.p.win) } self.p.drawn = None; return 400 }
        // Jarvis has the mouse: its clicks must reach the program under him.
        let through = self.work.using_screen(); if through != self.p.through { self.p.through = through; unsafe { let e = GetWindowLongPtrW(self.p.win, GWL_EXSTYLE); SetWindowLongPtrW(self.p.win, GWL_EXSTYLE, if through { e | WS_EX_TRANSPARENT.0 as isize } else { e & !(WS_EX_TRANSPARENT.0 as isize) }); } }
        let calm = self.work.calm; let (mut mood, tool, jobs) = self.work.mood(now); let old = self.p.shape; if mood != Mood::Idle || self.b.on { self.p.woke = now } if mood == Mood::Idle && now.duration_since(self.p.woke) > SLEEP { mood = Mood::Asleep }
        let quick = matches!(mood, Mood::Ask | Mood::Listen | Mood::Offline); let hold = !quick && old.1.is_some() && tool != old.1 && old.3.is_some_and(|t| now.duration_since(t) < HOLD); let new = !hold && (mood, tool, jobs) != (old.0, old.1, old.2); if new { self.p.shape = (mood, tool, jobs, if tool == old.1 { old.3 } else { Some(now) }); self.p.pal.be(mood, tool, jobs) }
        let steps = self.work.turns.last().map_or(0, |t| t.steps.len()); if steps > self.p.steps { self.p.pal.next() } self.p.steps = steps;
        // Beside the place he works on, never over it. Then home.
        let r = (ROOM * self.p.s) as i32; if let Some(m) = self.work.mark.as_ref().filter(|_| through) { self.p.mark = Some((m.rect, now)) } else if !through { self.p.mark = None }
        let home = self.rest(); let to = if calm { home } else { self.p.mark.and_then(|m| pal::near(self.p.area, m.0, (r as f32 * 0.72) as i32)).unwrap_or(home) }; let (dx, dy) = (to.0 as f32 - self.p.at.0, to.1 as f32 - self.p.at.1); let mut flies = self.p.held.is_none() && (dx.hypot(dy) > 1.0 || self.p.v.0.hypot(self.p.v.1) > 12.0);
        if flies && (calm || !self.p.on) { self.p.at = (to.0 as f32, to.1 as f32); self.p.v = (0.0, 0.0); flies = false }
        let first = self.p.pic.is_none() || !self.p.on; let busy = !matches!(mood, Mood::Idle | Mood::Asleep | Mood::Offline); let moves = flies || self.p.held.is_some() || !self.p.pal.settled(); let sleepy = mood == Mood::Asleep && now.duration_since(self.p.woke) > SLEEP + Duration::from_secs(4);
        let want = if calm || (sleepy && !moves) { 400 } else if moves || busy { 33 } else { 80 }; let since = self.p.drawn.map_or(1.0, |t| now.duration_since(t).as_secs_f32()); if !first && !new && !moves && (calm || sleepy) { return want } if !first && !new && since * 1000.0 < want as f32 - 9.0 { return want }
        let dt = since.min(0.1); if flies { let mut left = dt; while left > 0.0 { let d = left.min(0.016); left -= d; let p = &mut self.p; p.v.0 += ((to.0 as f32 - p.at.0) * 46.0 - p.v.0 * 12.5) * d; p.v.1 += ((to.1 as f32 - p.at.1) * 46.0 - p.v.1 * 12.5) * d; p.at.0 += p.v.0 * d; p.at.1 += p.v.1 * d } }
        if calm { self.p.pal.settle() } else { self.p.pal.step(dt) } let (n, s) = (2 * r, self.p.s); let p = &mut self.p; if p.pic.as_ref().is_none_or(|q| q.w != n) { match Pic::new(&self.art, n, n, 1.0) { Ok(q) => p.pic = Some(q), Err(e) => { log(&format!("the small Jarvis could not be drawn: {e}")); return 1000 } } }
        if let Some(q) = p.pic.as_mut() { p.pal.draw(q.px(), n as usize, HALF * s, s, self.work.theme()); q.put(p.win, (p.at.0 as i32 - r, p.at.1 as i32 - r), 255, false) } p.drawn = Some(now); if !p.on { p.on = true; show(p.win) } want
    }
    /// His place on the desktop: where the owner put him, else at the lower right. Part of his light may stand outside, he may not.
    fn rest(&self) -> (i32, i32) { let k = (ROOM * self.p.s * 0.78) as i32; let a = self.p.area; pal::inside(a, self.p.home.unwrap_or((a[2], a[3])), k) }

    /* ---------- a question ---------- */
    fn read(&mut self, by: f32) { self.g.scroll = (self.g.scroll + by).clamp(0.0, self.g.max); if self.g.scroll >= self.g.max - 1.0 { self.g.read = true } }
    fn answer(&mut self, yes: bool) {
        let Some(a) = self.work.asks.first() else { return }; if !self.g.on || self.g.sent.is_some() || self.g.ask != format!("{} {}", a.id, a.digest) || self.g.since.is_none_or(|t| t.elapsed() < LOOK) { return }
        if yes && !self.g.read { return self.read(200.0) } // the end of a long question has to be seen first
        let v = json!({"type": "approval.answer", "id": a.id, "digest": a.digest, "yes": yes, "via": "click"}); self.g.sent = Some(if self.live.send(v) { if yes { "Allowed. Jarvis goes on.".into() } else { "Not allowed.".into() } } else { "Jarvis does not answer. Nothing was allowed.".into() })
    }

    /* ---------- drawing ---------- */
    /// After every message: shows, moves or hides what is needed, and asks for the next picture only when something moves.
    fn update(&mut self) {
        let now = Instant::now(); let dt = now.duration_since(self.step).as_secs_f32().min(0.1); self.step = now; let small = self.small(now); self.draw_glass(now); self.draw_mark(now); self.draw_edges();
        if self.b.on { let blink = self.b.focus && self.b.since.is_some_and(|t| t.elapsed().as_millis() / 530 != t.elapsed().saturating_sub(Duration::from_secs_f32(dt)).as_millis() / 530); if (self.b.dirty || blink) && self.b.drawn.is_none_or(|t| t.elapsed() > Duration::from_millis(33)) && !self.draw_bar() { side::main_window(1); self.close(false) } }
        self.listen(); self.tell();
        if self.b.on { self.focus() } let still = self.work.calm; let marking = self.m.0.is_some() && self.m.1 < 1.0; let want = if marking || (self.b.on && self.b.dirty) { 16 } else if !(self.b.on || self.g.on || self.m.0.is_some()) { if self.work.eye.is_some() { 200 /* the owner may go to another program at any moment, and there the camera needs its sign */ } else { 0 } } else if still { 250 } else { 50 }; let want = if small == 0 { want } else if want == 0 { small } else { want.min(small) };
        if want != self.tick { self.tick = want; unsafe { if want == 0 { let _ = KillTimer(Some(self.main), T_TICK); } else { SetTimer(Some(self.main), T_TICK, want, None); } } }
        if still || want == 0 { return } let look = glow::look(self.work.theme());
        if self.b.on { self.bcore.step(dt); if let Some(p) = self.b.pic.as_mut() { let c = self.b.core; p.core(&mut self.bcore, c[0], c[1], c[2], &look); p.put(self.bar, self.b.at, 255, true) } }
        if self.g.on { self.gcore.step(dt); if let Some(p) = self.g.pic.as_mut() { let c = self.g.core; p.core(&mut self.gcore, c[0], c[1], c[2], &look); p.put(self.glass, self.g.at, 255, true) } }
    }
    /// The server takes a yes by key only when all of the question was seen here, whichever program saw the key. After the drawing, so that it is true.
    fn tell(&mut self) {
        let Some(a) = self.work.asks.first().filter(|_| self.cfg.glass) else { self.g.told = Value::Null; return }; let state = if !self.g.on || self.g.ask != format!("{} {}", a.id, a.digest) { "failed" } else if self.g.read { "read" } else { "unread" };
        let v = json!({"type": "overlay.ask", "id": a.id, "digest": a.digest, "state": state}); if v != self.g.told && self.live.send(v.clone()) { self.g.told = v }
    }
    /// The hooks are there only while the bar or a question is on the screen.
    fn listen(&mut self) {
        let ask = self.g.on && !self.work.asks.is_empty(); let on = self.b.on || ask; if on != self.watching && (!on || self.deaf.is_none_or(|t| t.elapsed() > Duration::from_secs(5))) { let ok = real::watch(on, self.main, M_HIT); let was = self.deaf.is_some(); self.deaf = (on && !ok).then(Instant::now); self.watching = on && ok; if was != self.deaf.is_some() { self.g.seen = None } if self.deaf.is_some() { if !was { log("Windows did not let me watch the keys, so the bar cannot be used and questions are answered in the window") } if self.b.on { self.b.error = "Windows does not let me read your keys here. Use the window of Jarvis.".into(); self.b.dirty = true } } } if !self.watching { return }
        let to = |l: &[(Id, [f32; 4])], w: HWND, at: (i32, i32), s: f32| l.iter().map(|(id, r)| Zone { id: *id, win: w.0 as isize, r: RECT { left: at.0 + (r[0] * s) as i32, top: at.1 + (r[1] * s) as i32, right: at.0 + (r[2] * s) as i32, bottom: at.1 + (r[3] * s) as i32 } }).collect::<Vec<_>>();
        let mut z = if ask { to(&self.g.zones, self.glass, self.g.at, self.g.s) } else { vec![] }; if self.b.on { z.extend(to(&self.b.zones, self.bar, self.b.at, self.b.s)) } real::zones(z);
        real::want(Want { typing: if self.b.on { self.bar.0 as isize } else { 0 }, esc: self.b.on, pass: self.work.using_screen(), answer: self.g.keys.clone().filter(|q| ask && self.g.sent.is_none() && self.g.ask == format!("{} {}", q.id, q.digest)) });
    }
    fn draw_bar(&mut self) -> bool {
        let look = glow::look(self.work.theme()); let w = &self.work; let t = w.of(&self.b.talk); let live = t.filter(|t| t.end.is_none()); let asks = !w.asks.is_empty(); let listening = matches!(w.voice.as_str(), "listening" | "hearing");
        let steps: Vec<(Is, String)> = t.map(|t| t.steps[t.steps.len().saturating_sub(4)..].iter().map(|x| (x.is, x.text.clone())).collect()).unwrap_or_default();
        let other = if live.is_none() && w.busy() { w.show(Some(&self.b.talk), Instant::now()).filter(|s| s.kind == Kind::Work).map(|s| work::line(&if s.words.is_empty() { s.head.clone() } else { format!("{}: {}", s.head, s.words) }, 110)) } else { None };
        let note = if asks { if self.cfg.glass { "Jarvis needs your OK. The question is at the top right.".into() } else { "Jarvis needs your OK. Open Jarvis to answer.".to_string() } } else if let Some(o) = other { o } else { live.map(|t| if t.answer.is_empty() { if t.note.is_empty() { "Thinking".into() } else { t.note.clone() } } else { String::new() }).unwrap_or_default() };
        let answer = t.map(|t| work::plain(&t.answer)).unwrap_or_default(); let chips: Vec<String> = self.b.pasted.iter().map(|t| format!("Pasted text, {} lines  \u{00d7}", t.lines().count().max(1))).collect(); let text = self.b.field.text();
        let hint = if listening { if w.heard.is_empty() { "Listening. Say it.".into() } else { w.heard.clone() } } else if w.halted { "Everything is switched off".into() } else if !w.online { "Jarvis is starting".into() } else if t.is_some() { "What next?".into() } else { "What can I do for you?".to_string() }; let busy = live.is_some() || w.busy();
        let foot = if !self.b.focus { format!("Click the field to type{}. Esc closes.", if self.hot.is_empty() { String::new() } else { format!(", or press {}", self.hot) }) } else if busy { "Esc closes the bar. The work goes on.".into() } else { "Enter sends. Shift+Enter: new line. Esc closes.".into() };
        self.bcore.show(if asks { Shape::Gem } else if listening { Shape::Iris } else if live.is_some_and(|t| t.status == "writing") { Shape::Voice } else if busy { Shape::Knot } else { Shape::Halo }, w.calm);
        let tall = (self.b.area[3] - self.b.area[1]) as f32 / self.b.s; let room = (tall * 0.74 - 300.0).clamp(96.0, 460.0); let f = &self.b.field; let blink = w.calm || self.b.since.is_none_or(|t| (t.elapsed().as_millis() / 530) % 2 == 0);
        // On a narrow screen everything gets a little smaller instead of being cut.
        let wide = (self.b.area[2] - self.b.area[0]) as f32; let s = self.b.s.min(wide / (draw::BAR + 2.0 * EDGE)); self.b.s = s; let words = t.map(|t| work::line(&t.words, 220)).unwrap_or_default();
        let r = draw::bar(&self.art, self.b.pic.take(), s, &look, &Bar { text: &text, sel: (f.from as u32, f.at as u32), blink, focus: self.b.focus, hint: &hint, chips: &chips, words: &words, steps: &steps, note: &note, answer: &answer, bad: t.is_some_and(|t| t.bad), busy, error: &self.b.error, foot: &foot, scroll: self.b.scroll, follow: self.b.follow, room, mic: listening });
        let mut o = match r { Ok(o) => o, Err(e) => { log(&format!("the bar could not be drawn: {e}")); return false } };
        self.b.scroll = o.scroll; self.b.max = o.out.max; self.b.core = o.out.core; self.b.zones = o.out.zones; self.b.at = if self.p.bar && self.p.on { let e = (EDGE * s) as i32; let r = (HALF * self.p.s * 1.15) as i32; let c = self.rest(); let (w, h) = (o.out.pic.w, o.out.pic.h); let a = self.p.area; let left = c.0 - r - w + e; let x = if left + e >= a[0] { left } else { (c.0 + r - e).min(a[2] - w) }; (x.max(a[0]), (c.1 + r - h + e).min(a[3] - h + e).max(a[1])) } else { work::bar_place(self.b.area, o.out.pic.w, o.out.pic.h) }; let c = self.b.core; o.out.pic.core(&mut self.bcore, c[0], c[1], c[2], &look); o.out.pic.put(self.bar, self.b.at, 255, false); self.b.pic = Some(o.out.pic); self.b.drawn = Some(Instant::now()); self.b.dirty = false; true
    }
    fn draw_glass(&mut self, now: Instant) {
        let v = if self.cfg.glass { self.work.show(self.b.on.then_some(self.b.talk.as_str()), now) } else { None }; let v = v.filter(|v| v.kind == Kind::Ask || self.work.using_screen() || !ours(front())); /* in our own window the page shows it already */ let near = self.cfg.pal && self.p.on; let v = v.map(|mut v| { if near && v.kind != Kind::Ask && v.steps.len() > 2 { let n = v.steps.len() - 2; v.steps.drain(..n); v.earlier += n } v });
        // On a narrow screen it would lie over the bar, and the bar says it too. A question always comes.
        let v = v.filter(|v| v.kind == Kind::Ask || !self.b.on || { let (a, s) = (self.b.area, self.b.s); (a[2] as f32 - (draw::glass_width(v.kind) + EDGE) * s) > ((a[0] + a[2]) as f32 + draw::BAR * s) / 2.0 }); let Some(v) = v else { if self.g.on { self.g.on = false; hide(self.glass); self.g.pic = None; self.g.seen = None; self.g.zones.clear(); self.g.ask.clear() } return };
        let ask = self.work.asks.first().cloned(); let key = ask.as_ref().map(|a| format!("{} {}", a.id, a.digest)).unwrap_or_default(); if key != self.g.ask { self.g.ask = key; self.g.scroll = 0.0; self.g.read = false; self.g.sent = None; self.g.since = Some(now); self.g.seen = None }
        let clock = ask.as_ref().map(|a| { let left = (a.expires - SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)).max(0) / 1000; if left > 90 { format!("Open for {} more minutes.", left.div_euclid(60)) } else { format!("Open for {left} more seconds.") } }).unwrap_or_default();
        let say = self.g.sent.clone().unwrap_or_else(|| if self.deaf.is_some() { "Answer this in the window of Jarvis.".into() } else { String::new() }); let f = front(); let (home, area, _, s) = if near { monitor(self.p.win) } else if self.b.on { monitor(HWND(self.b.was as _)) } else { monitor(f) };
        // The first drawing tells how long the text is, and whether all of it is in sight.
        let seen = (v, clock, self.g.scroll, format!("{say}{}{:?}", self.work.theme(), self.work.mark.as_ref().map(|m| m.rect)), home, self.g.read); if self.g.on && self.g.seen.as_ref() == Some(&seen) { return }
        let look = glow::look(self.work.theme()); self.gcore.show(seen.0.shape, self.work.calm); self.gcore.step_no(seen.0.earlier + seen.0.steps.len(), self.work.calm); let room = (area[3] - area[1]) as f32 / s - 2.0 * EDGE;
        let draw = |may: bool, old: Option<Pic>| draw::glass(&self.art, old, s, &look, &seen.0, ask.as_ref().map(|a| (a, seen.1.as_str())), self.g.scroll, room, (!say.is_empty()).then_some(say.as_str()), may);
        let mut o = match draw(self.g.read, self.g.pic.take()) { Ok(o) => o, Err(e) => { log(&format!("the glass display could not be drawn: {e}")); self.g.on = false; hide(self.glass); self.g.seen = Some(seen); if ask.is_some() { side::main_window(1) } return } };
        if ask.is_some() && !self.g.read && o.max < 1.0 { self.g.read = true; if let Ok(n) = draw(true, None) { o = n } }
        let (w, h) = (o.pic.w, o.pic.h); let mut at = if near { let c = self.rest(); pal::beside(area, if self.p.bar { (c.0, self.b.at.1.min(c.1)) } else { c }, (HALF * 0.9 * s) as i32, w, h) } else { work::glass_place(area, w, h) }; if let Some(m) = &self.work.mark { let r = m.rect; if r[0] < at.0 + w && r[0] + r[2] > at.0 && r[1] < at.1 + h && r[1] + r[3] > at.1 { at.0 = area[0] } } // never over the place Jarvis works on
        self.g.at = at; self.g.s = s; self.g.max = o.max; self.g.core = o.core; self.g.zones = o.zones; let c = o.core; o.pic.core(&mut self.gcore, c[0], c[1], c[2], &look); o.pic.put(self.glass, at, 255, false); self.g.pic = Some(o.pic); self.g.seen = Some(seen); if !self.g.on { self.g.on = true; show(self.glass) } else if ask.is_some() { show(self.glass) }
    }
    /// The corners around the next target: they close in on it, stay a moment and go.
    fn draw_mark(&mut self, now: Instant) {
        let m = if self.cfg.glass { self.work.mark.clone() } else { None }.filter(|m| !self.work.asks.is_empty() || now.duration_since(m.at) < Duration::from_millis(1100)); let Some(m) = m else { if self.m.0.is_some() { self.m = (None, 0.0); hide(self.mark) } return };
        let big = m.rect[2] as i64 * m.rect[3] as i64 > 400_000; let near = if self.work.calm || big { 1.0 } else { (now.duration_since(m.at).as_secs_f32() / 0.16).min(1.0) }; let new = self.m.0 != Some(m.at); if !new && near == self.m.1 { return } if !new && self.m.1 >= 1.0 { return }
        let r = RECT { left: m.rect[0], top: m.rect[1], right: m.rect[0] + m.rect[2], bottom: m.rect[1] + m.rect[3] }; let s = unsafe { let h = MonitorFromRect(&r, MONITOR_DEFAULTTONEAREST); let (mut x, mut y) = (96, 96); let _ = GetDpiForMonitor(h, MDT_EFFECTIVE_DPI, &mut x, &mut y); (x as f32 / 96.0).clamp(1.0, 5.0) }; if r.right - r.left > 12_000 || r.bottom - r.top > 12_000 { return }
        let look = glow::look(self.work.theme()); let c = if self.work.asks.is_empty() { look.accent } else { look.attn };
        match draw::mark(&self.art, None, s, &look, c, m.rect[2] as f32 / s, m.rect[3] as f32 / s, &m.what, near) { Ok(p) => { let e = (draw::ROOM * s) as i32; p.put(self.mark, (r.left - e, r.top - e), 255, false); if new { show(self.mark) } } Err(e) => log(&format!("the mark could not be drawn: {e}")) } self.m = (Some(m.at), near)
    }
    /// A line of light around the screen while Jarvis has the mouse and keyboard.
    fn draw_edges(&mut self) {
        if !self.cfg.glass || self.work.screen != "running" { if self.edge.take().is_some() { for h in self.edges { hide(h) } } return }
        let (m, _, full, s) = monitor(front()); let key = (m, self.work.theme().to_string()); if self.edge.as_ref() == Some(&key) { return } let c = glow::look(self.work.theme()).accent;
        for (i, r) in work::edges(full, (9.0 * s) as i32).into_iter().enumerate() { match draw::strip(&self.art, i, r[2] - r[0], r[3] - r[1], c) { Ok(p) => { p.put(self.edges[i], (r[0], r[1]), 255, false); show(self.edges[i]) } Err(e) => log(&format!("the edge could not be drawn: {e}")) } } self.edge = Some(key)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn shortcuts() { assert_eq!(chord("Ctrl+Alt+Space"), Some((MOD_CONTROL | MOD_ALT, 32))); assert_eq!(chord("Win+Shift+F5"), Some((MOD_WIN | MOD_SHIFT, 116))); for bad in ["Ctrl+C", "A", "Ctrl+Alt", "Ctrl+Alt+F13", "Ctrl+Alt+Esc", "Ctrl+Alt+A+B", ""] { assert!(chord(bad).is_none(), "{bad}") } }
    #[test] fn a_film_hides_him_a_big_window_does_not() { let f = [0, 0, 1920, 1080]; assert!(whole(f, f, false) && whole([-1, -1, 1921, 1081], f, false)); assert!(!whole([-8, -8, 1928, 1088], f, true) && !whole([0, 0, 1920, 1032], f, false)); }
    #[test] fn writing() {
        let mut f = Field::default(); f.put("open notepad"); f.cut(f.left(true)); assert_eq!(f.text(), "open "); f.put("\u{1F600}"); f.cut(f.left(false)); assert_eq!(f.text(), "open "); f.put("\u{0915}\u{0940}"); assert_eq!(f.left(false), 5); f.undo(); assert_eq!(f.text(), "open ");
        f.from = 0; f.at = 4; assert_eq!(f.picked(), "open"); f.put("a\r\nb"); assert_eq!(f.text(), "a\nb "); assert!(!f.put(&"x".repeat(LONG)));
    }
}
