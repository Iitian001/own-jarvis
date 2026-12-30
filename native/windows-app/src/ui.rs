//! The window, the small icon next to the clock, the global shortcut, and everything Windows tells us (sleep, shutdown, other screen size).
use crate::{conf::{self, conf, log}, keeper::{Cmd, Keeper, Phase}, net, setup, side::{self, Side}, web::{self, Told, Web}};
use serde_json::json;
use std::{cell::{Cell, RefCell}, rc::Rc, sync::OnceLock, time::{Duration, Instant}};
use windows::{core::*, Win32::{Foundation::*, Graphics::{Dwm::*, Gdi::*}, System::{LibraryLoader::GetModuleHandleW, Power::*}, UI::{Controls::*, HiDpi::*, Input::KeyboardAndMouse::*, Shell::*, WindowsAndMessaging::*}}};

pub const CLASS: PCWSTR = w!("JarvisApp");
/// Another copy of this program asks: 1 open, 2 quit, 3 restart, 4 say what is wrong with the shortcut of the bar, 5 put the window away. The answer is 1, or 2 while we are leaving.
pub fn ask_msg() -> u32 { static M: OnceLock<u32> = OnceLock::new(); *M.get_or_init(|| unsafe { RegisterWindowMessageW(w!("JarvisApp.ask")) }) }
fn taskbar_msg() -> u32 { static M: OnceLock<u32> = OnceLock::new(); *M.get_or_init(|| unsafe { RegisterWindowMessageW(w!("TaskbarCreated")) }) }

const M_TRAY: u32 = WM_APP + 1; const M_PHASE: u32 = WM_APP + 2; const M_LINK: u32 = WM_APP + 3; const M_SAY: u32 = WM_APP + 4;
/// The icon was chosen with the keyboard.
const KEYSELECT: u32 = NIN_SELECT | NINF_KEY;
const T_PAINT: usize = 1; const T_MAKE: usize = 2;
const OPEN: usize = 100; const STOP: usize = 101; const AUTO: usize = 102; const AWAKE: usize = 103; const RESTART: usize = 104; const QUIT: usize = 105; const LOGS: usize = 106; const BAR: usize = 107;
const B_TRY: usize = 201; const B_BACK: usize = 202; const B_LOGS: usize = 203; const B_GET: usize = 204; const B_OFF: usize = 205; const B_OK: usize = 206;
const BUTTONS: [(usize, PCWSTR); 6] = [(B_TRY, w!("Try now")), (B_BACK, w!("Use the version before")), (B_LOGS, w!("Open the log folder")), (B_GET, w!("Get WebView2 from Microsoft")), (B_OFF, w!("Turn that off")), (B_OK, w!("OK"))];
const BACK: COLORREF = COLORREF(0x14120b); const PANEL: COLORREF = COLORREF(0x2a2519); const TEXT: COLORREF = COLORREF(0xf0ece6); const DIM: COLORREF = COLORREF(0xb0a89e); const AMBER: COLORREF = COLORREF(0x4ab5ff);
const FIRST: &str = "Jarvis now starts by itself when you sign in to Windows, and it keeps running when you close this window. While the laptop sleeps, nothing runs.";

