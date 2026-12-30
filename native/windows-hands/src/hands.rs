//! Runs a list of steps on one thread. Each step finds its target fresh, checks it is what was approved, then acts.
use crate::eyes::{self, *};
use crate::state::*;
use crate::sure::At;
use crate::typed::even;
use crate::{input, tickets, win};
use serde_json::{json, Value};
use std::sync::atomic::Ordering::*;
use std::sync::mpsc::channel;
use std::time::{Duration, Instant};
use windows::core::*;
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

type R<T> = std::result::Result<T, Value>;
fn e(s: impl Into<String>) -> Value { json!({"err": s.into()}) }

/// What an approval is tied to: this very control, in this window of this program, and exactly this act. If any part differs when we get there, the step is refused.
fn print(act: &str, i: Option<&Item>, h: isize, w: &win::Info, extra: &str) -> Value {
    let (path, pkg) = win::behind(w, i.map(|i| i.pid).unwrap_or(0));
    // The ribbon of the older Paint gives every button a new number at each look. There the same name in the same place of the same window counts.
    let old = pkg.is_empty() && path.to_lowercase().ends_with("\\windows\\system32\\mspaint.exe");
    let cid = i.map(|i| if old { json!([i.rect.left, i.rect.top, i.rect.right, i.rect.bottom]) } else { json!(i.id) });
    json!({"act":act,"name":i.map(|i| i.name.as_str()).unwrap_or(""),"role":i.map(|i| i.role).unwrap_or(""),"cid":cid,"app":w.app,"path":path,"pkg":pkg,"win":w.title.trim_start_matches(['*',' ']),"hwnd":h,"pid":w.pid,"what":extra})
}
fn harmless_key(k: &str) -> bool { matches!(k.to_lowercase().replace(' ', "").as_str(), "tab" | "shift+tab" | "up" | "down" | "left" | "right" | "home" | "end" | "pageup" | "pagedown" | "ctrl+home" | "ctrl+end" | "ctrl+c" | "ctrl+a" | "ctrl+f" | "ctrl+shift+home" | "ctrl+shift+end" | "shift+home" | "shift+end" | "shift+left" | "shift+right" | "shift+up" | "shift+down") }
fn typeable(i: &Item, app: &str) -> bool { !i.password && i.pats & P_READONLY == 0 && matches!(i.role, "edit" | "combo" | "document" | "spinner") && (i.role != "document" || i.pats & P_VALUE != 0 || matches!(app, "notepad.exe" | "winword.exe")) } // a page that does not say it is editable may treat letters as shortcuts
/// The floor: what runs without a ticket. It never decides that a button is safe from its words, and it believes "tab" or "text field" only of Windows' own controls: a web page can call its Pay button either.
fn harmless(act: &str, i: Option<&Item>, text: &str, app: &str) -> bool {
    if act == "key" && harmless_key(text) { return true }
    let Some(i) = i else { return false }; if !i.native { return false }
    match act {
        "click" => text.starts_with("left") && (matches!(i.role, "edit" | "tab" | "combo") && !i.password || (i.role == "menuitem" && i.pats & P_EXPAND != 0)),
        "press" => matches!(i.role, "tab") || (i.pats & P_EXPAND != 0 && i.pats & (P_INVOKE | P_TOGGLE) == 0 && matches!(i.role, "combo" | "treeitem" | "menuitem")),
        "type" | "set" => typeable(i, app) && !text.contains(['\n', '\r']),
        _ => false,
    }
}
/// Needs a yes from the owner whatever the server's rules say.
fn must(u: &Uia, act: &str, i: Option<&Item>, text: &str, h: isize) -> Option<&'static str> {
    if i.is_some_and(|i| i.password) && matches!(act, "type" | "set" | "key") { return Some("types into a password field") }
    let k = text.to_lowercase().replace(' ', ""); let has = |x: &str| k.split('+').any(|p| p == x);
    match act { "key" if has("win") || has("meta") || (has("alt") && (has("f4") || has("ctrl"))) || (has("shift") && (has("delete") || has("del"))) => Some("is a shortcut for Windows itself"), "key" if !matches!(k.as_str(), "enter" | "return" | "space") => None,
        "drag" if ["recycle bin", "papierkorb", "रीसायकल बिन"].iter().any(|x| k.contains(&x.replace(' ', ""))) => Some("deletes something"), "click" if !text.starts_with("left") => None, "press" | "click" => i.and_then(|i| tickets::grave(i, &eyes::address(u, h, center(i)))), "key" => i.and_then(|i| tickets::grave(i, "")), _ => None }
}
fn hash(t: &str) -> String { format!("text #{:016x}", t.bytes().fold(0xcbf29ce484222325u64, |a, b| (a ^ b as u64).wrapping_mul(0x100000001b3))) }
/// The act in words for the approval. Text to type is told only as a number, so that a password is never echoed; the ticket itself keeps all of it.
fn what(act: &str, text: &str) -> String { if act == "type" || act == "set" { hash(text) } else { text.to_lowercase().replace(' ', "") } }
fn click_what(s: &Value, x: i32, y: i32) -> String {
    let b = match s["button"].as_str() { Some(b @ ("right" | "middle")) => b, _ => "left" }; let n = s["count"].as_u64().unwrap_or(1).clamp(1, 3);
    if s["x"].is_i64() { format!("{b} {n} at {x},{y}") } else { format!("{b} {n}") }
}
/// Waits a moment until the field shows what was typed. A field that cannot be read, or that writes something else, gets a short fixed pause instead.
fn heard<'a>(u: &'a Uia, i: Option<&'a Item>) -> impl FnMut(&str) + 'a {
    let mut lost = if i.is_none_or(|i| i.password || !matches!(i.role, "edit" | "document" | "combo")) { 2 } else { 0 };
    move |tail| { if tail.trim().is_empty() { return } if lost > 1 { nap(20); return } let t = Instant::now(); let i = i.unwrap();
        while !eyes::text(u, i, 100_000).contains(tail) { if t.elapsed().as_millis() > 1500 { lost += 1; return } if !nap(4) { return } } }
}
/// Text into the field with the cursor. Store programs lose letters, so there every piece is checked. Others keep the fast way.
fn put(u: &Uia, i: Option<&Item>, text: &str, front: isize, at: At) -> R<usize> {
    if let Some(i) = i.filter(|i| !i.password && matches!(i.role, "edit" | "document" | "combo") && !win::info(front).pkg.is_empty()) { if let Some(r) = crate::sure::type_sure(u, i, text, front, at) { return r.map_err(|x| json!({"err":x.1,"typed":x.0})) } }
    input::type_text(text, front, &mut heard(u, i)).map_err(|x| json!({"err":x.1,"typed":x.0}))
}
fn drag_what(u: &Uia, s: &Value, a: (i32, i32), b: (i32, i32)) -> String { format!("{},{} to {},{} onto \"{}\"", a.0, a.1, b.0, b.1, under(u, s, b.0, b.1).map(|j| j.name).unwrap_or_default()) }
/// Lets a step through, or says what it needs. Returns how long reading the form took, in ms (0 = not read).
fn gate(u: &Uia, s: &Value, dry: bool, act: &str, i: Option<&Item>, h: isize, text: &str) -> R<f64> {
    let w = win::info(h); if win::off_limits(&w) { return Err(e("off_limits")) }
    if harmless(act, i, text, &w.app) { return Ok(0.0) }
    let ms = need(s, dry, &print(act, i, h, &w, &if act == "click" || act == "drag" { text.to_string() } else { what(act, text) }), text, must(u, act, i, text, h), Some(&|| eyes::form(u, h, i.map(center))))?;
    // Reading the form took a moment. The control must still be what it was.
    if ms > 0.0 { if let Some(i) = i { if !eyes::refetch(u, i).is_some_and(|f| f.name == i.name && f.role == i.role && f.enabled) { return Err(e("changed")) } if act == "click" && win::at(center(i).0, center(i).1) != h && !s["x"].is_i64() { return Err(e("covered")) } } }
    Ok(ms)
}
/// Redeems the step's ticket. Without one (or when only asking) it makes one that covers everything, for the question to the owner.
pub fn need(s: &Value, dry: bool, show: &Value, secret: &str, must: Option<&str>, form: Option<&dyn Fn() -> eyes::Form>) -> R<f64> {
    if let (Some(id), false) = (s["ticket"].as_str(), dry) { return tickets::redeem(id, show, secret, must, &|| form.map(|f| f()).unwrap_or_default()) }
    let f = form.map(|f| f()); let mut v = json!({"err":"needs_approval","target":show,"form":f.as_ref().map(|f| f.shown()),"page":f.as_ref().and_then(|f| f.page.clone()),"blind":f.as_ref().is_some_and(|f| f.blind),"form_ms":f.as_ref().map(|f| f.ms)});
    if let Some(m) = must { v["mustAsk"] = json!(m) } v["ticket"] = json!(tickets::issue(show, secret, f, true)); Err(v)
}
fn target(u: &Uia, s: &Value, wait: bool) -> R<Item> {
    let q = if s["q"].is_object() { &s["q"] } else { s };
    let end = Instant::now() + Duration::from_millis(s["ms"].as_u64().unwrap_or(3000)); let mut seq = 0;
    loop {
        if halted() { return Err(e(halt_reason())) }
        if let Some((i, twin)) = eyes::find(q) {
            if twin { return Err(json!({"err":"ambiguous","line":line(&i)})) }
            // The list may be a few ms old: ask the control itself before trusting it.
            if let Some(f) = eyes::refetch(u, &i) {
                // Found by AutomationId: the visible name may have changed with language. The id and the role must still be the same.
                let same = if q["aid"].as_str().is_some_and(|a| !a.is_empty()) { !f.aid.is_empty() && f.aid == i.aid && f.role == i.role } else { f.name == i.name && f.role == i.role };
                if same { if !f.enabled { return Err(json!({"err":"disabled","line":line(&f)})) } return Ok(f) }
            }
            eyes::dirty(0);
        } else if (q["id"].is_u64() || q["aid"].as_str().is_some_and(|a| !a.is_empty())) && q["name"].is_null() { return Err(e("gone")) }
        if !wait || Instant::now() >= end { return Err(e("not_found")) }
        seq = eyes::wait_change(seq, 40); // wakes the moment the list changes; 40 ms only so a pause is noticed
    }
}
fn center(i: &Item) -> (i32, i32) { ((i.rect.left + i.rect.right) / 2, (i.rect.top + i.rect.bottom) / 2) }
fn root_of(i: &Item) -> isize { let (x, y) = center(i); let h = win::at(x, y); if h != 0 { h } else { eyes::current().0 } }
/// Finding the control took a moment. The last look before something without a mouse or key happens.
fn seen() -> R<()> { if halted() { return Err(e(halt_reason())) } if watched() { Ok(()) } else { Err(json!({"err":"no_watcher","clean":true})) } }
fn can_act(h: isize) -> R<()> {
    if !win::normal_desktop() { return Err(e("locked_or_admin_prompt")) }
    if h != 0 && win::glass(h) { return Err(e("covered")) }
    if h != 0 && win::above_us(h) { return Err(e("admin_window")) } Ok(())
}
thread_local! { /// The sheet of a painting program that the last step of this same list lay on, its window, and when it was read.
    static SHEET: std::cell::RefCell<Option<(Instant, isize, Item)>> = const { std::cell::RefCell::new(None) };
    /// The one spot beside the sheet that finishes a form, pressed again and again in the same list.
    static BESIDE: std::cell::RefCell<Option<(Instant, isize, (i32, i32), Item)>> = const { std::cell::RefCell::new(None) }; }
