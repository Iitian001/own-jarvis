//! The page of Jarvis inside our own window (WebView2, a part of Windows 11). Only the address of our own server ever opens here:
//! links to other places go to the owner's normal browser, and only that page may use the microphone or the camera.
use crate::{conf::{conf, log}, net};
use std::{cell::{Cell, RefCell}, rc::Rc};
use webview2_com::{take_pwstr, CoreWebView2EnvironmentOptions, CreateCoreWebView2ControllerCompletedHandler, CreateCoreWebView2EnvironmentCompletedHandler, DocumentTitleChangedEventHandler, NavigationCompletedEventHandler, NavigationStartingEventHandler, NewWindowRequestedEventHandler, PermissionRequestedEventHandler, ProcessFailedEventHandler, WebResourceRequestedEventHandler, WebMessageReceivedEventHandler, Microsoft::Web::WebView2::Win32::*};
use windows::{core::{Result, *}, Win32::{Foundation::*, UI::{Shell::ShellExecuteW, WindowsAndMessaging::*}}};

/// What the window has to know.
pub enum Told { /** the page wants to be signed in again */ Link, Title(String), Notice(String, String), /** the picture of the page is gone: make it new */ Broken, Failed(String), Made, /** our page did not come */ Lost, Opened }
type Tell = Rc<dyn Fn(Told)>;
pub struct Web { ctl: RefCell<Option<ICoreWebView2Controller>>, view: RefCell<Option<ICoreWebView2>>, /** the one address that may open */ port: Rc<Cell<u16>>, making: Cell<bool>, pub pid: Cell<u32> }

/// The version of WebView2 on this computer, or None.
pub fn installed() -> Option<String> { let mut v = PWSTR::null(); unsafe { GetAvailableCoreWebView2BrowserVersionString(PCWSTR::null(), &mut v).ok()?; } let s = take_pwstr(v); (!s.is_empty()).then_some(s) }
/// Exactly http://127.0.0.1:<our port>/..., nothing that only looks like it.
pub fn own(url: &str, port: u16) -> bool { port != 0 && url.strip_prefix(&format!("http://127.0.0.1:{port}")).is_some_and(|r| r.starts_with('/')) }
/// A link for the owner's normal browser. Only web and mail addresses, never one of this computer that is ours.
pub fn outside(url: &str, port: u16) { let l = url.to_ascii_lowercase(); if !(l.starts_with("https://") || l.starts_with("http://") || l.starts_with("mailto:")) || own(url, port) || url.len() > 8000 || url.chars().any(|c| c.is_control() || c == '"' || c == ' ') { log("a link was not opened"); return } unsafe { ShellExecuteW(None, w!("open"), &HSTRING::from(url), None, None, SW_SHOWNORMAL); } }

fn text(f: impl FnOnce(*mut PWSTR) -> Result<()>) -> String { let mut p = PWSTR::null(); if f(&mut p).is_err() { return String::new() } take_pwstr(p) }
fn yes(f: impl FnOnce(*mut BOOL) -> Result<()>) -> bool { let mut b = BOOL(0); f(&mut b).is_ok() && b.as_bool() }