struct Ui {
    hwnd: HWND, keeper: Keeper, /** the command bar and the glass display, in a process of their own */ side: Side, web: Rc<Web>, icon: HICON, phase: RefCell<Phase>, /** what the page shows belongs to this port */ shown: Cell<u16>, links: Cell<u32>, asked: Cell<Option<Instant>>, /** why there is no page, in plain words */ wrong: RefCell<Option<String>>, breaks: RefCell<Vec<Instant>>,
    strip: Cell<bool>, font: Cell<HFONT>, big: Cell<HFONT>, keys: Cell<Option<&'static str>>, leaving: Cell<bool>, told: Cell<bool>, asleep: Cell<bool>,
    /** the window part is broken and is made again soon */ broken: Cell<bool>, /** is the icon next to the clock? */ there: Cell<bool>, /** no page yet: how often tried, and when */ lost: Cell<(u32, Option<Instant>)>,
}
thread_local! { static UI: Cell<Option<&'static Ui>> = const { Cell::new(None) }; }
fn ui() -> Option<&'static Ui> { UI.with(|u| u.get()) }

/// Runs until the owner quits. `hidden`: Windows started us, so only the icon shows.
pub fn run(hidden: bool) -> Result<()> { unsafe {
    let inst: HINSTANCE = GetModuleHandleW(None)?.into(); let icon = LoadIconW(Some(inst), PCWSTR(1 as _))?;
    RegisterClassExW(&WNDCLASSEXW { cbSize: size_of::<WNDCLASSEXW>() as u32, lpfnWndProc: Some(proc), hInstance: inst, hIcon: icon, hIconSm: icon, hCursor: LoadCursorW(None, IDC_ARROW)?, hbrBackground: CreateSolidBrush(BACK), lpszClassName: CLASS, ..Default::default() });
    // The tag lets a second start find the copy with the same data folder. It is a property, not the title: the title belongs to the page.
    let hwnd = CreateWindowExW(WINDOW_EX_STYLE(0), CLASS, w!("Jarvis"), WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN, CW_USEDEFAULT, CW_USEDEFAULT, 1280, 840, None, None, Some(inst), None)?;
    SetPropW(hwnd, &HSTRING::from(conf::tag()), Some(HANDLE(1 as _)))?; let dark = BOOL(1); let _ = DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark as *const _ as _, 4);
    for (id, name) in BUTTONS { CreateWindowExW(WINDOW_EX_STYLE(0), w!("BUTTON"), name, WS_CHILD | WS_TABSTOP | WINDOW_STYLE(BS_OWNERDRAW as u32), 0, 0, 10, 10, Some(hwnd), Some(HMENU(id as _)), Some(inst), None)?; }
    let h = hwnd.0 as isize; let keeper = Keeper::start(move || { let _ = PostMessageW(Some(HWND(h as _)), M_PHASE, WPARAM(0), LPARAM(0)); });
    let u: &'static Ui = Box::leak(Box::new(Ui { hwnd, keeper, side: Side::start(), web: Web::new(), icon, phase: RefCell::new(Phase::Starting), shown: Cell::new(0), links: Cell::new(0), asked: Cell::new(None), wrong: RefCell::new(None), breaks: Default::default(), strip: Cell::new(false), font: Default::default(), big: Default::default(), keys: Cell::new(None), leaving: Cell::new(false), told: Cell::new(false), asleep: Cell::new(false), broken: Cell::new(false), there: Cell::new(false), lost: Cell::new((0, None)) }));
    UI.with(|c| c.set(Some(u))); u.fonts(); u.tray(NIM_ADD); if !u.there.get() { log("the icon next to the clock is not there yet") }
    // From the very first start on it comes back with Windows. That is said in the window, with a button to turn it off, and never turned on again by itself.
    if conf::first() && conf::put("started", json!(true)) { setup::set_autostart(true); conf::put("told", json!(false)); } u.strip.set(conf::get("told") == json!(false) && setup::autostart());
    for (m, name) in [(MOD_CONTROL | MOD_ALT, "Ctrl+Alt+J"), (MOD_CONTROL | MOD_ALT | MOD_SHIFT, "Ctrl+Alt+Shift+J")] { if RegisterHotKey(Some(hwnd), 1, m | MOD_NOREPEAT, 'J' as u32).is_ok() { u.keys.set(Some(name)); break } } if u.keys.get().is_none() { log("no global shortcut: other programs use both") }
    u.awake(); SetTimer(Some(hwnd), T_PAINT, 500, None); u.make(); /* the owner has put the window away once: from then on the small Jarvis on the desktop is enough */ if !hidden && !(conf::is("closed") && side::read()["pal"] != false) { u.open() } log(&format!("started, {}", if hidden { "by Windows" } else { "by the owner" }));
    let mut m = MSG::default(); while GetMessageW(&mut m, None, 0, 0).as_bool() { if !IsDialogMessageW(hwnd, &m).as_bool() { let _ = TranslateMessage(&m); DispatchMessageW(&m); } } Ok(())
} }

impl Ui {
    fn scale(&self) -> impl Fn(i32) -> i32 { let d = unsafe { GetDpiForWindow(self.hwnd) }.max(96) as i32; move |x| x * d / 96 }
    fn fonts(&self) { let s = self.scale(); let f = |h: i32, w: i32| unsafe { CreateFontW(-h, 0, 0, 0, w, 0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, 0, w!("Segoe UI")) }; for (c, n) in [(&self.font, f(s(15), 400)), (&self.big, f(s(30), 600))] { let old = c.replace(n); if !old.is_invalid() { unsafe { let _ = DeleteObject(old.into()); } } } }