fn new_list() { SHEET.with(|m| *m.borrow_mut() = None); BESIDE.with(|m| *m.borrow_mut() = None) }
/// What lies under a point. Corners of one form lie on one sheet, and asking Paint for it took 30 ms for each corner, twice. So within one list of the painter's steps (`calm`) the sheet is asked for once:
/// a point well inside it counts as on it, as long as the same window is under the point. The owner's hand stops the list, so nothing else can open over it meanwhile. Everything else is asked for each time.
fn under(u: &Uia, s: &Value, x: i32, y: i32) -> Option<Item> {
    if s["calm"] != true { return eyes::at(u, x, y) } let root = win::at(x, y);
    let known = SHEET.with(|m| m.borrow().as_ref().filter(|(t, h, i)| t.elapsed().as_millis() < 1500 && *h == root && root != 0 && x > i.rect.left && x < i.rect.right && y > i.rect.top && y < i.rect.bottom).map(|(_, _, i)| i.clone())); if known.is_some() { return known }
    let spot = BESIDE.with(|m| m.borrow().as_ref().filter(|(t, h, p, _)| t.elapsed().as_millis() < 1500 && *h == root && root != 0 && *p == (x, y)).map(|(_, _, _, i)| i.clone())); if spot.is_some() { return spot }
    let i = eyes::at(u, x, y); match i.as_ref() { Some(k) if k.role == "group" && k.name.to_lowercase().ends_with(" tool on canvas") => SHEET.with(|m| *m.borrow_mut() = Some((Instant::now(), root, k.clone()))), Some(k) => BESIDE.with(|m| *m.borrow_mut() = Some((Instant::now(), root, (x, y), k.clone()))), None => {} } i
}
fn point(u: &Uia, s: &Value) -> R<(i32, i32, Option<Item>)> { // returns what is truly under the point
    let (x, y, want) = if s["x"].is_i64() && s["y"].is_i64() { (s["x"].as_i64().unwrap() as i32, s["y"].as_i64().unwrap() as i32, None) } else { let i = target(u, s, true)?; let c = center(&i); (c.0, c.1, Some(i)) };
    can_act(win::at(x, y))?;
    let got = under(u, s, x, y);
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
            let l = el.GetCurrentPatternAs::<IUIAutomationLegacyIAccessiblePattern>(UIA_LegacyIAccessiblePatternId)?; if l.CurrentDefaultAction()?.is_empty() { return Err(Error::empty()) } l.DoDefaultAction()?; Ok("default")
        })(); let _ = tx.send(r.map_err(|e| e.to_string()));
    } });
    match rx.recv_timeout(Duration::from_millis(400)) { Ok(Ok(s)) => Ok(s), Ok(Err(m)) => Err(json!({"err":"no_pattern","msg":m})), Err(_) => Ok("sent") }
}
fn step(u: &Uia, s: &Value, dry: bool) -> R<Value> {
    let act = s["do"].as_str().unwrap_or(""); let text = s["text"].as_str().unwrap_or("");
    let win_front = || win::work();
    match act {
        "click" => { let (x, y, i) = point(u, s)?; let ms = gate(u, s, dry, "click", i.as_ref(), win::at(x, y), &click_what(s, x, y))?; if dry { return Ok(json!({})) }
            crate::overlay::pointer(x, y); input::click(x, y, s["button"].as_str().unwrap_or("left"), s["count"].as_u64().unwrap_or(1) as u32).map_err(e)?; Ok(json!({"on":i.as_ref().map(line),"form_ms":ms})) }
        "press" => { let i = target(u, s, !dry)?; let h = root_of(&i); can_act(h)?; let ms = gate(u, s, dry, "press", Some(&i), h, "")?; if dry { return Ok(json!({})) }
            let c = center(&i); crate::overlay::pointer(c.0, c.1);
            // Without a real press command, "default action" may answer "done" and do nothing. A click on this very control is sure.
            // A line or tile in a list is clicked, as a person does it: "select" only marks it. "Blank workbook" on the first page of Excel was marked already, so nothing ever opened (laptop, 28 Dec 2026).
            let tile = i.role == "item" && i.pats & P_SELECT != 0 && i.pats & P_TOGGLE == 0;
            if tile || i.pats & (P_TOGGLE | P_INVOKE | P_EXPAND) == 0 && !(i.pats & P_SELECT != 0 && matches!(i.role, "tab" | "radio" | "item")) {
                if let Ok((x, y, g)) = point(u, s) { if win::at(x, y) == h && g.as_ref().is_some_and(|g| g.name == i.name && g.role == i.role && (g.id == i.id || i.native)) { input::click(x, y, "left", 1).map_err(e)?; return Ok(json!({"how":"mouse","form_ms":ms})) } } }
            seen()?; match invoke(&i) { Ok(how) => Ok(json!({"how":how,"form_ms":ms})),
                // The ticket is used up, so this must be the very same control.
                Err(_) => { let (x, y, g) = point(u, s)?; if win::at(x, y) != h || !g.as_ref().is_some_and(|g| g.name == i.name && g.role == i.role && (g.id == i.id || i.native)) { return Err(json!({"err":"covered","found":g.as_ref().map(line)})) } input::click(x, y, "left", 1).map_err(e)?; Ok(json!({"how":"mouse","form_ms":ms})) } } }
        "set" => { let i = target(u, s, !dry)?; let h = root_of(&i); can_act(h)?; let add = s["add"] == true; gate(u, s, dry, "set", Some(&i), h, text)?; if dry { return Ok(json!({})) } seen()?;
            let r = if add { Err(Error::empty()) } else { unsafe { i.el.0.GetCurrentPatternAs::<IUIAutomationValuePattern>(UIA_ValuePatternId).and_then(|p| p.SetValue(&BSTR::from(text)).and_then(|_| p.CurrentValue())) } };
            if r.is_ok_and(|v| v == text) { return Ok(json!({"how":"value"})) }
            let (x, y, _) = point(u, s)?; input::click(x, y, "left", 1).map_err(e)?; wait_focus(u, &i)?; if add { // to the end of what is there
                input::chord("ctrl+end").map_err(e)?; let n = put(u, Some(&i), text, win_front(), At::End)?;
                // Typed letters arrive a moment later. A press right after this must find them there.
                let sees = i.pats & P_VALUE != 0 && !i.password; if sees { let (t, want) = (Instant::now(), even(text)); while !even(&eyes::text(u, &i, 200_000)).trim_end_matches('\n').ends_with(want.trim_end_matches('\n')) { if t.elapsed().as_millis() > 600 { return Err(e("value_differs")) } if !nap(5) { return Err(e(halt_reason())) } } }
                return Ok(json!({"how":"added","typed":n,"checked":sees})) }
            // Not ctrl+a: older edit boxes ignore it, and the new text would land inside the old.
            input::chord("ctrl+home").and_then(|_| input::chord("ctrl+shift+end")).and_then(|_| if text.is_empty() { input::chord("delete") } else { Ok(()) }).map_err(e)?; put(u, Some(&i), text, win_front(), At::Fresh)?;
            // Read it back where the app lets us.
            if i.pats & P_VALUE != 0 && !i.password { let t = Instant::now(); let want = even(text); while even(&eyes::text(u, &i, 200_000)).trim_end_matches('\n') != want.trim_end_matches('\n') { if t.elapsed().as_millis() > 300 { return Err(e("value_differs")) } if !nap(5) { return Err(e(halt_reason())) } } }
            Ok(json!({"how":"typed","checked":i.pats & P_VALUE != 0})) }
        "focus" => { let i = target(u, s, !dry)?; if dry { return Ok(json!({})) } can_act(root_of(&i))?; unsafe { i.el.0.SetFocus() }.map_err(|x| e(x.message()))?; Ok(json!({})) }
        "reveal" => { let i = target(u, s, !dry)?; if dry { return Ok(json!({})) } unsafe { i.el.0.GetCurrentPatternAs::<IUIAutomationScrollItemPattern>(UIA_ScrollItemPatternId).and_then(|p| p.ScrollIntoView()) }.map_err(|x| e(x.message()))?; Ok(json!({})) }
        "type" | "key" => { let h = win_front(); can_act(h)?; let k = s["keys"].as_str().unwrap_or(""); let t = if act == "key" { k } else { text };
            let f = if act == "key" && harmless_key(k) { None } else { eyes::focused(u) }; gate(u, s, dry, act, f.as_ref(), h, t)?; if dry { return Ok(json!({})) }
            if act == "key" { input::chord(k).map_err(e)?; Ok(json!({})) } else { let n = put(u, f.as_ref(), text, h, At::Here)?;
                // Store programs can lose letters. Never say "typed" when the field shows something else.
                if let Some(i) = f.as_ref().filter(|i| !i.password && matches!(i.role, "edit" | "document") && !win::info(h).pkg.is_empty()) { let same = |s: &str| even(s).to_lowercase(); let (t, want) = (Instant::now(), same(text)); loop { let now = eyes::text(u, i, 200_000); if now.is_empty() || now.chars().count() > 190_000 || same(&now).contains(&want) { break } if t.elapsed().as_millis() > 1500 { return Err(json!({"err":"value_differs","typed":n})) } if !nap(20) { return Err(e(halt_reason())) } } }
                Ok(json!({"typed":n})) } }
        "move" | "wheel" => { if dry { return Ok(json!({})) } let (x, y) = if s["x"].is_i64() { (s["x"].as_i64().unwrap_or(0) as i32, s["y"].as_i64().unwrap_or(0) as i32) } else if act == "wheel" && s["id"].is_null() && s["q"].is_null() { input::cursor() } else { center(&target(u, s, true)?) }; can_act(win::at(x, y))?;
            if act == "move" { input::move_to(x, y).map_err(e)? } else { input::wheel(x, y, s["dx"].as_i64().unwrap_or(0) as i32, s["dy"].as_i64().unwrap_or(0) as i32).map_err(e)? } Ok(json!({})) }
        "drag" => { let n = |k: &str, j: usize| s[k][j].as_i64().unwrap_or(0) as i32; let (a, b) = ((n("from", 0), n("from", 1)), (n("to", 0), n("to", 1))); let h = win::at(a.0, a.1); can_act(h)?; can_act(win::at(b.0, b.1))?;
            let i = under(u, s, a.0, a.1); gate(u, s, dry, "drag", i.as_ref(), h, &drag_what(u, s, a, b))?; if dry { return Ok(json!({})) } input::drag(a, b, s["ms"].as_u64().unwrap_or(120)).map_err(e)?; Ok(json!({})) }
        "front" => { if dry { return Ok(json!({})) } seen()?; win::front(s["hwnd"].as_i64().unwrap_or(0) as isize).map_err(e)?; Ok(json!({})) }
        "win" => { let h = match s["hwnd"].as_i64() { Some(h) if h != 0 => h as isize, _ => win_front() }; let what = s["what"].as_str().unwrap_or(""); can_act(h)?;
            if what == "close" { need(s, dry, &print("close", None, h, &win::info(h), ""), "", None, None)?; }
            if dry { return Ok(json!({})) } seen()?; win::arrange(h, what).map_err(e)?; Ok(json!({})) }
        "wait" => { if dry { return Ok(json!({})) } wait_for(s) }
        "open" => { let t = s["target"].as_str().unwrap_or(""); if let Some(m) = crate::routes::judge(t, s["from"].as_str()).map_err(e)? { need(s, dry, &open_print(t), "", m, None)?; }
            if dry { return Ok(json!({})) } seen()?; crate::routes::open(t).map_err(e)?; Ok(json!({})) }
        "nap" => { if !dry && !nap(s["ms"].as_u64().unwrap_or(0).min(5000)) { return Err(e(halt_reason())) } Ok(json!({})) }
        o => Err(e(format!("unknown_step {o}"))),
    }
}
fn open_print(t: &str) -> Value { json!({"act":"open","what":t}) }
/// A ticket for something that is not on the screen yet: opening a page, a program or a file. `asked`: a question to the owner is being prepared.
pub fn ticket(m: &Value) -> Value {
    let s = &m["step"]; let t = s["target"].as_str().unwrap_or(""); if s["do"] != "open" { return e("unknown_step") }
    match crate::routes::judge(t, s["from"].as_str()) { Err(x) => e(x), Ok(None) => json!({"free":true}), Ok(Some(must)) => pass(&open_print(t), "", must, m["asked"] == true, None) }
}
fn pass(show: &Value, secret: &str, must: Option<&str>, asked: bool, form: Option<eyes::Form>) -> Value {
    let mut v = json!({"free":false}); if let Some(m) = must { v["mustAsk"] = json!(m) } if asked || must.is_none() { v["ticket"] = json!(tickets::issue(show, secret, form, asked)); v["asked"] = json!(asked) } v
}
fn wait_focus(u: &Uia, i: &Item) -> R<()> { let t = Instant::now(); while t.elapsed().as_millis() < 300 { if eyes::focused(u).is_some_and(|f| f.id == i.id || (f.role == i.role && f.name == i.name) || eyes::page_of(u, i, &f)) { return Ok(()) } if !nap(3) { return Err(e(halt_reason())) } } Err(e("focus_failed")) }
/// Where the front window stands, to see after a press whether anything happened.
fn snap() -> (u64, isize, String) { let l = eyes::list(0, 0); (l["gen"].as_u64().unwrap_or(0), eyes::current().0, eyes::current().2) }
/// A press or click that left the tree, the title and the window as they were did nothing, even if Invoke returned.
/// A page draws what a press opened when its script is ready: Canva needed more than 80 ms for "Add a text box", and Jarvis took it for a press that did nothing (laptop, 30 Dec 2026). So a browser gets longer; it ends with the first change.
fn landed(u: &Uia, s: &Value, was: (u64, isize, String)) -> R<()> {
    if !matches!(s["do"].as_str(), Some("press" | "click")) { return Ok(()) }
    let (t, ms) = (Instant::now(), if browser(&eyes::current().1) { 900 } else { 80 });
    loop {
        let left = ms - (t.elapsed().as_millis() as u64).min(ms); let q = eyes::change_seq(); eyes::wait_change(q, left.min(80));
        let now = snap(); if now != was { return Ok(()) }
        let d = eyes::list(was.0, 1);
        if d["stale"] == true { return Ok(()) }
        if d["lines"].as_array().is_some_and(|a| !a.is_empty()) || d["gone"].as_array().is_some_and(|a| !a.is_empty()) { return Ok(()) }
        // A text field that has the cursor already shows nothing new, and is exactly what was wanted.
        if let Some((i, _)) = eyes::find(if s["q"].is_object() { &s["q"] } else { s }) { if matches!(i.role, "edit" | "document" | "combo") && eyes::focused(u).is_some_and(|f| f.id == i.id) { return Ok(()) } }
        if halted() { return Err(e(halt_reason())) }
        if t.elapsed().as_millis() as u64 >= ms { return Err(e("unchanged")) }
    }
}
fn browser(app: &str) -> bool { let a = app.to_lowercase(); matches!(a.trim_end_matches(".exe"), "chrome" | "msedge" | "firefox" | "brave" | "opera" | "vivaldi" | "chromium" | "arc" | "comet") }
/// {"gone":true} waits for it to disappear; "title" waits for a front window whose title contains the text.
fn wait_for(s: &Value) -> R<Value> {
    let t = Instant::now(); let ms = s["ms"].as_u64().unwrap_or(5000); let gone = s["gone"] == true; let mut seq = 0;
    loop {
        if halted() { return Err(e(halt_reason())) }
        let ok = if let Some(w) = s["title"].as_str() { win::info(win::work()).title.to_lowercase().contains(&w.to_lowercase()) } else { eyes::find(if s["q"].is_object() { &s["q"] } else { s }).is_some() != gone };
        if ok { return Ok(json!({"after_ms":t.elapsed().as_millis() as u64})) }
        if t.elapsed().as_millis() as u64 > ms { return Err(e("timeout")) }
        seq = eyes::wait_change(seq, if s["title"].is_string() { 5 } else { 40 }); let _ = HWND::default();
    }
}
// Windows wakes a sleeping program only every 15.6 ms, so a pause of 12 ms took 31 to 50: three quarters of the time of a painting (laptop, 30 Dec 2026). While the hands work, and only then, we ask for the fine clock.
#[link(name = "winmm")] unsafe extern "system" { fn timeBeginPeriod(ms: u32) -> u32; fn timeEndPeriod(ms: u32) -> u32; }
struct Fine; impl Fine { fn on() -> Fine { unsafe { timeBeginPeriod(1); } Fine } } impl Drop for Fine { fn drop(&mut self) { unsafe { timeEndPeriod(1); } } }
pub fn run(u: &Uia, m: &Value) -> Value {
    let empty = vec![]; let steps = m["steps"].as_array().unwrap_or(&empty); let dry = m["dry"] == true;
    if dry { // "what will you have to ask me?", answered before anything is touched, so approvals can be grouped and asked early
        let r: Vec<Value> = steps.iter().map(|s| match step(u, s, true) { Ok(_) => json!({"ok":true}), Err(e) => e }).collect(); return json!({"dry":r});
    }
    let no = m["task"].as_u64().unwrap_or(0); if !TASK.load(SeqCst) || no != TASK_NO.load(SeqCst) { return json!({"ok":false,"done":0,"err":"old_task"}) } // only the newest task may use the hands
    if halted() { return json!({"ok":false,"done":0,"err":halt_reason(),"why":if PAUSE_ASKED.load(SeqCst) { "asked" } else { "owner" }}) }
    if !watched() { return json!({"ok":false,"done":0,"err":"no_watcher"}) } // nobody is watching the owner's mouse and keyboard, so we do not touch anything
    // The owner's hand is on the mouse right now: wait until it rests instead of fighting it.
    let quiet = m["quiet"].as_u64().unwrap_or(150); let t = Instant::now();
    while OWNER_LAST.load(Relaxed) != 0 && now_ms().saturating_sub(OWNER_LAST.load(Relaxed)) < quiet { if t.elapsed().as_millis() > 3000 { return json!({"ok":false,"done":0,"err":"owner_busy"}) } std::thread::sleep(Duration::from_millis(5)) }
    let _fine = Fine::on(); RUNNING.store(no, SeqCst); crate::guard::acting(true); tickets::BATCH.store(tickets::ACTS.load(SeqCst), SeqCst); new_list();
    let mut out = vec![]; let mut fail = Value::Null;
    for (k, s) in steps.iter().enumerate() {
        if halted() { fail = json!({"err":halt_reason(),"at":k}); break } if !watched() { fail = json!({"err":"no_watcher","at":k,"clean":true}); break }
        let calm = s["calm"] == true; let was = if calm { (0, 0, String::new()) } else { snap() }; let t = now_us(); let r = step(u, s, false).and_then(|v| if calm { // a corner of a form that is not closed yet: there is nothing to see before the last one, so only Paint gets the time to take it
            if nap(s["rest"].as_u64().unwrap_or(12).min(50)) { Ok(v) } else { Err(e(halt_reason())) } } else { landed(u, s, was).map(|_| v) }); let ms = (now_us() - t) as f64 / 1000.0; eyes::acted(); if !matches!(s["do"].as_str(), Some("wait" | "nap" | "move" | "front")) { tickets::ACTS.fetch_add(1, SeqCst); }
        match r { Ok(mut v) => { v["ms"] = json!(ms); out.push(v) } Err(mut v) => { v["at"] = json!(k); v["ms"] = json!(ms); fail = v; break } }
    }
    tickets::BATCH.store(u64::MAX, SeqCst); crate::guard::acting(false); if halted() { input::release_all() } RUNNING.store(0, SeqCst);
    let mut r = json!({"ok":fail.is_null(),"done":out.len(),"steps":out});
    if !fail.is_null() { r["fail"] = fail }
    if let Some(since) = m["observe"].as_u64() { // act and look in one round trip
        let q = eyes::change_seq(); eyes::wait_change(q, m["settle"].as_u64().unwrap_or(120)); r["see"] = eyes::list(since, 400) }
    r
}

