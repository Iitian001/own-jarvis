import re
p='helper/src/'
def sub(f,a,b,n=1):
    s=open(p+f).read(); assert s.count(a)>=1,(f,a[:60]); open(p+f,'w').write(s.replace(a,b) if n==0 else s.replace(a,b,n))
# 1 owner input pauses during the whole task, not only inside a step list
sub('hooks.rs','if ACTING.load(SeqCst) { pause(why); }','if ACTING.load(SeqCst) || TASK.load(SeqCst) { pause(why); }')
# 2 small moves add up: distance from where the owner's movement began
sub('hooks.rs','static LY: AtomicI32 = AtomicI32::new(0);','static LY: AtomicI32 = AtomicI32::new(0);\nstatic AX: AtomicI32 = AtomicI32::new(0); static AY: AtomicI32 = AtomicI32::new(0); static AT: AtomicU64 = AtomicU64::new(0);')
sub('hooks.rs','''let far = x == i32::MIN || (m.pt.x - x).abs().max((m.pt.y - y).abs()) > SLOP.load(Relaxed);
                if far''','''let t = now_ms() + 1; if t.saturating_sub(AT.swap(t, Relaxed)) > 1000 { AX.store(x, Relaxed); AY.store(y, Relaxed); }
                let far = x == i32::MIN || (m.pt.x - AX.load(Relaxed)).abs().max((m.pt.y - AY.load(Relaxed)).abs()) > SLOP.load(Relaxed);
                if far''')
# 3 task numbers: a stopped or replaced task can never act again
sub('state.rs','pub static HOOK_OK','pub static TASK_NO: AtomicU64 = AtomicU64::new(0);\npub static HOOK_OK')
sub('main.rs','"task" => { let on = m["on"] == true; if on {','"task" => { let on = m["on"] == true; let no = m["task"].as_u64().unwrap_or(0); if on && no <= TASK_NO.load(SeqCst) { answer(&m, t, json!({"err":"old_task"})); continue } if on { TASK_NO.store(no, SeqCst); hands::forget();')
sub('hands.rs','    if STOPPED.load(SeqCst) || PAUSED.load(SeqCst) { return json!({"ok":false,"done":0,"err":halt_reason()}) }','    let no = m["task"].as_u64().unwrap_or(0); let old = || no != TASK_NO.load(SeqCst); if old() { return json!({"ok":false,"done":0,"err":"old_task"}) }\n    if halted() { return json!({"ok":false,"done":0,"err":halt_reason()}) }')
sub('hands.rs','        if halted() { fail = json!({"err":halt_reason(),"at":k}); break }\n        let t','        if halted() || old() { fail = json!({"err":if halted() { halt_reason() } else { "old_task" },"at":k}); break }\n        let t')
# 4 one-use tickets bound to control, window AND the filled-in form
s=open(p+'hands.rs').read()
a=s.index('fn gate('); b=s.index('fn target(')
s=s[:a]+'''struct Ticket { fp: Value, form: Value, early: bool, until: u64 }
static TICKETS: std::sync::Mutex<Vec<(String, Ticket)>> = std::sync::Mutex::new(Vec::new());
/// A stop or a new task kills every approval that was not used yet.
pub fn forget() { TICKETS.lock().unwrap().clear() }
fn issue(fp: Value, form: Value, early: bool) -> Value {
    use std::hash::{BuildHasher, Hasher}; let r = || std::collections::hash_map::RandomState::new().build_hasher().finish(); let id = format!("{:016x}{:016x}", r(), r());
    let mut g = TICKETS.lock().unwrap(); g.retain(|x| x.1.until > now_ms()); if g.len() > 200 { g.remove(0); }
    let v = json!({"err":"needs_approval","ticket":id,"target":fp,"form":form,"early":early}); g.push((id, Ticket { fp, form, early, until: now_ms() + 120_000 })); v
}
/// Consumes a ticket. Returns true when the step may run, and Err with what differs otherwise.
fn gate(u: &Uia, s: &Value, act: &str, i: Option<&Item>, h: isize, text: &str) -> R<()> {
    if harmless(act, i, text, &win::info(h).app) { return Ok(()) }
    let sum = |t: &str| format!("text #{:016x}", t.bytes().fold(0xcbf29ce484222325u64, |a, b| (a ^ b as u64).wrapping_mul(0x100000001b3)));
    let what = &if act == "type" || act == "set" { sum(text) } else { text.to_string() };
    let mut fp = print(act, i, h, what); fp["cid"] = json!(i.map(|i| i.id));
    let Some(id) = s["ticket"].as_str() else { let f = if s["expect"].is_object() { s["expect"].clone() } else { eyes::form(u, h) }; return Err(issue(fp, f, false)) };
    let t = { let mut g = TICKETS.lock().unwrap(); g.iter().position(|x| x.0 == id).map(|k| g.remove(k).1) }.ok_or_else(|| e("ticket_unknown_or_spent"))?;
    if t.until <= now_ms() { return Err(e("ticket_expired")) }
    let same = if t.early { ["act", "name", "role", "app"].iter().all(|k| t.fp[*k] == fp[*k]) && fp["win"].as_str().unwrap_or("").contains(t.fp["win"].as_str().unwrap_or("\\u{0}")) } else { t.fp == fp };
    if !same { return Err(json!({"err":"changed","target":fp,"approved":t.fp})) }
    let now = eyes::form(u, h); if now != t.form { return Err(json!({"err":"form_changed","approved":t.form,"now":now})) }
    Ok(())
}
'''+s[b:]
s=s.replace('gate(s, ','gate(u, s, ')
# mouse fallback after a press: same control again, the ticket is already used
s=s.replace('let (x, y, g) = point(u, s)?; gate(u, s, "press", g.as_ref(), win::at(x, y), "")?;','let (x, y, g) = point(u, s)?; if !g.as_ref().is_some_and(|g| g.id == i.id && g.name == i.name) { return Err(e("covered")) }')
# early approval: the page is not there yet, so the card comes from what the step promises
s=s.replace('match step(u, s, true) { Ok(_) => json!({"ok":true}), Err(e) => e }','''match step(u, s, true) { Ok(_) => json!({"ok":true}),
            Err(x) if x["err"] == "not_found" && s["expect"].is_object() && s["app"].is_string() && s["win"].as_str().is_some_and(|w| w.len() > 2) => issue(json!({"act":s["do"],"name":s["name"],"role":s["role"],"app":s["app"],"win":s["win"],"what":""}), s["expect"].clone(), true), Err(e) => e }''')
