//! The control list, kept in memory. One cross-process call fetches a whole window (CacheRequest); events mark it stale.
use crate::state::*;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicIsize, AtomicU64, Ordering::*};
use std::sync::{Condvar, Mutex, RwLock};
use std::time::{Duration, Instant};
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::System::Com::*;
use windows::Win32::System::Ole::*;
use windows::Win32::System::Variant::*;
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::WindowsAndMessaging::*;

/// UIA client objects are usable from every thread of the multithreaded apartment; all our threads join it.
#[derive(Clone)]
pub struct El(pub IUIAutomationElement);
unsafe impl Send for El {} unsafe impl Sync for El {}
pub struct Uia(pub IUIAutomation, pub IUIAutomationCacheRequest, pub IUIAutomationCondition);
unsafe impl Send for Uia {} unsafe impl Sync for Uia {}

pub const P_INVOKE: u32 = 1; pub const P_VALUE: u32 = 2; pub const P_TOGGLE: u32 = 4; pub const P_SELECT: u32 = 8; pub const P_EXPAND: u32 = 16; pub const P_REVEAL: u32 = 32; pub const P_READONLY: u32 = 64;

#[derive(Clone)]
pub struct Item { pub id: u32, pub role: &'static str, pub name: String, pub value: String, /* what an approval shows and is tied to: the whole text, not the short form above. */ pub full: String, pub rect: RECT, pub pats: u32, pub enabled: bool, pub focus: bool, pub password: bool, pub off: bool, pub state: &'static str, pub el: El, pub gen: u64 }
#[derive(Default)]
pub struct Model { pub hwnd: isize, pub title: String, pub app: String, pub items: Vec<Item>, pub gen: u64, pub base: u64, pub built: u64, pub build_us: u64, pub gone: Vec<(u64, u32)>, pub err: String }

pub static MODEL: RwLock<Option<Model>> = RwLock::new(None);
static CH: (Mutex<u64>, Condvar) = (Mutex::new(0), Condvar::new()); // bumped at every new model
static FG: AtomicIsize = AtomicIsize::new(0);
static DIRTY_AT: AtomicU64 = AtomicU64::new(0); // first unseen change, in us; 0 = clean
static LAST_DIRTY: AtomicU64 = AtomicU64::new(0);
static WAKE: (Mutex<bool>, Condvar) = (Mutex::new(false), Condvar::new());
static IDS: Mutex<Option<HashMap<Vec<i32>, u32>>> = Mutex::new(None);
static NEXT: AtomicU64 = AtomicU64::new(1);
static WARM: Mutex<Vec<Model>> = Mutex::new(Vec::new()); // last few windows, shown at once when the owner comes back

pub fn kick() { *WAKE.0.lock().unwrap() = true; WAKE.1.notify_all(); }
pub fn foreground(h: isize) { FG.store(h, SeqCst); event(json!({"ev":"front","hwnd":h,"t":now_ms()})); if WATCH.load(Relaxed) { kick() } }
pub fn dirty(h: isize) {
    if !WATCH.load(Relaxed) { return }
    if h != 0 { let fg = FG.load(Relaxed); unsafe { // only this window, its children and its popups
        if h != fg && GetAncestor(HWND(h as _), GA_ROOTOWNER).0 as isize != GetAncestor(HWND(fg as _), GA_ROOTOWNER).0 as isize { return } } }
    let t = now_us().max(1); LAST_DIRTY.store(t, Relaxed);
    if DIRTY_AT.compare_exchange(0, t, SeqCst, SeqCst).is_ok() { kick() }
}