    /* ---------- the window ---------- */
    fn open(&self) { unsafe {
        if !IsWindowVisible(self.hwnd).as_bool() { let mut p = WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() }; if !self.told.replace(true) { self.first_place(&mut p); } }
        let _ = ShowWindow(self.hwnd, if IsIconic(self.hwnd).as_bool() { SW_RESTORE } else { SW_SHOW }); let _ = SetForegroundWindow(self.hwnd); self.layout(); if self.page() { self.web.focus() }
    } }
    /// Where it was the last time, if that place still exists. Else in the middle, never larger than the screen.
    fn first_place(&self, p: &mut WINDOWPLACEMENT) { unsafe {
        let v = conf::get("window"); let n: Vec<i32> = v.as_array().map(|a| a.iter().filter_map(|x| x.as_i64().map(|x| x as i32)).collect()).unwrap_or_default();
        let r = if n.len() == 5 { RECT { left: n[0], top: n[1], right: n[2], bottom: n[3] } } else { RECT::default() }; let seen = n.len() == 5 && r.right - r.left > 200 && !MonitorFromRect(&r, MONITOR_DEFAULTTONULL).is_invalid();
        let r = if seen { r } else { let mut i = MONITORINFO { cbSize: size_of::<MONITORINFO>() as u32, ..Default::default() }; let _ = GetMonitorInfoW(MonitorFromWindow(self.hwnd, MONITOR_DEFAULTTOPRIMARY), &mut i); let (a, s) = (i.rcWork, self.scale()); let (w, h) = (s(1280).min((a.right - a.left) * 9 / 10), s(840).min((a.bottom - a.top) * 9 / 10)); let (x, y) = ((a.right - a.left - w) / 2, (a.bottom - a.top - h) / 2); RECT { left: x, top: y, right: x + w, bottom: y + h } };
        p.rcNormalPosition = r; p.showCmd = if seen && n[4] == 1 { SW_SHOWMAXIMIZED.0 as u32 } else { SW_SHOWNORMAL.0 as u32 }; let _ = SetWindowPlacement(self.hwnd, p);
    } }
    fn hide(&self) { unsafe {
        self.keep_place(); let _ = ShowWindow(self.hwnd, SW_HIDE); self.layout();
        if !conf::is("closed") { conf::put("closed", json!(true)); self.say("Jarvis keeps running", "Its icon is next to the clock, maybe behind the small arrow. Right-click it to quit.") }
    } }
    fn keep_place(&self) { unsafe { let mut p = WINDOWPLACEMENT { length: size_of::<WINDOWPLACEMENT>() as u32, ..Default::default() }; if self.told.get() && GetWindowPlacement(self.hwnd, &mut p).is_ok() { let r = p.rcNormalPosition; conf::put("window", json!([r.left, r.top, r.right, r.bottom, (p.showCmd == SW_SHOWMAXIMIZED.0 as u32) as i32])); } } }
    /// Is there a page to look at? Short breaks are shown by the page itself; it finds its way back.
    fn page(&self) -> bool { self.shown.get() != 0 && self.web.there() && self.wrong.borrow().is_none() && !self.leaving.get() && !matches!(&*self.phase.borrow(), Phase::Trouble(_, _, n) if *n > 2) }
    fn strip_height(&self) -> i32 { if self.strip.get() { self.scale()(56) } else { 0 } }
    fn layout(&self) { unsafe {
        let mut r = RECT::default(); let _ = GetClientRect(self.hwnd, &mut r); let s = self.scale(); let top = self.strip_height(); let page = self.page();
        let look = IsWindowVisible(self.hwnd).as_bool() && !IsIconic(self.hwnd).as_bool(); let hole = if page { RECT { top, ..r } } else { RECT { left: 0, top: 0, right: 0, bottom: 0 } };
        if look || !page { self.web.place(hole, look && page) } else { self.web.place(hole, false) }
        let bad = !page && !self.leaving.get(); let trouble = matches!(&*self.phase.borrow(), Phase::Trouble(..)); let wrong = self.wrong.borrow().is_some();
        let mut x = s(48); let y = s(230).min((r.bottom - s(60)).max(0));
        for (id, _) in BUTTONS {
            let Ok(b) = GetDlgItem(Some(self.hwnd), id as i32) else { continue }; let on = match id { B_TRY => bad && (trouble || wrong), B_BACK => bad && trouble, B_LOGS => bad && (trouble || wrong), B_GET => bad && wrong && web::installed().is_none(), _ => self.strip.get() }; let w = self.width(b) + s(32);
            if id == B_OFF || id == B_OK { let mut right = r.right - s(16); if id == B_OFF { if let Ok(o) = GetDlgItem(Some(self.hwnd), B_OK as i32) { right -= self.width(o) + s(32) + s(8) } } let _ = MoveWindow(b, right - w, s(12), w, s(32), true); } else if on { let _ = MoveWindow(b, x, y, w, s(36), true); x += w + s(10); }
            let _ = ShowWindow(b, if on { SW_SHOWNA } else { SW_HIDE });
        }
        let _ = InvalidateRect(Some(self.hwnd), None, false);
    } }
    fn width(&self, b: HWND) -> i32 { unsafe { let mut t = [0u16; 64]; let n = GetWindowTextW(b, &mut t) as usize; let dc = GetDC(Some(b)); let old = SelectObject(dc, self.font.get().into()); let mut z = SIZE::default(); let _ = GetTextExtentPoint32W(dc, &t[..n], &mut z); SelectObject(dc, old); ReleaseDC(Some(b), dc); z.cx } }
    fn paint(&self) { unsafe {
        let mut p = PAINTSTRUCT::default(); let screen = BeginPaint(self.hwnd, &mut p); let mut r = RECT::default(); let _ = GetClientRect(self.hwnd, &mut r); let s = self.scale();
        let dc = CreateCompatibleDC(Some(screen)); let pic = CreateCompatibleBitmap(screen, r.right.max(1), r.bottom.max(1)); let was = SelectObject(dc, pic.into()); let brush = CreateSolidBrush(BACK); FillRect(dc, &r, brush); let _ = DeleteObject(brush.into()); SetBkMode(dc, TRANSPARENT);
        let write = |t: &str, f: HFONT, c: COLORREF, mut a: RECT, how: DRAW_TEXT_FORMAT| { SelectObject(dc, f.into()); SetTextColor(dc, c); let mut w: Vec<u16> = t.encode_utf16().collect(); DrawTextW(dc, &mut w, &mut a, how | DT_NOPREFIX); };
        if self.strip.get() {
            let h = self.strip_height(); let b = CreateSolidBrush(PANEL); FillRect(dc, &RECT { bottom: h, ..r }, b); let _ = DeleteObject(b.into()); let mut o = RECT::default(); if let Ok(b) = GetDlgItem(Some(self.hwnd), B_OFF as i32) { let _ = GetWindowRect(b, &mut o); let mut q = [POINT { x: o.left, y: 0 }]; MapWindowPoints(None, Some(self.hwnd), &mut q); o.left = q[0].x }
            write(FIRST, self.font.get(), TEXT, { let mut a = RECT { left: s(18), top: 0, right: o.left - s(16), bottom: h }; let mut w: Vec<u16> = FIRST.encode_utf16().collect(); let mut z = a; SelectObject(dc, self.font.get().into()); a.top = ((h - DrawTextW(dc, &mut w, &mut z, DT_WORDBREAK | DT_CALCRECT)) / 2).max(s(4)); a }, DT_WORDBREAK | DT_END_ELLIPSIS);
        }
        if !self.page() {
            let (head, line) = self.words(); let top = self.strip_height(); write(&head, self.big.get(), AMBER, RECT { left: s(48), top: top + s(48), right: r.right - s(48), bottom: top + s(100) }, DT_SINGLELINE | DT_END_ELLIPSIS); write(&line, self.font.get(), DIM, RECT { left: s(48), top: top + s(100), right: r.right - s(48), bottom: s(224).max(top + s(120)) }, DT_WORDBREAK | DT_END_ELLIPSIS);
        }
        let _ = BitBlt(screen, 0, 0, r.right, r.bottom, Some(dc), 0, 0, SRCCOPY); SelectObject(dc, was); let _ = DeleteObject(pic.into()); let _ = DeleteDC(dc); let _ = EndPaint(self.hwnd, &p);
    } }
    /// The same words as in the tray tip, only longer.
    fn words(&self) -> (String, String) {
        if self.leaving.get() { return ("Jarvis is closing".into(), "One moment. It puts everything away.".into()) }
        if let Some(w) = &*self.wrong.borrow() { return ("I cannot show my page".into(), if matches!(&*self.phase.borrow(), Phase::Ready(_)) { format!("{w}\nJarvis itself is running.") } else { w.clone() }) }
        match &*self.phase.borrow() {
            Phase::Trouble(t, until, _) => { let s = until.saturating_duration_since(Instant::now()).as_secs() + 1; ("Jarvis stopped".into(), format!("{t}\nI start it again in {}.", if s > 90 { format!("{} minutes", s.div_ceil(60)) } else { format!("{s} seconds") })) }
            Phase::Ready(_) => ("Jarvis".into(), "Opening the page.".into()), _ => ("Jarvis is starting".into(), "After an update this takes a little longer, because the page is prepared first.".into()),
        }
    }
    fn button(&self, d: &DRAWITEMSTRUCT) { unsafe {
        let mut t = [0u16; 64]; let n = GetWindowTextW(d.hwndItem, &mut t) as usize; let main = d.CtlID as usize == B_TRY || d.CtlID as usize == B_OK; let down = d.itemState.0 & ODS_SELECTED.0 != 0; let mut r = d.rcItem;
        let b = CreateSolidBrush(if d.CtlID as usize >= B_OFF { PANEL } else { BACK }); FillRect(d.hDC, &r, b); let _ = DeleteObject(b.into()); let (f, l) = (CreateSolidBrush(if main { AMBER } else if down { BACK } else { PANEL }), CreatePen(PS_SOLID, 1, if d.itemState.0 & ODS_FOCUS.0 != 0 { TEXT } else if main { AMBER } else { DIM }));
        let (ob, op) = (SelectObject(d.hDC, f.into()), SelectObject(d.hDC, l.into())); let k = self.scale()(8); let _ = RoundRect(d.hDC, r.left, r.top, r.right, r.bottom, k, k); SelectObject(d.hDC, ob); SelectObject(d.hDC, op); let _ = DeleteObject(f.into()); let _ = DeleteObject(l.into());
        SetBkMode(d.hDC, TRANSPARENT); SetTextColor(d.hDC, if main { BACK } else { TEXT }); let of = SelectObject(d.hDC, self.font.get().into()); DrawTextW(d.hDC, &mut t[..n], &mut r, DT_CENTER | DT_VCENTER | DT_SINGLELINE); SelectObject(d.hDC, of);
    } }

    /* ---------- the page ---------- */
    fn make(&'static self) {
        if self.leaving.get() || self.web.there() { return }
        if web::installed().is_none() { *self.wrong.borrow_mut() = Some("The WebView2 part of Windows is missing on this computer, and my window needs it. Get WebView2 from Microsoft (choose \"Evergreen Bootstrapper\"), then press Try now.".into()); if !self.broken.replace(true) { log("WebView2 is missing") } self.layout(); self.again(30_000); return }
        self.web.make(self.hwnd, Rc::new(move |t| self.told(t)));
    }
    fn told(&'static self, t: Told) { match t {
        Told::Opened => self.lost.set((0, None)),
        // The server went away just then, or another program has its port. T_PAINT asks for a new link.
        Told::Lost => { self.lost.set((self.lost.get().0 + 1, Some(Instant::now()))); self.shown.set(0); self.layout() }
        Told::Made => { log(&format!("window ready, WebView2 {}", web::installed().unwrap_or_default())); *self.wrong.borrow_mut() = None; self.broken.set(false); self.shown.set(0); self.layout(); self.follow() }
        Told::Failed(why) => { log(&format!("WebView2: {why}")); let n = self.broke(); if n > 4 { *self.wrong.borrow_mut() = Some(format!("The WebView2 part of Windows did not start. ({why})")); self.layout() } self.again(if n > 4 { 30_000 } else { 1500 }) } // never given up: it must come back without anybody looking
        // Not from inside its own message: the window part is thrown away.
        Told::Broken => { let n = self.broke(); self.shown.set(0); self.again(if n > 3 { 30_000 } else { 300 }) }
        Told::Link => { if self.asked.get().is_none_or(|t| t.elapsed() > Duration::from_secs(8)) { self.asked.set(Some(Instant::now())); self.shown.set(0); self.follow() } }
        Told::Title(t) => unsafe { let t = if t.starts_with("Jarvis") { t } else { "Jarvis".into() }; let _ = SetWindowTextW(self.hwnd, &HSTRING::from(t)); }, // screen control knows our window by its program and by this name
        Told::Notice(a, b) => { if unsafe { GetForegroundWindow() } != self.hwnd { self.say(&a, &b) } }
    } }
    fn again(&self, ms: u32) { self.broken.set(true); unsafe { SetTimer(Some(self.hwnd), T_MAKE, ms, None); } }
    /// Every half second: what did not work the first time is tried again.
    fn tick(&self) {
        if self.leaving.get() { return } if !self.there.get() { self.tray(NIM_ADD) }
        let (n, at) = self.lost.get(); if self.shown.get() == 0 && at.is_some_and(|t| t.elapsed() > Duration::from_secs((n as u64 * 2).min(30))) { self.follow() }
    }
    fn broke(&self) -> usize { let mut b = self.breaks.borrow_mut(); b.retain(|t| t.elapsed() < Duration::from_secs(120)); b.push(Instant::now()); b.len() }
    /// Opens the page of the running server, with a new sign-in link when this window does not show it yet.
    fn follow(&self) {
        let Phase::Ready(r) = self.phase.borrow().clone() else { return }; if !self.web.there() || self.broken.get() || self.shown.get() == r.port || self.leaving.get() { return }
        self.shown.set(r.port); let n = self.links.get() + 1; self.links.set(n); let h = self.hwnd.0 as isize;
        std::thread::spawn(move || { let l = net::link(&r, n).map(|l| Box::into_raw(Box::new((l, r.port))) as isize).unwrap_or(0); unsafe { if PostMessageW(Some(HWND(h as _)), M_LINK, WPARAM(0), LPARAM(l)).is_err() && l != 0 { drop(Box::from_raw(l as *mut (String, u16))) } } });
    }
    fn phase(&'static self) {
        let p = self.keeper.now(); if p == Phase::Gone { unsafe { let _ = DestroyWindow(self.hwnd); } return }
        if let Phase::Trouble(t, _, 3) = &p { self.say("Jarvis has a problem", &format!("{t} I keep trying.")) } *self.phase.borrow_mut() = p; self.follow(); self.tray(NIM_MODIFY); self.layout();
    }

    /* ---------- next to the clock ---------- */
    fn data(&self) -> NOTIFYICONDATAW { NOTIFYICONDATAW { cbSize: size_of::<NOTIFYICONDATAW>() as u32, hWnd: self.hwnd, uID: 1, ..Default::default() } }
    fn state(&self) -> &'static str { if self.leaving.get() { "Jarvis is closing" } else { match &*self.phase.borrow() { Phase::Ready(_) => "Jarvis is running", Phase::Trouble(..) => "Jarvis stopped, starting again", _ => "Jarvis is starting" } } }
    fn tray(&self, how: NOTIFY_ICON_MESSAGE) { unsafe {
        let mut d = self.data(); d.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP | NIF_SHOWTIP; d.uCallbackMessage = M_TRAY; d.hIcon = LoadIconMetric(Some(GetModuleHandleW(None).unwrap_or_default().into()), PCWSTR(1 as _), LIM_SMALL).unwrap_or(self.icon); put(&mut d.szTip, self.state());
        let mut ok = Shell_NotifyIconW(how, &d).as_bool(); if how == NIM_ADD { ok = ok || Shell_NotifyIconW(NIM_MODIFY, &d).as_bool(); /* right after sign-in Windows can say no and still have done it */ if ok { d.Anonymous.uVersion = NOTIFYICON_VERSION_4; let _ = Shell_NotifyIconW(NIM_SETVERSION, &d); } if !self.there.replace(ok) && ok { log("the icon is next to the clock") } } if d.hIcon != self.icon { let _ = DestroyIcon(d.hIcon); }
    } }
    fn say(&self, title: &str, text: &str) { unsafe { let mut d = self.data(); d.uFlags = NIF_INFO; d.dwInfoFlags = NIIF_INFO | NIIF_RESPECT_QUIET_TIME | NIIF_NOSOUND; put(&mut d.szInfoTitle, title); put(&mut d.szInfo, text); let _ = Shell_NotifyIconW(NIM_MODIFY, &d); } }
    fn menu(&self, x: i32, y: i32) { unsafe {
        let Ok(m) = CreatePopupMenu() else { return }; let add = |id: usize, t: &str, f: MENU_ITEM_FLAGS| { let _ = AppendMenuW(m, MF_STRING | f, id, &HSTRING::from(t)); }; let line = || { let _ = AppendMenuW(m, MF_SEPARATOR, 0, None); }; let tick = |on: bool| if on { MF_CHECKED } else { MF_UNCHECKED };
        add(0, self.state(), MF_GRAYED); line(); add(OPEN, &format!("Open{}", self.keys.get().map(|k| format!("\t{k}")).unwrap_or_default()), MF_ENABLED); let k = side::read(); add(BAR, &format!("Command bar{}", k["keys"].as_str().filter(|k| !k.is_empty()).map(|k| format!("\t{k}")).unwrap_or_default()), MF_ENABLED); add(STOP, "Stop everything", MF_ENABLED); line();
        add(AUTO, "Start with Windows", tick(setup::autostart())); add(AWAKE, "Keep awake while plugged in", tick(conf::is("awake"))); line(); add(LOGS, "Open the log folder", MF_ENABLED); add(RESTART, "Restart", MF_ENABLED); add(QUIT, "Quit", MF_ENABLED); let _ = SetMenuDefaultItem(m, OPEN as u32, 0);
        let _ = SetForegroundWindow(self.hwnd); let id = TrackPopupMenu(m, TPM_RETURNCMD | TPM_RIGHTBUTTON | TPM_NONOTIFY, x, y, None, self.hwnd, None).0 as usize; let _ = PostMessageW(Some(self.hwnd), WM_NULL, WPARAM(0), LPARAM(0)); let _ = DestroyMenu(m); if id != 0 { let _ = PostMessageW(Some(self.hwnd), WM_COMMAND, WPARAM(id), LPARAM(0)); }
    } }
    fn command(&'static self, id: usize) { if self.leaving.get() { return } match id {
        OPEN => self.open(), BAR => if !self.side.show() { self.say("Command bar", "It is starting. Try again in a moment.") }, RESTART => { *self.wrong.borrow_mut() = None; self.keeper.send(Cmd::Restart); self.make() } QUIT => self.quit(),
        STOP => { let h = self.hwnd.0 as isize; self.keeper.stop_all(move |t| unsafe { let l = Box::into_raw(Box::new(t.to_string())) as isize; let _ = PostMessageW(Some(HWND(h as _)), M_SAY, WPARAM(0), LPARAM(l)); }) }
        AUTO => { let on = !setup::autostart(); if !setup::set_autostart(on) { self.say("Start with Windows", "Windows did not let me change that.") } self.strip_off() }
        AWAKE => { let on = !conf::is("awake"); conf::put("awake", json!(on)); self.awake(); if on { self.say("The laptop stays awake while it is plugged in", "The screen may still turn off. Closing the lid still puts it to sleep, and then nothing runs.") } }
        B_TRY => { *self.wrong.borrow_mut() = None; if matches!(&*self.phase.borrow(), Phase::Trouble(..)) { self.keeper.send(Cmd::Restart) } self.breaks.borrow_mut().clear(); self.make(); self.layout() } B_BACK => self.keeper.send(Cmd::Previous),
        LOGS | B_LOGS => unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(conf().data.join("logs").as_path()), None, None, SW_SHOWNORMAL); }, B_GET => web::outside("https://developer.microsoft.com/microsoft-edge/webview2/", 0),
        B_OFF => { setup::set_autostart(false); self.strip_off() } B_OK => self.strip_off(), _ => {}
    } }
    fn strip_off(&self) { conf::put("told", json!(true)); self.strip.set(false); self.layout() }
    fn quit(&self) { if self.leaving.replace(true) { return } log("quit"); self.keep_place(); self.side.stop(); unsafe { let _ = ShowWindow(self.hwnd, SW_HIDE); let _ = UnregisterHotKey(Some(self.hwnd), 1); } self.tray(NIM_MODIFY); self.web.close(); self.keeper.send(Cmd::Quit) }
    /// Keeps the laptop from falling asleep by itself, only while it is plugged in and only when the owner switched it on.
    fn awake(&self) { unsafe { let mut p = SYSTEM_POWER_STATUS::default(); let on = conf::is("awake") && GetSystemPowerStatus(&mut p).is_ok() && p.ACLineStatus == 1; SetThreadExecutionState(if on { ES_CONTINUOUS | ES_SYSTEM_REQUIRED } else { ES_CONTINUOUS }); if self.asleep.replace(on) != on { log(if on { "keeps the laptop awake: plugged in" } else { "the laptop may sleep again" }) } } }
}
fn put<const N: usize>(to: &mut [u16; N], t: &str) { let v: Vec<u16> = t.encode_utf16().take(N - 1).collect(); to[..v.len()].copy_from_slice(&v); to[v.len()] = 0; }