open(p+'hands.rs','w').write(s)
s=open(p+'eyes.rs').read()
s=s.replace('pub fn change_seq()','''/// Everything filled in on this window right now, in full. This is what a yes covers besides the button itself.
pub fn form(u: &Uia, h: isize) -> Value {
    let m = build(u, h); let mut o = serde_json::Map::new();
    for i in &m.items {
        let v = if i.password { continue } else if matches!(i.role, "edit" | "combo" | "document" | "spinner" | "slider") { unsafe { i.el.0.GetCachedPropertyValueEx(UIA_ValueValuePropertyId, true).ok().and_then(|v| vstr(&v)).unwrap_or_default() } } else if matches!(i.role, "checkbox" | "radio") { i.state.to_string() } else { continue };
        if v.is_empty() || v == "off" { continue }
        let mut k = i.name.clone(); while o.contains_key(&k) { k.push('+') } o.insert(k, json!(v));
    }
    if !m.err.is_empty() { o.insert("unreadable".into(), json!(m.err)); }
    Value::Object(o)
}
pub fn change_seq()''')
open(p+'eyes.rs','w').write(s)
sub('eyes.rs','''matches!(i.role, "edit" | "combo" | "document" | "spinner" | "slider") {''','''matches!(i.role, "edit" | "combo" | "document" | "spinner" | "slider") { if i.pats & P_VALUE == 0 && i.role == "edit" { "(cannot read)".to_string() } else''')
# practice window only: plain edit fields report their text, as real Windows edit boxes do
sub('prov.rs','_ => { let _ = edit; VARIANT::default() }','UIA_ValueValuePropertyId if edit && !pw && std::env::args().all(|a| a != "--blind") => VARIANT::from(BSTR::from(self.text().as_str())), UIA_IsValuePatternAvailablePropertyId => VARIANT::from(edit && !pw && std::env::args().all(|a| a != "--blind")), UIA_ValueIsReadOnlyPropertyId => VARIANT::from(false), _ => VARIANT::default()')
sub('eyes.rs','} else unsafe { i.el.0.GetCachedPropertyValueEx(UIA_ValueValuePropertyId, true).ok().and_then(|v| vstr(&v)).unwrap_or_default() } }','} else { unsafe { i.el.0.GetCachedPropertyValueEx(UIA_ValueValuePropertyId, true).ok().and_then(|v| vstr(&v)).unwrap_or_default() } } }')
# a form with fields that cannot be read: the yes holds only while the hands do nothing else
sub('hands.rs','struct Ticket { fp: Value,','static ACTS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);\nfn blind(f: &Value) -> bool { f.as_object().is_some_and(|o| o.contains_key("unreadable") || o.values().any(|v| v == "(cannot read)")) }\nstruct Ticket { acts: u64, fp: Value,')
sub('hands.rs','"form":form,"early":early});','"blind":blind(&form),"form":form,"early":early});')
sub('hands.rs','Ticket { fp, form,','Ticket { acts: ACTS.load(SeqCst), fp, form,')
sub('hands.rs','"now":now})) }\n    Ok(())','"now":now})) }\n    if blind(&now) && t.acts != ACTS.load(SeqCst) { return Err(e("form_unreadable_and_something_was_done_since")) }\n    Ok(())')
sub('hands.rs','eyes::dirty(0);\n        match r','eyes::dirty(0); if !matches!(s["do"].as_str(), Some("wait" | "nap" | "move")) { ACTS.fetch_add(1, SeqCst); }\n        match r')
# practice window: a real value pattern, so reading and filling through UI Automation is exercised
sub('prov.rs','impl IRawElementProviderSimple_Impl for Prov_Impl {','''#[implement(IValueProvider)] struct Val(isize);
impl IValueProvider_Impl for Val_Impl { fn SetValue(&self, v: &PCWSTR) -> Result<()> { unsafe { SendMessageW(HWND(self.0 as _), WM_SETTEXT, None, Some(LPARAM(v.0 as _))); let p = GetParent(HWND(self.0 as _))?; let id = GetDlgCtrlID(HWND(self.0 as _)) as usize; SendMessageW(p, WM_COMMAND, Some(WPARAM(0x300 << 16 | id)), Some(LPARAM(self.0))); Ok(()) } }
    fn Value(&self) -> Result<BSTR> { Ok(BSTR::from(Prov { top: unsafe { GetParent(HWND(self.0 as _))?.0 as isize }, id: unsafe { GetDlgCtrlID(HWND(self.0 as _)) } }.text().as_str())) }
    fn IsReadOnly(&self) -> Result<BOOL> { Ok(false.into()) } }
impl IRawElementProviderSimple_Impl for Prov_Impl {''')
sub('prov.rs','fn GetPatternProvider(&self, _p: UIA_PATTERN_ID) -> Result<IUnknown> {','fn GetPatternProvider(&self, _p: UIA_PATTERN_ID) -> Result<IUnknown> { let (k, pw) = self.kind(); if _p == UIA_ValuePatternId && k == UIA_EditControlTypeId && !pw && std::env::args().all(|a| a != "--blind") { return Ok(IValueProvider::from(Val(self.h().0 as isize)).into()) }')
# old-style edit boxes that do not answer through UI Automation: ask the window itself
sub('eyes.rs','{ "(cannot read)".to_string() }','{ plain(i).unwrap_or_else(|| "(cannot read)".into()) }')
sub('eyes.rs','/// Everything filled in','''fn plain(i: &Item) -> Option<String> { unsafe {
    let mut p = POINT { x: (i.rect.left + i.rect.right) / 2, y: (i.rect.top + i.rect.bottom) / 2 };
    let mut h = i.el.0.CurrentNativeWindowHandle().unwrap_or_default();
    if h.0.is_null() { h = GetAncestor(WindowFromPoint(p), GA_ROOT); let _ = windows::Win32::Graphics::Gdi::ScreenToClient(h, &mut p); h = RealChildWindowFromPoint(h, p); }
    let mut c = [0u16; 32]; let n = GetClassNameW(h, &mut c) as usize; if !String::from_utf16_lossy(&c[..n]).eq_ignore_ascii_case("edit") || GetWindowLongW(h, GWL_STYLE) as u32 & 0x20 != 0 { return None }
    let mut b = vec![0u16; 32768]; let mut len = 0usize; let ok = SendMessageTimeoutW(h, WM_GETTEXT, WPARAM(b.len()), LPARAM(b.as_mut_ptr() as _), SMTO_ABORTIFHUNG, 200, Some(&mut len)); (ok.0 != 0).then(|| String::from_utf16_lossy(&b[..len]))
} }
/// Everything filled in''')
