//! Runs a list of steps on one thread. Each step finds its target fresh, checks it is what was approved, then acts.
use crate::eyes::{self, *};
use crate::state::*;
use crate::{input, win};
use serde_json::{json, Value};
use std::sync::atomic::Ordering::*;
use std::sync::mpsc::channel;
use std::time::{Duration, Instant};
use windows::core::*;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::WindowsAndMessaging::{GetAncestor, GetForegroundWindow, GA_ROOT};

type R<T> = std::result::Result<T, Value>;
fn e(s: impl Into<String>) -> Value { json!({"err": s.into()}) }

/// What an approval is tied to. If any part differs when we get there, the step is refused.
fn print(act: &str, i: Option<&Item>, h: isize, extra: &str) -> Value {
    let w = win::info(h); json!({"act":act,"name":i.map(|i| i.name.as_str()).unwrap_or(""),"role":i.map(|i| i.role).unwrap_or(""),"app":w.app,"win":w.title.trim_start_matches(['*',' ']),"what":extra})
}
fn harmless_key(k: &str) -> bool { matches!(k.to_lowercase().replace(' ', "").as_str(), "tab" | "shift+tab" | "up" | "down" | "left" | "right" | "home" | "end" | "pageup" | "pagedown" | "ctrl+home" | "ctrl+end" | "ctrl+c" | "ctrl+a" | "ctrl+f" | "ctrl+shift+home" | "ctrl+shift+end" | "shift+home" | "shift+end" | "shift+left" | "shift+right" | "shift+up" | "shift+down") }
fn typeable(i: &Item, app: &str) -> bool { !i.password && i.pats & P_READONLY == 0 && matches!(i.role, "edit" | "combo" | "document" | "spinner") && (i.role != "document" || i.pats & P_VALUE != 0 || matches!(app, "notepad.exe" | "winword.exe")) } // a page that does not say it is editable may treat letters as shortcuts
/// The floor. It never decides that a button is safe from its words: anything not on this short list needs an approval that names it.
fn harmless(act: &str, i: Option<&Item>, text: &str, app: &str) -> bool {
    let Some(i) = i else { return act == "key" && harmless_key(text) };
    match act {
        "click" => matches!(i.role, "edit" | "tab" | "combo") && !i.password || (i.role == "menuitem" && i.pats & P_EXPAND != 0),
        "press" => matches!(i.role, "tab") || (i.pats & P_EXPAND != 0 && i.pats & (P_INVOKE | P_TOGGLE) == 0 && matches!(i.role, "combo" | "treeitem" | "menuitem")),
        "type" | "set" => typeable(i, app) && !text.contains(['\n', '\r']),
        "key" => harmless_key(text),
        _ => false,
    }
}
fn gate(s: &Value, act: &str, i: Option<&Item>, h: isize, text: &str) -> R<()> {
    if harmless(act, i, text, &win::info(h).app) { return Ok(()) }
    let what = &if act == "drag" { text.to_string() } else { what(act, text) };
    let fp = print(act, i, h, what);
    match &s["approved"] { Value::Null => Err(json!({"err":"needs_approval","target":fp})), a if *a == fp => Ok(()), a => Err(json!({"err":"changed","target":fp,"approved":a})) }
}
fn target(u: &Uia, s: &Value, wait: bool) -> R<Item> {
    let q = if s["q"].is_object() { &s["q"] } else { s };
    let end = Instant::now() + Duration::from_millis(s["ms"].as_u64().unwrap_or(3000)); let mut seq = 0;
    loop {
        if halted() { return Err(e(halt_reason())) }
        if let Some((i, twin)) = eyes::find(q) {
            if twin { return Err(json!({"err":"ambiguous","line":line(&i)})) }
            // The list may be a few ms old: ask the control itself before trusting it.
            if let Some(f) = eyes::refetch(u, &i) { if f.name == i.name && f.role == i.role { if !f.enabled { return Err(json!({"err":"disabled","line":line(&f)})) } return Ok(f) } }
            eyes::dirty(0);
        } else if q["id"].is_u64() && q["name"].is_null() { return Err(e("gone")) }
        if !wait || Instant::now() >= end { return Err(e("not_found")) }
        seq = eyes::wait_change(seq, 40); // wakes the moment the list changes; 40 ms only so a pause is noticed
    }
}
fn center(i: &Item) -> (i32, i32) { ((i.rect.left + i.rect.right) / 2, (i.rect.top + i.rect.bottom) / 2) }
fn root_of(i: &Item) -> isize { let (x, y) = center(i); let h = win::at(x, y); if h != 0 { h } else { eyes::current().0 } }
fn can_act(h: isize) -> R<()> {
    if !win::normal_desktop() { return Err(e("locked_or_admin_prompt")) }
    if h != 0 && win::above_us(h) { return Err(e("admin_window")) } Ok(())
}
fn point(u: &Uia, s: &Value) -> R<(i32, i32, Option<Item>)> { // returns what is truly under the point
    let (x, y, want) = if s["x"].is_i64() && s["y"].is_i64() { (s["x"].as_i64().unwrap() as i32, s["y"].as_i64().unwrap() as i32, None) } else { let i = target(u, s, true)?; let c = center(&i); (c.0, c.1, Some(i)) };
    can_act(win::at(x, y))?;
    let got = eyes::at(u, x, y);
    if let Some(w) = want { match &got { Some(g) if g.id == w.id || (g.name == w.name && g.role == w.role) => {}, _ => return Err(json!({"err":"covered","want":line(&w),"found":got.as_ref().map(line)})) } }
    Ok((x, y, got))
}
fn invoke(i: &Item) -> R<&'static str> {
    let (tx, rx) = channel(); let el = i.el.clone(); let (p, role) = (i.pats, i.role);
    // Own thread: some apps do not return from Invoke until the dialog it opened is closed.
    std::thread::spawn(move || { eyes::mta(); unsafe {
        let el = el; let el = &el.0; let r: windows::core::Result<&'static str> = (|| {
            if p & P_TOGGLE != 0 { el.GetCurrentPatternAs::<IUIAutomationTogglePattern>(UIA_TogglePatternId)?.Toggle()?; return Ok("toggle") }
            if p & P_SELECT != 0 && matches!(role, "tab" | "radio" | "item") { el.GetCurrentPatternAs::<IUIAutomationSelectionItemPattern>(UIA_SelectionItemPatternId)?.Select()?; return Ok("select") }
            if p & P_INVOKE != 0 { el.GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId)?.Invoke()?; return Ok("invoke") }
            if p & P_EXPAND != 0 { let x = el.GetCurrentPatternAs::<IUIAutomationExpandCollapsePattern>(UIA_ExpandCollapsePatternId)?; if x.CurrentExpandCollapseState()? == ExpandCollapseState_Expanded { x.Collapse()? } else { x.Expand()? } return Ok("expand") }
            el.GetCurrentPatternAs::<IUIAutomationLegacyIAccessiblePattern>(UIA_LegacyIAccessiblePatternId)?.DoDefaultAction()?; Ok("default")
        })(); let _ = tx.send(r.map_err(|e| e.to_string()));
    } });
    match rx.recv_timeout(Duration::from_millis(400)) { Ok(Ok(s)) => Ok(s), Ok(Err(m)) => Err(json!({"err":"no_pattern","msg":m})), Err(_) => Ok("sent") }
}
fn step(u: &Uia, s: &Value, dry: bool) -> R<Value> {
    let act = s["do"].as_str().unwrap_or(""); let text = s["text"].as_str().unwrap_or("");
    let win_front = || unsafe { GetForegroundWindow().0 as isize };
    match act {
        "click" => { let (x, y, i) = point(u, s)?; gate(s, "click", i.as_ref(), win::at(x, y), "")?; if dry { return Ok(json!({})) }
            crate::overlay::pointer(x, y); input::click(x, y, s["button"].as_str().unwrap_or("left"), s["count"].as_u64().unwrap_or(1) as u32).map_err(e)?; Ok(json!({"on":i.as_ref().map(line)})) }
        "press" => { let i = target(u, s, !dry)?; let h = root_of(&i); can_act(h)?; gate(s, "press", Some(&i), h, "")?; if dry { return Ok(json!({})) }
            let c = center(&i); crate::overlay::pointer(c.0, c.1);
            match invoke(&i) { Ok(how) => Ok(json!({"how":how})), Err(_) => { let (x, y, g) = point(u, s)?; gate(s, "press", g.as_ref(), win::at(x, y), "")?; input::click(x, y, "left", 1).map_err(e)?; Ok(json!({"how":"mouse"})) } } }
        "set" => { let i = target(u, s, !dry)?; let h = root_of(&i); can_act(h)?; gate(s, "set", Some(&i), h, text)?; if dry { return Ok(json!({})) }
            let r = unsafe { i.el.0.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId).and_then(|p| p.SetValue(&BSTR::from(text)).and_then(|_| p.CurrentValue())) };
            if r.is_ok_and(|v| v == text) { return Ok(json!({"how":"value"})) }
            let (x, y, _) = point(u, s)?; input::click(x, y, "left", 1).map_err(e)?; wait_focus(u, &i)?; // Not ctrl+a: older edit boxes ignore it, and the new text would land inside the old.
            input::chord("ctrl+home").and_then(|_| input::chord("ctrl+shift+end")).and_then(|_| if text.is_empty() { input::chord("delete") } else { Ok(()) }).map_err(e)?; input::type_text(text, unsafe { GetForegroundWindow().0 as isize }).map_err(|x| json!({"err":x.1,"typed":x.0}))?;
            // Read it back where the app lets us.
            if i.pats & P_VALUE != 0 && !i.password { let t = Instant::now(); while eyes::text(u, &i, 20000) != text { if t.elapsed().as_millis() > 300 { return Err(e("value_differs")) } if !nap(5) { return Err(e(halt_reason())) } } }
            Ok(json!({"how":"typed","checked":i.pats & P_VALUE != 0})) }
        "focus" => { let i = target(u, s, !dry)?; if dry { return Ok(json!({})) } can_act(root_of(&i))?; unsafe { i.el.0.SetFocus() }.map_err(|x| e(x.message()))?; Ok(json!({})) }
        "reveal" => { let i = target(u, s, !dry)?; if dry { return Ok(json!({})) } unsafe { i.el.0.GetCurrentPatternAs::<IUIAutomationScrollItemPattern>(UIA_ScrollItemPatternId).and_then(|p| p.ScrollIntoView()) }.map_err(|x| e(x.message()))?; Ok(json!({})) }
        "type" | "key" => { let h = win_front(); can_act(h)?; let k = s["keys"].as_str().unwrap_or(""); let t = if act == "key" { k } else { text };
            let f = if act == "key" && harmless_key(k) { None } else { eyes::focused(u) }; gate(s, act, f.as_ref(), h, t)?; if dry { return Ok(json!({})) }
            if act == "key" { input::chord(k).map_err(e)?; Ok(json!({})) } else { input::type_text(text, unsafe { GetForegroundWindow().0 as isize }).map(|n| json!({"typed":n})).map_err(|x| json!({"err":x.1,"typed":x.0})) } }
        "move" | "wheel" => { if dry { return Ok(json!({})) } let (x, y) = if s["x"].is_i64() { (s["x"].as_i64().unwrap_or(0) as i32, s["y"].as_i64().unwrap_or(0) as i32) } else if act == "wheel" && s["id"].is_null() && s["q"].is_null() { input::cursor() } else { center(&target(u, s, true)?) }; can_act(win::at(x, y))?;
            if act == "move" { input::move_to(x, y).map_err(e)? } else { input::wheel(x, y, s["dx"].as_i64().unwrap_or(0) as i32, s["dy"].as_i64().unwrap_or(0) as i32).map_err(e)? } Ok(json!({})) }
        "drag" => { let n = |k: &str, j: usize| s[k][j].as_i64().unwrap_or(0) as i32; let (a, b) = ((n("from", 0), n("from", 1)), (n("to", 0), n("to", 1))); let h = win::at(a.0, a.1); can_act(h)?; can_act(win::at(b.0, b.1))?;
            let i = eyes::at(u, a.0, a.1); let j = eyes::at(u, b.0, b.1); gate(s, "drag", i.as_ref(), h, &format!("onto {}", j.map(|j| j.name).unwrap_or_default()))?; if dry { return Ok(json!({})) } input::drag(a, b, s["ms"].as_u64().unwrap_or(120)).map_err(e)?; Ok(json!({})) }
        "front" => { if dry { return Ok(json!({})) } win::front(s["hwnd"].as_i64().unwrap_or(0) as isize).map_err(e)?; Ok(json!({})) }
        "win" => { let h = match s["hwnd"].as_i64() { Some(h) if h != 0 => h as isize, _ => win_front() }; let what = s["what"].as_str().unwrap_or(""); can_act(h)?;
            if what == "close" { let fp = json!({"act":"close","app":win::info(h).app,"win":win::info(h).title.trim_start_matches(['*',' '])}); if s["approved"].is_null() { return Err(json!({"err":"needs_approval","target":fp})) } if s["approved"] != fp { return Err(json!({"err":"changed","target":fp})) } }
            if dry { return Ok(json!({})) } win::arrange(h, what).map_err(e)?; Ok(json!({})) }
        "wait" => { if dry { return Ok(json!({})) } wait_for(s) }
        "open" => { let t = s["target"].as_str().unwrap_or(""); if !crate::routes::harmless_target(t) { let fp = json!({"act":"open","what":t}); if s["approved"].is_null() { return Err(json!({"err":"needs_approval","target":fp})) } if s["approved"] != fp { return Err(json!({"err":"changed","target":fp})) } }
            if dry { return Ok(json!({})) } crate::routes::open(t).map_err(e)?; Ok(json!({})) }
        "nap" => { if !dry && !nap(s["ms"].as_u64().unwrap_or(0).min(5000)) { return Err(e(halt_reason())) } Ok(json!({})) }
        o => Err(e(format!("unknown_step {o}"))),
    }
}
fn wait_focus(u: &Uia, i: &Item) -> R<()> { let t = Instant::now(); while t.elapsed().as_millis() < 300 { if eyes::focused(u).is_some_and(|f| f.id == i.id || (f.role == i.role && f.name == i.name)) { return Ok(()) } if !nap(3) { return Err(e(halt_reason())) } } Err(e("focus_failed")) }
/// {"gone":true} waits for it to disappear; "title" waits for a front window whose title contains the text.
fn wait_for(s: &Value) -> R<Value> {
    let t = Instant::now(); let ms = s["ms"].as_u64().unwrap_or(5000); let gone = s["gone"] == true; let mut seq = 0;
    loop {
        if halted() { return Err(e(halt_reason())) }
        let ok = if let Some(w) = s["title"].as_str() { unsafe { win::info(GetAncestor(GetForegroundWindow(), GA_ROOT).0 as isize).title.to_lowercase().contains(&w.to_lowercase()) } } else { eyes::find(if s["q"].is_object() { &s["q"] } else { s }).is_some() != gone };
        if ok { return Ok(json!({"after_ms":t.elapsed().as_millis() as u64})) }
        if t.elapsed().as_millis() as u64 > ms { return Err(e("timeout")) }
        seq = eyes::wait_change(seq, if s["title"].is_string() { 5 } else { 40 }); let _ = HWND::default();
    }
}
pub fn run(u: &Uia, m: &Value) -> Value {
    let empty = vec![]; let steps = m["steps"].as_array().unwrap_or(&empty); let dry = m["dry"] == true;
    if dry { // "what will you have to ask me?", answered before anything is touched, so approvals can be grouped and asked early
        let r: Vec<Value> = steps.iter().map(|s| match step(u, s, true) { Ok(_) => json!({"ok":true}), Err(e) => e }).collect(); return json!({"dry":r});
    }
    if STOPPED.load(SeqCst) || PAUSED.load(SeqCst) { return json!({"ok":false,"done":0,"err":halt_reason()}) }
    if !watched() { return json!({"ok":false,"done":0,"err":"no_watcher"}) } // nobody is watching the owner's mouse and keyboard, so we do not touch anything
    // The owner's hand is on the mouse right now: wait until it rests instead of fighting it.
    let quiet = m["quiet"].as_u64().unwrap_or(150); let t = Instant::now();
    while OWNER_LAST.load(Relaxed) != 0 && now_ms().saturating_sub(OWNER_LAST.load(Relaxed)) < quiet { if t.elapsed().as_millis() > 3000 { return json!({"ok":false,"done":0,"err":"owner_busy"}) } std::thread::sleep(Duration::from_millis(5)) }
    crate::guard::acting(true);
    let mut out = vec![]; let mut fail = Value::Null;
    for (k, s) in steps.iter().enumerate() {
        if halted() { fail = json!({"err":halt_reason(),"at":k}); break } if !watched() { fail = json!({"err":"no_watcher","at":k}); break }
        let t = now_us(); let r = step(u, s, false); let ms = (now_us() - t) as f64 / 1000.0; eyes::dirty(0);
        match r { Ok(mut v) => { v["ms"] = json!(ms); out.push(v) } Err(mut v) => { v["at"] = json!(k); v["ms"] = json!(ms); fail = v; break } }
    }
    crate::guard::acting(false); if halted() { input::release_all() }
    let mut r = json!({"ok":fail.is_null(),"done":out.len(),"steps":out});
    if !fail.is_null() { r["fail"] = fail }
    if let Some(since) = m["observe"].as_u64() { // act and look in one round trip
        let q = eyes::change_seq(); eyes::wait_change(q, m["settle"].as_u64().unwrap_or(120)); r["see"] = eyes::list(since, 400) }
    r
}