/// The same for a list of the painter's steps, in one question. Each gets a ticket of its own.
pub fn facts(u: &Uia, m: &Value) -> Value {
    new_list(); let l: Vec<Value> = m["steps"].as_array().map(|a| a.iter().take(150).map(|s| { let mut s = s.clone(); s["calm"] = json!(true); fact(u, &json!({"step":s})) }).collect()).unwrap_or_default(); new_list(); json!({"facts":l})
}
/// Everything code needs to judge a step, read from Windows now, plus the ticket to do exactly that. Touches nothing.
/// `fresh`: a question to the owner is being prepared. Then every field is read from the window itself, and the ticket covers all of them.
pub fn fact(u: &Uia, m: &Value) -> Value {
    let s = &m["step"]; let act = s["do"].as_str().unwrap_or(""); let mut text = s["text"].as_str().unwrap_or(s["keys"].as_str().unwrap_or("")).to_string(); let mut one = false; // both ends of a drag in the same window
    let r = (|| -> R<(Option<Item>, isize)> { match act {
        "click" => { let (x, y, i) = point(u, s)?; text = click_what(s, x, y); Ok((i, win::at(x, y))) }
        "press" | "set" => { let i = target(u, s, s["ms"].is_u64())?; let h = root_of(&i); can_act(h)?; Ok((Some(i), h)) }
        "type" | "key" => { let h = win::work(); can_act(h)?; Ok((eyes::focused(u), h)) }
        "drag" => { let n = |k: &str, j: usize| s[k][j].as_i64().unwrap_or(0) as i32; let (a, b) = ((n("from", 0), n("from", 1)), (n("to", 0), n("to", 1))); let h = win::at(a.0, a.1); can_act(h)?; can_act(win::at(b.0, b.1))?; one = win::at(b.0, b.1) == h; text = drag_what(u, s, a, b); Ok((under(u, s, a.0, a.1), h)) }
        "win" => Ok((None, match s["hwnd"].as_i64() { Some(h) if h != 0 => h as isize, _ => win::work() })),
        o => Err(e(format!("unknown_step {o}"))) } })();
    let (i, h) = match r { Ok(x) => x, Err(v) => return v }; let text = text.as_str();
    let w = win::info(h); let i2 = if act == "key" && harmless_key(text) { None } else { i.as_ref() }; let at = i.as_ref().map(center); let fresh = m["fresh"] == true;
    let show = if act == "win" { print("close", None, h, &w, "") } else { print(act, i2, h, &w, &if act == "click" || act == "drag" { text.to_string() } else { what(act, text) }) };
    let form = fresh.then(|| eyes::form(u, h, at)); let blind = form.as_ref().is_some_and(|f| f.blind); let ms = form.as_ref().map(|f| f.ms);
    let (doc, fields) = match &form { Some(f) => (json!(f.page), f.shown()), None => eyes::around(h, at, i.as_ref().map(|i| i.id)) };
    let (path, pkg) = if i2.is_some() { (show["path"].clone(), show["pkg"].clone()) } else { let p = win::behind(&w, i.as_ref().map(|i| i.pid).unwrap_or(0)); (json!(p.0), json!(p.1)) };
    let free = if act == "win" { s["what"] != "close" } else { harmless(act, i2, text, &w.app) };
    let mut v = json!({"app":w.app,"path":path,"pkg":pkg,"title":w.title,"class":w.class,"hwnd":h,"item":i.as_ref().map(eyes::rec),"doc":doc,"fields":fields,"blind":blind,"form_ms":ms,"fp":show,"free":free,"same":one});
    if win::off_limits(&w) && act != "win" { v["off_limits"] = json!(true) } else if !free { let p = pass(&show, if act == "win" { "" } else { text }, if act == "win" { None } else { must(u, act, i2, text, h) }, fresh, if act == "win" { None } else { form }); for (k, x) in p.as_object().unwrap() { v[k] = x.clone() } }
    v
}