/// The browser part of our window, so it can be waited for after the window is gone.
pub fn browser_pid() -> u32 { ui().map(|u| u.web.pid.get()).unwrap_or(0) }

extern "system" fn proc(h: HWND, m: u32, w: WPARAM, l: LPARAM) -> LRESULT { unsafe {
    let Some(u) = ui() else { return DefWindowProcW(h, m, w, l) };
    if m == ask_msg() { if u.leaving.get() { return LRESULT(2) } match w.0 { 1 => u.open(), 2 => u.quit(), 3 => u.command(RESTART), 4 => if let Some(t) = side::read()["why"].as_str().filter(|t| !t.is_empty()) { u.say("Command bar", t) }, 5 => if IsWindowVisible(h).as_bool() { u.hide() }, _ => {} } return LRESULT(1) }
    if m == taskbar_msg() { u.there.set(false); u.tray(NIM_ADD); return LRESULT(0) }
    match m {
        WM_CLOSE => { u.hide(); LRESULT(0) }
        WM_SIZE => { u.layout(); LRESULT(0) }
        WM_MOVE => { u.web.moved(); LRESULT(0) }
        WM_GETMINMAXINFO => { let i = &mut *(l.0 as *mut MINMAXINFO); let s = u.scale(); i.ptMinTrackSize = POINT { x: s(420), y: s(420) }; LRESULT(0) }
        WM_DPICHANGED => { let r = &*(l.0 as *const RECT); u.fonts(); let _ = SetWindowPos(h, None, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE); u.layout(); LRESULT(0) }
        WM_ERASEBKGND => LRESULT(1), WM_PAINT => { u.paint(); LRESULT(0) } WM_DRAWITEM => { u.button(&*(l.0 as *const DRAWITEMSTRUCT)); LRESULT(1) }
        WM_SETFOCUS => { if u.page() { u.web.focus() } LRESULT(0) }
        WM_COMMAND => { u.command(w.0 & 0xffff); LRESULT(0) }
        WM_HOTKEY => { if !u.leaving.get() { u.open() } LRESULT(0) }
        WM_TIMER => { match w.0 { T_PAINT => { u.tick(); if !u.page() && IsWindowVisible(h).as_bool() { let _ = InvalidateRect(Some(h), None, false); } }, T_MAKE => { let _ = KillTimer(Some(h), T_MAKE); if u.broken.get() { u.web.close(); u.make() } } _ => {} } LRESULT(0) }
        M_PHASE => { u.phase(); LRESULT(0) }
        M_LINK => { if l.0 == 0 { log("no sign-in link yet"); u.told(Told::Lost) } else { let b = Box::from_raw(l.0 as *mut (String, u16)); u.web.open(&b.0, b.1); u.layout() } LRESULT(0) }
        M_SAY => { u.say("Jarvis", &Box::from_raw(l.0 as *mut String)); LRESULT(0) }
        M_TRAY => { let (x, y) = ((w.0 & 0xffff) as i16 as i32, (w.0 >> 16 & 0xffff) as i16 as i32); match (l.0 & 0xffff) as u32 { NIN_SELECT | KEYSELECT | NIN_BALLOONUSERCLICK => if !u.leaving.get() { u.open() }, WM_CONTEXTMENU => u.menu(x, y), _ => {} } LRESULT(0) }
        WM_POWERBROADCAST => { match w.0 as u32 { PBT_APMRESUMEAUTOMATIC => { log("the laptop is awake again"); u.keeper.send(Cmd::Wake); u.awake() } PBT_APMSUSPEND => log("the laptop goes to sleep"), PBT_APMPOWERSTATUSCHANGE => u.awake(), _ => {} } LRESULT(1) }
        WM_QUERYENDSESSION => LRESULT(1),
        WM_ENDSESSION => { if w.0 != 0 { log("Windows is closing"); u.keep_place(); u.keeper.send(Cmd::Bye); let t = Instant::now(); while u.keeper.now() != Phase::Gone && t.elapsed() < Duration::from_millis(4500) { std::thread::sleep(Duration::from_millis(20)) } } LRESULT(0) }
        WM_DESTROY => { let _ = Shell_NotifyIconW(NIM_DELETE, &u.data()); PostQuitMessage(0); LRESULT(0) }
        _ => DefWindowProcW(h, m, w, l),
    }
} }