pub fn mta() { unsafe { let _ = CoInitializeEx(None, COINIT_MULTITHREADED); } }
/// Windows can refuse this for a moment, for example right after an earlier helper was killed. One thread at a time, and try again for up to 5 s:
/// giving up after one refusal left the helper blind until its next start.
pub fn new_uia() -> Result<Uia> {
    static ONE: Mutex<()> = Mutex::new(());
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let mut n = 0u64;
    loop { match make_uia() { Ok(u) => return Ok(u), Err(e) if n >= 25 => return Err(e), Err(_) => { n += 1; std::thread::sleep(Duration::from_millis((20 * n).min(250))) } } }
}
fn make_uia() -> Result<Uia> { unsafe {
    let a: IUIAutomation = CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER).or_else(|_| CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER))?;
    if let Ok(a2) = a.cast::<IUIAutomation2>() { let _ = a2.SetConnectionTimeout(1000); let _ = a2.SetTransactionTimeout(2000); let _ = a2.SetAutoSetFocus(false); }
    if let Ok(a6) = a.cast::<IUIAutomation6>() { let _ = a6.SetCoalesceEvents(CoalesceEventsOptions_Enabled); let _ = a6.SetConnectionRecoveryBehavior(ConnectionRecoveryBehaviorOptions_Enabled); }
    let c = a.CreateCacheRequest()?;
    for p in [UIA_RuntimeIdPropertyId, UIA_NamePropertyId, UIA_ControlTypePropertyId, UIA_BoundingRectanglePropertyId, UIA_IsEnabledPropertyId, UIA_HasKeyboardFocusPropertyId, UIA_IsPasswordPropertyId, UIA_IsOffscreenPropertyId,
        UIA_ValueValuePropertyId, UIA_ValueIsReadOnlyPropertyId, UIA_ToggleToggleStatePropertyId, UIA_SelectionItemIsSelectedPropertyId, UIA_ExpandCollapseExpandCollapseStatePropertyId,
        UIA_IsInvokePatternAvailablePropertyId, UIA_IsValuePatternAvailablePropertyId, UIA_IsTogglePatternAvailablePropertyId, UIA_IsSelectionItemPatternAvailablePropertyId, UIA_IsExpandCollapsePatternAvailablePropertyId, UIA_IsScrollItemPatternAvailablePropertyId] { let _ = c.AddProperty(p); }
    let on = a.CreatePropertyCondition(UIA_IsControlElementPropertyId, &VARIANT::from(true))?;
    let vis = a.CreatePropertyCondition(UIA_IsOffscreenPropertyId, &VARIANT::from(false))?;
    let both = a.CreateAndCondition(&on, &vis).or_else(|_| a.CreateTrueCondition())?; // Wine has no "and"; off-screen items are then dropped in item()
    Ok(Uia(a, c, both))
} }

fn role(ct: UIA_CONTROLTYPE_ID) -> &'static str {
    #[allow(non_upper_case_globals)]
    match ct {
        UIA_ButtonControlTypeId => "button", UIA_CheckBoxControlTypeId => "checkbox", UIA_ComboBoxControlTypeId => "combo", UIA_EditControlTypeId => "edit", UIA_HyperlinkControlTypeId => "link", UIA_ImageControlTypeId => "image",
        UIA_ListItemControlTypeId => "item", UIA_ListControlTypeId => "list", UIA_MenuControlTypeId => "menu", UIA_MenuBarControlTypeId => "menubar", UIA_MenuItemControlTypeId => "menuitem", UIA_ProgressBarControlTypeId => "progress",
        UIA_RadioButtonControlTypeId => "radio", UIA_ScrollBarControlTypeId => "scrollbar", UIA_SliderControlTypeId => "slider", UIA_SpinnerControlTypeId => "spinner", UIA_StatusBarControlTypeId => "status", UIA_TabControlTypeId => "tabs",
        UIA_TabItemControlTypeId => "tab", UIA_TextControlTypeId => "text", UIA_ToolBarControlTypeId => "toolbar", UIA_TreeControlTypeId => "tree", UIA_TreeItemControlTypeId => "treeitem", UIA_CustomControlTypeId => "custom",
        UIA_GroupControlTypeId => "group", UIA_DataGridControlTypeId => "grid", UIA_DataItemControlTypeId => "row", UIA_DocumentControlTypeId => "document", UIA_SplitButtonControlTypeId => "splitbutton", UIA_WindowControlTypeId => "window",
        UIA_PaneControlTypeId => "pane", UIA_HeaderControlTypeId => "header", UIA_HeaderItemControlTypeId => "headeritem", UIA_TableControlTypeId => "table", UIA_TitleBarControlTypeId => "titlebar", UIA_SeparatorControlTypeId => "separator", UIA_ThumbControlTypeId => "thumb", _ => "other" }
}
unsafe fn ints(v: &VARIANT) -> Vec<i32> {
    if v.Anonymous.Anonymous.vt.0 != (VT_ARRAY.0 | VT_I4.0) { return vec![] }
    ints_sa(v.Anonymous.Anonymous.Anonymous.parray)
}
unsafe fn ints_sa(sa: *const SAFEARRAY) -> Vec<i32> {
    if sa.is_null() { return vec![] }
    let n = (SafeArrayGetUBound(sa, 1).unwrap_or(-1) + 1).max(0) as usize; let mut p = std::ptr::null_mut();
    if SafeArrayAccessData(sa, &mut p).is_err() { return vec![] }
    let r = std::slice::from_raw_parts(p as *const i32, n).to_vec(); let _ = SafeArrayUnaccessData(sa); r
}
unsafe fn b(e: &IUIAutomationElement, p: UIA_PROPERTY_ID) -> bool { e.GetCachedPropertyValueEx(p, true).is_ok_and(|v| { let a = &v.Anonymous.Anonymous; a.vt == VT_BOOL && a.Anonymous.boolVal.0 != 0 }) }
unsafe fn n(e: &IUIAutomationElement, p: UIA_PROPERTY_ID) -> i32 { e.GetCachedPropertyValueEx(p, true).map(|v| { let a = &v.Anonymous.Anonymous; if a.vt == VT_I4 { a.Anonymous.lVal } else { -1 } }).unwrap_or(-1) }
fn clip(s: String, n: usize) -> String { let s = s.replace(['\r', '\n', '\t'], " "); if s.chars().count() > n { s.chars().take(n).collect::<String>() + "…" } else { s } }

