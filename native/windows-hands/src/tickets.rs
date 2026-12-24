//! Approvals. The helper makes them, remembers what each one stands for, and accepts each one once.
//! Two kinds: `asked` = made while a question to the owner is prepared (120 s, covers everything filled in on the window);
//! otherwise the server's own rules let the step through (5 s, dies as soon as the hands do anything else, never good for paying, deleting and the like).
use crate::{eyes::{Form, Item}, state::*};
use serde_json::{json, Value};
use std::sync::{atomic::{AtomicU64, Ordering::*}, Mutex};

struct Ticket { id: String, show: Value, secret: String, form: Option<Form>, asked: bool, acts: u64, task: u64, until: u64 }
static OPEN: Mutex<Vec<Ticket>> = Mutex::new(Vec::new());
/// How often our hands did something. Waiting, moving the pointer and switching windows do not count.
pub static ACTS: AtomicU64 = AtomicU64::new(0);
/// Life of an asked ticket. The self-test may make it shorter, nothing can make it longer.
pub static LIFE: AtomicU64 = AtomicU64::new(120_000);
const QUICK: u64 = 5_000;
fn all() -> std::sync::MutexGuard<'static, Vec<Ticket>> { OPEN.lock().unwrap_or_else(|e| e.into_inner()) }

/// A new task ends every approval that was not used yet. (After a stop nothing runs until there is a new task.)
pub fn forget() { all().clear() }
/// `show` is what the ticket is for and may be told to anyone; `secret` is compared too but never sent back (text to type may be private).
pub fn issue(show: &Value, secret: &str, form: Option<Form>, asked: bool) -> String {
    use std::hash::{BuildHasher, Hasher}; let r = || std::collections::hash_map::RandomState::new().build_hasher().finish(); let id = format!("{:016x}{:016x}", r(), r());
    let mut g = all(); let now = now_ms(); g.retain(|t| t.until > now); if g.len() > 200 { g.remove(0); }
    g.push(Ticket { id: id.clone(), show: show.clone(), secret: secret.into(), form, asked, acts: ACTS.load(SeqCst), task: TASK_NO.load(SeqCst), until: now + if asked { LIFE.load(SeqCst) } else { QUICK } }); id
}
/// Uses a ticket up, whatever comes out. `form` reads the window again and is called only when the ticket covers it. Gives back the time that took, in ms.
pub fn redeem(id: &str, show: &Value, secret: &str, must: Option<&str>, form: &dyn Fn() -> Form) -> Result<f64, Value> {
    let bad = |s: &str| Err(json!({"err":s}));
    let t = { let mut g = all(); match g.iter().position(|t| t.id == id) { Some(k) => g.remove(k), None => return bad("ticket_unknown_or_spent") } };
    if t.until <= now_ms() { return bad("ticket_expired") } if t.task != TASK_NO.load(SeqCst) { return bad("old_task") }
    if t.show != *show || t.secret != secret { return Err(json!({"err":"changed","target":show,"approved":t.show})) }
    if !t.asked { return if let Some(m) = must { Err(json!({"err":"must_ask","why":m})) } else if t.acts != ACTS.load(SeqCst) { bad("ticket_expired") } else { Ok(0.0) } }
    let Some(was) = t.form else { return Ok(0.0) }; let now = form(); let moved = t.acts != ACTS.load(SeqCst);
    // A slider that moves by itself is a video or a song playing. One that moved after our own hands did something is not.
    if was.rows != now.rows || was.page != now.page || (moved && was.sliders != now.sliders) { return Err(json!({"err":"form_changed","approved":was.rows,"now":now.rows})) }
    if now.blind && moved { return bad("form_unreadable_and_something_was_done_since") }
    Ok(now.ms)
}

/// Labels that always need a yes from the owner, whatever the server's rules say. Only words the server asks about anyway, so this is a second lock, not a second opinion.
pub fn grave(i: &Item) -> Option<&'static str> {
    if i.password || matches!(i.role, "edit" | "combo" | "document" | "spinner") { return None }
    let n = i.name.to_lowercase(); let has = |l: &[&str]| n.split(|c: char| !c.is_alphanumeric()).any(|w| l.contains(&w));
    if has(&["pay", "buy", "purchase", "donate", "bezahlen", "kaufen", "pagar", "comprar", "payer", "acheter"]) || ["भुगतान", "खरीद", "支付", "购买"].iter().any(|w| n.contains(w)) { return Some("pays for something") }
    if has(&["delete", "erase", "uninstall", "löschen", "eliminar", "borrar", "supprimer"]) || ["हटा", "删除"].iter().any(|w| n.contains(w)) { return Some("deletes something") }
    None
}