/// Everything code needs to judge a step, read from Windows now, plus the fingerprint an approval must carry. Touches nothing.
pub fn fact(u: &Uia, m: &Value) -> Value {
    let s = &m["step"]; let act = s["do"].as_str().unwrap_or(""); let text = s["text"].as_str().unwrap_or(s["keys"].as_str().unwrap_or(""));
    let r = (|| -> R<(Option<Item>, isize)> { match act {
        "click" | "drag" => { let mut s2 = s.clone(); if act == "drag" { s2["x"] = s["from"][0].clone(); s2["y"] = s["from"][1].clone() } let (x, y, i) = point(u, &s2)?; Ok((i, win::at(x, y))) }
        "press" | "set" => { let i = target(u, s, s["ms"].is_u64())?; let h = root_of(&i); can_act(h)?; Ok((Some(i), h)) }
        "type" | "key" => { let h = unsafe { GetForegroundWindow().0 as isize }; can_act(h)?; Ok((eyes::focused(u), h)) }
        "win" => Ok((None, match s["hwnd"].as_i64() { Some(h) if h != 0 => h as isize, _ => unsafe { GetForegroundWindow().0 as isize } })),
        o => Err(e(format!("unknown_step {o}"))) } })();
    let (i, h) = match r { Ok(x) => x, Err(v) => return v };
    let w = win::info(h); let i2 = if act == "key" && harmless_key(text) { None } else { i.as_ref() };
    let fp = if act == "win" { json!({"act":"close","app":w.app,"win":w.title.trim_start_matches(['*',' '])}) } else { print(act, i2, h, &what(act, text)) };
    let at = i.as_ref().map(center); let (doc, fields) = eyes::around(h, at, i.as_ref().map(|i| i.id), if m["fresh"] == true { Some(u) } else { None });
    json!({"app":w.app,"title":w.title,"class":w.class,"hwnd":h,"item":i.as_ref().map(eyes::rec),"doc":doc,"fields":fields,"fp":fp,"free":act != "win" && harmless(act, i2, text, &w.app)})
}
fn what(act: &str, text: &str) -> String {
    // An approval to type covers exactly this text, by fingerprint, so a password is never echoed back.
    if act == "type" || act == "set" { format!("text #{:016x}", text.bytes().fold(0xcbf29ce484222325u64, |a, b| (a ^ b as u64).wrapping_mul(0x100000001b3))) } else if act == "click" || act == "press" { String::new() } else { text.to_string() }
}
