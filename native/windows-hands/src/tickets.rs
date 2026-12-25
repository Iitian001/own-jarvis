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
/// Acts at the start of the current `do` call. Tickets issued for later steps of that same call stay good until that step runs, as long as the target is still the same. `u64::MAX` = no batch running.
pub static BATCH: AtomicU64 = AtomicU64::new(u64::MAX);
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
    if !t.asked { return if let Some(m) = must { Err(json!({"err":"must_ask","why":m})) } else if t.acts != ACTS.load(SeqCst) && t.acts != BATCH.load(SeqCst) { bad("ticket_expired") } else { Ok(0.0) } }
    let Some(was) = t.form else { return Ok(0.0) }; let now = form(); let moved = t.acts != ACTS.load(SeqCst);
    // A slider that moves by itself is a video or a song playing. One that moved after our own hands did something is not.
    if was.rows != now.rows || was.page != now.page || (moved && was.sliders != now.sliders) { return Err(json!({"err":"form_changed","approved":was.rows,"now":now.rows})) }
    if now.blind && moved { return bad("form_unreadable_and_something_was_done_since") }
    Ok(now.ms)
}

/// Labels that always need a yes from the owner, whatever the server's rules say. Only words the server asks about anyway, so this is a second lock, not a second opinion.
pub fn grave(i: &Item, page: &str) -> Option<&'static str> { if i.password || only_shows(i.role, &i.value, page) { None } else { words(i.role, &i.name) } }
/// A chat in the list of WhatsApp Web or Telegram Web, or a video on YouTube. Its label holds words of other people ("please pay the bill"), and pressing it only opens it.
/// Both the link and the page it stands on must be on that site: a hostile page can carry such a link, with an action of its own behind it.
fn only_shows(role: &str, value: &str, page: &str) -> bool {
    let site = |s: &str| page.starts_with(s); let id = |p: &str, ok: fn(char) -> bool| value.strip_prefix(p).is_some_and(|r| !r.is_empty() && r.len() < 160 && r.chars().all(ok));
    match role {
        "row" => site("https://web.whatsapp.com/"),
        "link" => (site("https://web.telegram.org/") && ["https://web.telegram.org/a/#", "https://web.telegram.org/k/#"].iter().any(|p| id(p, |c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '@'))))
            || (site("https://www.youtube.com/") && id("https://www.youtube.com/watch?v=", |c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '&' | '=' | '%' | '.'))),
        _ => false }
}
fn words(role: &str, name: &str) -> Option<&'static str> {
    if matches!(role, "edit" | "combo" | "document" | "spinner") { return None }
    let n = name.to_lowercase(); let has = |l: &[&str]| n.split(|c: char| !c.is_alphanumeric()).any(|w| l.contains(&w));
    if has(&["pay", "buy", "purchase", "donate", "bezahlen", "kaufen", "pagar", "comprar", "payer", "acheter"]) || ["भुगतान", "खरीद", "支付", "购买"].iter().any(|w| n.contains(w)) { return Some("pays for something") }
    if has(&["delete", "erase", "uninstall", "löschen", "eliminar", "borrar", "supprimer"]) || ["हटा", "删除"].iter().any(|w| n.contains(w)) { return Some("deletes something") }
    None
}
#[cfg(test)] mod tests { use super::*;
    #[test] fn chats_and_videos_are_free_only_on_their_own_site() {
        let (tg, yt, wa) = ("https://web.telegram.org/a/", "https://www.youtube.com/results?search_query=x", "https://web.whatsapp.com/"); let (chat, video) = ("https://web.telegram.org/a/#-123", "https://www.youtube.com/watch?v=abc_def-123&pp=ygU%3D");
        for (role, value, page) in [("link", chat, tg), ("link", video, yt), ("row", "", wa)] { assert!(only_shows(role, value, page), "{role} {value} {page}") }
        for (role, value, page) in [("link", chat, "https://evil.example/"), ("link", chat, yt), ("link", video, tg), ("link", video, "https://www.youtube.com.evil.example/"), ("link", "https://evil.example/#1", tg), ("link", "https://web.telegram.org/a/#", tg), ("link", "https://web.telegram.org/a/#1?x=/pay", tg), ("button", chat, tg), ("button", "", wa), ("row", "", "https://web.whatsapp.com.evil.example/"), ("row", "", ""), ("link", chat, "")] { assert!(!only_shows(role, value, page), "{role} {value} {page}") }
        assert_eq!(words("button", "Buy now"), Some("pays for something")); assert_eq!(words("link", "please pay the bill"), Some("pays for something")); assert_eq!(words("edit", "Pay"), None);
    }
}