/// Up to 4000 letters, and for a longer text a number made from all of it, so a change anywhere in it is noticed.
fn whole(s: &str) -> String { if s.chars().count() <= 4000 { return s.replace('\r', "") } format!("{}… (#{:016x})", s.chars().take(4000).collect::<String>(), s.bytes().fold(0xcbf29ce484222325u64, |a, b| (a ^ b as u64).wrapping_mul(0x100000001b3))) }

/// Turns a cached element into our record without any further cross-process call.
pub unsafe fn item(e: IUIAutomationElement) -> Item {
    let role = role(e.CachedControlType().unwrap_or_default());
    // Unknown counts as a password field: a control that will not say must not be read or typed into.
    let password = e.GetCachedPropertyValueEx(UIA_IsPasswordPropertyId, false).map(|v| { let a = &v.Anonymous.Anonymous; a.vt != VT_BOOL || a.Anonymous.boolVal.0 != 0 }).unwrap_or(true);
    let mut p = 0;
    for (id, f) in [(UIA_IsInvokePatternAvailablePropertyId, P_INVOKE), (UIA_IsValuePatternAvailablePropertyId, P_VALUE), (UIA_IsTogglePatternAvailablePropertyId, P_TOGGLE), (UIA_IsSelectionItemPatternAvailablePropertyId, P_SELECT), (UIA_IsExpandCollapsePatternAvailablePropertyId, P_EXPAND), (UIA_IsScrollItemPatternAvailablePropertyId, P_REVEAL)] { if b(&e, id) { p |= f } }
    if p & P_VALUE != 0 && b(&e, UIA_ValueIsReadOnlyPropertyId) { p |= P_READONLY }
    let state = if p & P_TOGGLE != 0 { match n(&e, UIA_ToggleToggleStatePropertyId) { 1 => "on", 0 => "off", 2 => "mixed", _ => "" } }
        else if p & P_EXPAND != 0 { match n(&e, UIA_ExpandCollapseExpandCollapseStatePropertyId) { 0 => "closed", 1 | 2 => "open", _ => "" } }
        else if p & P_SELECT != 0 && b(&e, UIA_SelectionItemIsSelectedPropertyId) { "selected" } else { "" };
    let value = if password { "(hidden)".into() } else if p & P_VALUE != 0 { e.GetCachedPropertyValueEx(UIA_ValueValuePropertyId, true).ok().and_then(|v| vstr(&v)).unwrap_or_default() } else { String::new() };
    let full = if !password && matches!(role, "edit" | "combo" | "document") { whole(&value) } else { String::new() }; let value = clip(value, 200);
    let rid = e.GetCachedPropertyValueEx(UIA_RuntimeIdPropertyId, true).map(|v| ints(&v)).unwrap_or_default();
    let rid = if rid.is_empty() { e.GetRuntimeId().map(|p| { let v = ints_sa(p); let _ = SafeArrayDestroy(p); v }).unwrap_or_default() } else { rid };
    let id = { let mut g = IDS.lock().unwrap(); let m = g.get_or_insert_with(HashMap::new); if m.len() > 50_000 { m.clear() }
        if rid.is_empty() { NEXT.fetch_add(1, Relaxed) as u32 } else { *m.entry(rid).or_insert_with(|| NEXT.fetch_add(1, Relaxed) as u32) } };
    Item { id, role, name: clip(e.CachedName().map(|s| s.to_string()).unwrap_or_default(), 160), value, full, rect: e.CachedBoundingRectangle().unwrap_or_default(), pats: p, enabled: e.CachedIsEnabled().map(|x| x.as_bool()).unwrap_or(true),
        focus: e.CachedHasKeyboardFocus().map(|x| x.as_bool()).unwrap_or(false), password, off: e.CachedIsOffscreen().map(|x| x.as_bool()).unwrap_or(false), state, el: El(e), gen: 0 }
}
fn useful(i: &Item) -> bool {
    if i.off || i.rect.right <= i.rect.left || i.rect.bottom <= i.rect.top { return false }
    match i.role { "pane" | "group" | "custom" | "other" | "separator" | "thumb" | "titlebar" | "scrollbar" | "image" | "header" | "window" => (i.pats & (P_INVOKE | P_TOGGLE | P_VALUE | P_SELECT) != 0 && i.role != "scrollbar") || (i.role == "image" && !i.name.is_empty()), "text" => !i.name.trim().is_empty(), _ => true }
}
/// One line per control: short, and stable while nothing changes, which also helps the model's prompt cache.
pub fn line(i: &Item) -> String {
    let mut s = format!("[{}] {} \"{}\"", i.id, i.role, i.name);
    if !i.value.is_empty() && i.value != i.name { s += &format!(" ={:?}", i.value) } if !i.state.is_empty() { s += " "; s += i.state } if !i.enabled { s += " disabled" } if i.focus { s += " focus" } if i.pats & P_READONLY != 0 && i.role == "edit" { s += " readonly" }
    s + &format!(" @{},{}", (i.rect.left + i.rect.right) / 2, (i.rect.top + i.rect.bottom) / 2)
}
fn roots(h: isize) -> Vec<isize> { // the window plus its open menus, drop-downs and dialogs
    let mut v: (Vec<isize>, isize, u32) = (vec![h], h, 0);
    unsafe extern "system" fn cb(w: HWND, l: LPARAM) -> BOOL {
        let v = &mut *(l.0 as *mut (Vec<isize>, isize, u32));
        if w.0 as isize != v.1 && IsWindowVisible(w).as_bool() && v.0.len() < 4 {
            let mut c = [0u16; 32]; let n = GetClassNameW(w, &mut c) as usize; let c = String::from_utf16_lossy(&c[..n]);
            let mut pid = 0; GetWindowThreadProcessId(w, Some(&mut pid));
            if pid == v.2 && (c == "#32768" || c == "ComboLBox" || GetAncestor(w, GA_ROOTOWNER) == GetAncestor(HWND(v.1 as _), GA_ROOTOWNER)) { v.0.push(w.0 as isize) }
        }
        TRUE
    }
    unsafe { GetWindowThreadProcessId(HWND(h as _), Some(&mut v.2)); let _ = EnumWindows(Some(cb), LPARAM(&mut v as *mut _ as isize)); }
    v.0
}
pub fn build(u: &Uia, h: isize) -> Model { unsafe {
    let t = Instant::now(); let started = now_ms(); let mut items = vec![]; let mut err = String::new();
    let mut ok = false;
    for r in roots(h) {
        match u.0.ElementFromHandle(HWND(r as _)).and_then(|e| e.FindAllBuildCache(TreeScope_Descendants, &u.2, &u.1)) {
            Ok(a) => { ok = true; for k in 0..a.Length().unwrap_or(0).min(3000) { if let Ok(e) = a.GetElement(k) { let i = item(e); if useful(&i) { items.push(i) } } } }
            // An empty result comes back as a null pointer, which the bindings report as an error with code 0.
            Err(e) if e.code().is_ok() => ok = true,
            Err(e) => err = format!("{:08x} {}", e.code().0, e.message()),
        }
    }
    if ok { err.clear() }
    let w = crate::win::info(h);
    Model { hwnd: h, title: w.title, app: w.app, items, built: started, build_us: t.elapsed().as_micros() as u64, err, ..Default::default() }
} }
/// Swaps in a new model, keeping "changed since" numbers so the brain only reads what moved.
fn publish(mut m: Model) {
    let mut g = MODEL.write().unwrap();
    let gen = g.as_ref().map(|o| o.gen).unwrap_or(0) + 1; m.gen = gen; m.base = gen;
    if let Some(o) = g.as_ref() { if o.hwnd == m.hwnd {
        m.base = o.base; m.gone = o.gone.clone(); if m.gone.len() > 2000 { m.gone.clear(); m.base = gen; }
        let old: HashMap<u32, &Item> = o.items.iter().map(|i| (i.id, i)).collect();
        for i in m.items.iter_mut() { i.gen = match old.get(&i.id) { Some(p) if line(p) == line(i) => p.gen, _ => gen } }
        let new: std::collections::HashSet<u32> = m.items.iter().map(|i| i.id).collect();
        for i in &o.items { if !new.contains(&i.id) { m.gone.push((gen, i.id)) } }
    } else { for i in m.items.iter_mut() { i.gen = gen } } } else { for i in m.items.iter_mut() { i.gen = gen } }
    if let Some(o) = g.replace(m) { let mut w = WARM.lock().unwrap(); w.retain(|x| x.hwnd != o.hwnd); w.push(o); if w.len() > 4 { w.remove(0); } }
    drop(g); *CH.0.lock().unwrap() += 1; CH.1.notify_all();
}