impl Web {
    pub fn new() -> Rc<Web> { Rc::new(Web { ctl: Default::default(), view: Default::default(), port: Default::default(), making: Cell::new(false), pid: Cell::new(0) }) }
    pub fn there(&self) -> bool { self.view.borrow().is_some() }
    pub fn make(self: &Rc<Self>, hwnd: HWND, tell: Tell) {
        if self.there() || self.making.replace(true) { return }
        let me = self.clone(); let t = tell.clone(); let o = CoreWebView2EnvironmentOptions::default();
        // The page may speak without a click first, and it keeps hearing "Hey Jarvis" while the window is closed. It never needs the internet, only our server: no other name is even looked up.
        unsafe { o.set_additional_browser_arguments("--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-features=IntensiveWakeUpThrottling,msSmartScreenProtection --host-resolver-rules=\"MAP * ~NOTFOUND, EXCLUDE 127.0.0.1\"".into()); o.set_exclusive_user_data_folder_access(true); }
        let r = unsafe { CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &HSTRING::from(conf().data.join("app").join("window").as_path()), &ICoreWebView2EnvironmentOptions::from(o), &CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(move |r, env| {
            let env = match (r, env) { (Ok(()), Some(e)) => e, (r, _) => { me.making.set(false); t(Told::Failed(format!("{r:?}"))); return Ok(()) } };
            let (m, tt, e) = (me.clone(), t.clone(), env.clone());
            let r = env.CreateCoreWebView2Controller(hwnd, &CreateCoreWebView2ControllerCompletedHandler::create(Box::new(move |r, c| { m.making.set(false); match (r, c) { (Ok(()), Some(c)) => match m.ready(c, e, tt.clone()) { Ok(()) => tt(Told::Made), Err(e) => tt(Told::Failed(e.to_string())) }, (r, _) => tt(Told::Failed(format!("{r:?}"))) } Ok(()) })));
            if let Err(e) = r { me.making.set(false); t(Told::Failed(e.to_string())) } Ok(())
        }))) };
        if let Err(e) = r { self.making.set(false); tell(Told::Failed(e.to_string())) }
    }
    fn ready(&self, c: ICoreWebView2Controller, env: ICoreWebView2Environment, tell: Tell) -> Result<()> { unsafe {
        let v = c.CoreWebView2()?; let s = v.Settings()?; let mut tok = 0i64;
        s.SetAreDevToolsEnabled(false)?; s.SetIsStatusBarEnabled(false)?; s.SetAreHostObjectsAllowed(false)?; s.SetIsBuiltInErrorPageEnabled(false)?;
        if let Ok(s) = s.cast::<ICoreWebView2Settings3>() { s.SetAreBrowserAcceleratorKeysEnabled(false)?; }
        if let Ok(s) = s.cast::<ICoreWebView2Settings4>() { s.SetIsPasswordAutosaveEnabled(false)?; s.SetIsGeneralAutofillEnabled(false)?; }
        if let Ok(s) = s.cast::<ICoreWebView2Settings6>() { s.SetIsSwipeNavigationEnabled(false)?; }
        if let Ok(c) = c.cast::<ICoreWebView2Controller2>() { c.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR { A: 255, R: 11, G: 18, B: 20 })?; }

        let last = Rc::new(Cell::new(0u64)); let (port, id) = (self.port.clone(), last.clone());
        v.add_NavigationStarting(&NavigationStartingEventHandler::create(Box::new(move |_, a| { let Some(a) = a else { return Ok(()) }; let u = text(|p| a.Uri(p)); if !own(&u, port.get()) { a.SetCancel(true)?; if yes(|b| a.IsUserInitiated(b)) { outside(&u, port.get()) } else { log("something else wanted to open in the window: refused") } } else { let mut n = 0; a.NavigationId(&mut n)?; id.set(n) } Ok(()) })), &mut tok)?;
        let port = self.port.clone(); // frames: our own page, or what it made itself
        v.add_FrameNavigationStarting(&NavigationStartingEventHandler::create(Box::new(move |_, a| { let Some(a) = a else { return Ok(()) }; let u = text(|p| a.Uri(p)); if !(own(&u, port.get()) || u.starts_with(&format!("blob:http://127.0.0.1:{}/", port.get())) || u == "about:blank" || u == "about:srcdoc") { a.SetCancel(true)? } Ok(()) })), &mut tok)?;
        // Refusing alone is too late: the first request is already on its way then (seen on real Windows). So a page from elsewhere gets its answer here. That does not hold for frames: they are never shown, but only the frame-src rule our server sends with every page keeps their first request in.
        // The same for our own address when another program stands there now: it would get our page's place, and with it the sign-in and the microphone.
        let (port, t) = (self.port.clone(), tell.clone()); v.AddWebResourceRequestedFilter(w!("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT)?;
        v.add_WebResourceRequested(&WebResourceRequestedEventHandler::create(Box::new(move |_, a| { let Some(a) = a else { return Ok(()) }; let q = a.Request()?; let ours = own(&text(|p| q.Uri(p)), port.get()); if ours && net::still(port.get()) { return Ok(()) } a.SetResponse(&env.CreateWebResourceResponse(None, 403, w!("No"), w!(""))?)?; if ours { log("our server is not at its port, so nothing is opened there"); t(Told::Lost) } Ok(()) })), &mut tok)?;
        let port = self.port.clone();
        v.add_NewWindowRequested(&NewWindowRequestedEventHandler::create(Box::new(move |_, a| { let Some(a) = a else { return Ok(()) }; a.SetHandled(true)?; let u = text(|p| a.Uri(p)); if yes(|b| a.IsUserInitiated(b)) { outside(&u, port.get()) } else { log("a link opened itself: refused") } Ok(()) })), &mut tok)?;
        let port = self.port.clone();
        v.add_PermissionRequested(&PermissionRequestedEventHandler::create(Box::new(move |_, a| { let Some(a) = a else { return Ok(()) }; let mut k = COREWEBVIEW2_PERMISSION_KIND::default(); a.PermissionKind(&mut k)?; let ok = own(&text(|p| a.Uri(p)), port.get()) && (k == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE || k == COREWEBVIEW2_PERMISSION_KIND_CAMERA); log(&format!("permission {}: {}", k.0, if ok { "yes, for our own page" } else { "no" }));
            if let Ok(a) = a.cast::<ICoreWebView2PermissionRequestedEventArgs3>() { let _ = a.SetSavesInProfile(false); } a.SetState(if ok { COREWEBVIEW2_PERMISSION_STATE_ALLOW } else { COREWEBVIEW2_PERMISSION_STATE_DENY }) })), &mut tok)?;
        let (port, t) = (self.port.clone(), tell.clone());
        v.add_WebMessageReceived(&WebMessageReceivedEventHandler::create(Box::new(move |_, a| { let Some(a) = a else { return Ok(()) }; if !own(&text(|p| a.Source(p)), port.get()) { return Ok(()) } let m = text(|p| a.TryGetWebMessageAsString(p));
            if m == "link" { t(Told::Link) } else if let Ok(j) = serde_json::from_str::<serde_json::Value>(&m) { if let (Some(a), Some(b)) = (j["notice"]["title"].as_str(), j["notice"]["text"].as_str()) { t(Told::Notice(a.into(), b.into())) } } Ok(()) })), &mut tok)?;
        let t = tell.clone(); v.add_DocumentTitleChanged(&DocumentTitleChangedEventHandler::create(Box::new(move |v, _| { if let Some(v) = v { t(Told::Title(text(|p| v.DocumentTitle(p)))) } Ok(()) })), &mut tok)?;
        let t = tell.clone(); v.add_ProcessFailed(&ProcessFailedEventHandler::create(Box::new(move |_, a| { let mut k = COREWEBVIEW2_PROCESS_FAILED_KIND::default(); if let Some(a) = a { a.ProcessFailedKind(&mut k)?; } log(&format!("a part of the window crashed ({})", k.0));
            if [COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED, COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED].contains(&k) { t(Told::Broken) } Ok(()) })), &mut tok)?;
        let t = tell.clone(); v.add_NavigationCompleted(&NavigationCompletedEventHandler::create(Box::new(move |_, a| { let Some(a) = a else { return Ok(()) }; let mut n = 0; a.NavigationId(&mut n)?; if yes(|b| a.IsSuccess(b)) { log("the page is open"); t(Told::Opened) } else { let mut e = COREWEBVIEW2_WEB_ERROR_STATUS::default(); a.WebErrorStatus(&mut e)?; log(&format!("the page did not open ({})", e.0)); if n == last.get() && e != COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED { t(Told::Lost) } } Ok(()) })), &mut tok)?;
        let mut pid = 0; if v.BrowserProcessId(&mut pid).is_ok() { self.pid.set(pid) } *self.view.borrow_mut() = Some(v); *self.ctl.borrow_mut() = Some(c); Ok(())
    } }
    pub fn open(&self, url: &str, port: u16) { self.port.set(port); let v = self.view.borrow().clone(); if let Some(v) = v { if let Err(e) = unsafe { v.Navigate(&HSTRING::from(url)) } { log(&format!("navigate: {e}")) } } }
    pub fn place(&self, r: RECT, show: bool) { let c = self.ctl.borrow().clone(); if let Some(c) = c { unsafe { let _ = c.SetBounds(r); let mut was = BOOL(0); let _ = c.IsVisible(&mut was); if was.as_bool() != show { let _ = c.SetIsVisible(show); } } } }
    pub fn moved(&self) { let c = self.ctl.borrow().clone(); if let Some(c) = c { unsafe { let _ = c.NotifyParentWindowPositionChanged(); } } }
    pub fn focus(&self) { let c = self.ctl.borrow().clone(); if let Some(c) = c { unsafe { let _ = c.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC); } } }
    pub fn close(&self) { self.view.borrow_mut().take(); let c = self.ctl.borrow_mut().take(); if let Some(c) = c { unsafe { let _ = c.Close(); } } }
}