#[implement(IUIAutomationStructureChangedEventHandler, IUIAutomationPropertyChangedEventHandler, IUIAutomationEventHandler, IUIAutomationFocusChangedEventHandler)]
struct Sink;
impl IUIAutomationStructureChangedEventHandler_Impl for Sink_Impl { fn HandleStructureChangedEvent(&self, _s: Ref<'_, IUIAutomationElement>, _t: StructureChangeType, _r: *const SAFEARRAY) -> Result<()> { UIA_EVENTS.fetch_add(1, Relaxed); dirty(0); Ok(()) } }
impl IUIAutomationPropertyChangedEventHandler_Impl for Sink_Impl { fn HandlePropertyChangedEvent(&self, _s: Ref<'_, IUIAutomationElement>, _p: UIA_PROPERTY_ID, _v: &VARIANT) -> Result<()> { UIA_EVENTS.fetch_add(1, Relaxed); dirty(0); Ok(()) } }
impl IUIAutomationEventHandler_Impl for Sink_Impl { fn HandleAutomationEvent(&self, _s: Ref<'_, IUIAutomationElement>, _e: UIA_EVENT_ID) -> Result<()> { UIA_EVENTS.fetch_add(1, Relaxed); dirty(0); Ok(()) } }
impl IUIAutomationFocusChangedEventHandler_Impl for Sink_Impl { fn HandleFocusChangedEvent(&self, _s: Ref<'_, IUIAutomationElement>) -> Result<()> { UIA_EVENTS.fetch_add(1, Relaxed); dirty(0); Ok(()) } }
pub static UIA_EVENTS: AtomicU64 = AtomicU64::new(0);

/// The watcher: subscribes to the front window, waits for quiet (15 ms, 60 ms at most), then refetches.
pub fn start() {
    std::thread::spawn(|| { mta();
        let mut told = false; let u = loop { match new_uia() { Ok(u) => break u, Err(e) => { if !told { told = true; send(json!({"ev":"error","where":"uia","msg":e.to_string()})) } std::thread::sleep(Duration::from_secs(1)) } } };
        let s: IUIAutomationStructureChangedEventHandler = Sink.into(); let p: IUIAutomationPropertyChangedEventHandler = s.cast().unwrap(); let e: IUIAutomationEventHandler = s.cast().unwrap(); let f: IUIAutomationFocusChangedEventHandler = s.cast().unwrap();
        let (mut sub, mut cur, mut focus_on): (Option<IUIAutomationElement>, isize, bool) = (None, 0, false);
        loop {
            { let mut g = WAKE.0.lock().unwrap(); while !*g { let (h, r) = WAKE.1.wait_timeout(g, Duration::from_millis(1000)).unwrap(); g = h; if r.timed_out() { break } } *g = false; }
            let on = WATCH.load(SeqCst);
            let fg = if on { let h = unsafe { GetForegroundWindow().0 as isize }; FG.store(h, SeqCst); h } else { 0 };
            if fg != cur { unsafe {
                if let Some(o) = sub.take() { let _ = u.0.RemoveStructureChangedEventHandler(&o, &s); let _ = u.0.RemovePropertyChangedEventHandler(&o, &p); let _ = u.0.RemoveAutomationEventHandler(UIA_Window_WindowOpenedEventId, &o, &e); let _ = u.0.RemoveAutomationEventHandler(UIA_Text_TextChangedEventId, &o, &e); }
                cur = fg;
                if !on && focus_on { let _ = u.0.RemoveFocusChangedEventHandler(&f); focus_on = false }
                if fg != 0 {
                    { let mut w = WARM.lock().unwrap(); if let Some(i) = w.iter().position(|m| m.hwnd == fg) { let m = w.remove(i); drop(w); publish(m) } } // last known list at once, marked by its age
                    publish(build(&u, fg)); DIRTY_AT.store(0, SeqCst);
                    if !focus_on { focus_on = u.0.AddFocusChangedEventHandler(None, &f).is_ok() }
                    if let Ok(el) = u.0.ElementFromHandle(HWND(fg as _)) {
                        let _ = u.0.AddStructureChangedEventHandler(&el, TreeScope_Subtree, None, &s);
                        let _ = u.0.AddPropertyChangedEventHandlerNativeArray(&el, TreeScope_Subtree, None, &p, &[UIA_NamePropertyId, UIA_ValueValuePropertyId, UIA_ToggleToggleStatePropertyId, UIA_IsEnabledPropertyId, UIA_ExpandCollapseExpandCollapseStatePropertyId, UIA_IsOffscreenPropertyId]);
                        let _ = u.0.AddAutomationEventHandler(UIA_Window_WindowOpenedEventId, &el, TreeScope_Subtree, None, &e);
                        let _ = u.0.AddAutomationEventHandler(UIA_Text_TextChangedEventId, &el, TreeScope_Subtree, None, &e);
                        sub = Some(el);
                    }
                    dirty(0); // changes during subscription would be missed otherwise
                }
            } continue }
            let d = DIRTY_AT.load(SeqCst); if d == 0 || cur == 0 { continue }
            while now_us() - LAST_DIRTY.load(Relaxed) < 15_000 && now_us() - d < 60_000 { std::thread::sleep(Duration::from_millis(3)) }
            DIRTY_AT.store(0, SeqCst);
            let m = build(&u, cur); let cost = m.build_us; if m.err.is_empty() { publish(m) }
            // Never spend more than about half of one core on a window that repaints forever.
            std::thread::sleep(Duration::from_micros(cost.min(500_000)));
        }
    });
}
pub fn change_seq() -> u64 { *CH.0.lock().unwrap() }
pub fn wait_change(seen: u64, ms: u64) -> u64 { let g = CH.0.lock().unwrap(); if *g != seen { return *g } *CH.1.wait_timeout(g, Duration::from_millis(ms)).unwrap().0 }

fn norm(s: &str) -> String { s.replace('&', "").trim().trim_end_matches(['…', ':', '.']).to_lowercase() }
pub fn find(q: &Value) -> Option<(Item, bool)> { // the bool says whether another control matches just as well
    let g = MODEL.read().unwrap(); let m = g.as_ref()?;
    if let Some(id) = q["id"].as_u64() { return m.items.iter().find(|i| i.id == id as u32).map(|i| (i.clone(), false)) }
    if let Some(a) = q["app"].as_str() { if !m.app.eq_ignore_ascii_case(a) { return None } }
    let (name, role) = (q["name"].as_str().map(norm), q["role"].as_str());
    if name.is_none() && role.is_none() { return None }
    let hit = |f: &dyn Fn(&str) -> bool| -> Vec<&Item> { m.items.iter().filter(|i| i.enabled && role.is_none_or(|r| r == i.role) && f(&norm(&i.name))).collect() };
    let mut v = hit(&|n| name.as_ref().is_none_or(|x| n == x));
    if v.is_empty() && q["exact"] != true { v = hit(&|n| name.as_ref().is_some_and(|x| x.len() > 2 && n.starts_with(x.as_str()))) }
    let k = q["nth"].as_u64().unwrap_or(0) as usize;
    v.get(k).map(|i| ((*i).clone(), q["nth"].is_null() && v.len() > 1))
}
pub fn list(since: u64, max: usize) -> Value {
    let g = MODEL.read().unwrap();
    let Some(m) = g.as_ref() else { return json!({"gen":0,"lines":[]}) };
    let full = since == 0 || since < m.base || since > m.gen;
    let lines: Vec<String> = m.items.iter().filter(|i| full || i.gen > since).take(max).map(line).collect();
    let gone: Vec<u32> = if full { vec![] } else { m.gone.iter().filter(|x| x.0 > since).map(|x| x.1).filter(|id| !m.items.iter().any(|i| i.id == *id)).collect() };
    json!({"gen":m.gen,"full":full,"hwnd":m.hwnd,"title":m.title,"app":m.app,"age":now_ms()-m.built,"stale":DIRTY_AT.load(Relaxed)!=0,"build_ms":m.build_us as f64/1000.0,"total":m.items.len(),"lines":lines,"gone":gone,"err":m.err})
}
pub fn current() -> (isize, String, String) { MODEL.read().unwrap().as_ref().map(|m| (m.hwnd, m.app.clone(), m.title.clone())).unwrap_or_default() }

/// What is really under this point right now, asked of Windows, never of our list.
pub fn at(u: &Uia, x: i32, y: i32) -> Option<Item> { unsafe {
    let e = u.0.ElementFromPointBuildCache(POINT { x, y }, &u.1).or_else(|_| { // second way: the innermost window under the point
        let mut h = WindowFromPoint(POINT { x, y }); loop { let mut p = POINT { x, y }; let _ = windows::Win32::Graphics::Gdi::ScreenToClient(h, &mut p); let c = RealChildWindowFromPoint(h, p); if c.0.is_null() || c == h { break } h = c }
        u.0.ElementFromHandle(h).and_then(|e| e.BuildUpdatedCache(&u.1)) }).ok()?;
    let first = item(e.clone());
    if matches!(first.role, "text" | "image" | "group" | "pane" | "custom") && first.pats & (P_INVOKE | P_TOGGLE | P_SELECT | P_EXPAND) == 0 { // a label inside a button is the button
        let w = u.0.ControlViewWalker().ok()?; let mut c = e;
        for _ in 0..4 { let Ok(p) = w.GetParentElementBuildCache(&c, &u.1) else { break }; let i = item(p.clone()); if i.role == "window" { break } if i.pats & (P_INVOKE | P_TOGGLE | P_SELECT | P_EXPAND) != 0 || matches!(i.role, "button" | "link" | "menuitem") { return Some(i) } c = p }
    }
    Some(first)
} }
pub fn focused(u: &Uia) -> Option<Item> { unsafe {
    let i = u.0.GetFocusedElementBuildCache(&u.1).ok().map(|e| item(e));
    if i.as_ref().is_some_and(|i| !matches!(i.role, "pane" | "window" | "other")) { return i }
    // Nothing useful: ask for the window that has the keyboard inside the front thread.
    let mut g = GUITHREADINFO { cbSize: std::mem::size_of::<GUITHREADINFO>() as u32, ..Default::default() }; if GetGUIThreadInfo(0, &mut g).is_err() || g.hwndFocus.0.is_null() { return i }
    u.0.ElementFromHandle(g.hwndFocus).and_then(|e| e.BuildUpdatedCache(&u.1)).ok().map(|e| item(e)).or(i)
} }
pub fn refetch(u: &Uia, i: &Item) -> Option<Item> { unsafe { i.el.0.BuildUpdatedCache(&u.1).ok().map(|e| item(e)) } }
pub fn text(u: &Uia, i: &Item, max: i32) -> String { unsafe {
    let _ = u; if i.password { return "(hidden)".into() }
    i.el.0.GetCurrentPatternAs::<IUIAutomationTextPattern>(UIA_TextPatternId).and_then(|p| p.DocumentRange()).and_then(|r| r.GetText(max)).map(|s| s.to_string())
        .or_else(|_| i.el.0.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId).and_then(|p| p.CurrentValue()).map(|s| s.to_string())).unwrap_or_default()
} }
pub fn vstr(v: &VARIANT) -> Option<String> { unsafe {
    if v.Anonymous.Anonymous.vt == VT_BSTR { return Some(v.Anonymous.Anonymous.Anonymous.bstrVal.to_string().trim_end_matches('\0').to_string()) }
    let mut o = VARIANT::default(); VariantChangeType(&mut o, v, VAR_CHANGE_FLAGS(0), VT_BSTR).ok()?; if o.Anonymous.Anonymous.vt == VT_BSTR { Some(o.Anonymous.Anonymous.Anonymous.bstrVal.to_string().trim_end_matches('\0').to_string()) } else { None }
} }

/// One control as data: [id, role, name, value, state, flags, x, y, w, h]. flags: 1 focus, 2 disabled, 4 password, 8 opens something, 16 can be pressed, 32 read-only, 64 takes text.
pub fn rec(i: &Item) -> Value {
    let f = i.focus as u32 | (!i.enabled as u32) << 1 | (i.password as u32) << 2 | ((i.pats & P_EXPAND != 0) as u32) << 3 | ((i.pats & (P_INVOKE | P_TOGGLE | P_SELECT) != 0) as u32) << 4 | ((i.pats & P_READONLY != 0) as u32) << 5 | ((i.pats & P_VALUE != 0) as u32) << 6;
    json!([i.id, i.role, i.name, i.value, i.state, f, i.rect.left, i.rect.top, i.rect.right - i.rect.left, i.rect.bottom - i.rect.top])
}
pub fn items(max: usize) -> Value {
    let g = MODEL.read().unwrap(); let Some(m) = g.as_ref() else { return json!({"gen":0,"items":[]}) };
    json!({"gen":m.gen,"hwnd":m.hwnd,"title":m.title,"app":m.app,"age":now_ms()-m.built,"stale":DIRTY_AT.load(Relaxed)!=0,"total":m.items.len(),"items":m.items.iter().take(max).map(rec).collect::<Vec<_>>(),"err":m.err})
}
/// The web page or document that holds a point (its value is the address in Chromium browsers), and the filled-in fields of the window.
/// `fresh`: a question to the owner is about to be asked, so every field is read from the window itself; our list may be a moment old.
pub fn around(h: isize, at: Option<(i32, i32)>, me: Option<u32>, fresh: Option<&Uia>) -> (Value, Value) {
    let g = MODEL.read().unwrap(); let Some(m) = g.as_ref().filter(|m| m.hwnd == h) else { return (Value::Null, json!([])) };
    let area = |i: &Item| (i.rect.right - i.rect.left) as i64 * (i.rect.bottom - i.rect.top) as i64;
    let doc = m.items.iter().filter(|i| i.role == "document" && Some(i.id) != me && at.is_none_or(|(x, y)| x >= i.rect.left && x < i.rect.right && y >= i.rect.top && y < i.rect.bottom)).max_by_key(|i| area(i));
    // Everything that is filled in: texts in full, and boxes that are ticked. More than 60 is said, never left out silently.
    let page = doc.map(|d| json!([d.name, if d.full.is_empty() { &d.value } else { &d.full }])).unwrap_or(Value::Null); let page_id = doc.map(|d| d.id);
    let boxes: Vec<Item> = m.items.iter().filter(|i| Some(i.id) != page_id && !i.password && matches!(i.role, "edit" | "combo" | "document" | "checkbox" | "radio")).cloned().collect(); drop(g);
    let all: Vec<Value> = boxes.into_iter().take(200).map(|i| fresh.and_then(|u| refetch(u, &i)).unwrap_or(i)).filter_map(|i| if !i.full.is_empty() { Some(json!([i.name, i.full])) } else if (matches!(i.role, "checkbox") && matches!(i.state, "on" | "mixed")) || (i.role == "radio" && matches!(i.state, "on" | "selected")) { Some(json!([i.name, "ticked"])) } else { None }).collect();
    let more = all.len().saturating_sub(60); let mut f: Vec<Value> = all.into_iter().take(60).collect(); if more > 0 { f.push(json!(["not shown", format!("{more} more fields")])) }
    (page, json!(f))
}
