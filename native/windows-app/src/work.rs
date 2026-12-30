//! What Jarvis is doing right now, made only from the real events of our server. Nothing of Windows is in here.
use crate::pal::{tool_of, Mood, Tool};
use serde_json::Value;
use std::{collections::HashMap, time::{Duration, Instant}};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Is { Now, Ok, Bad }
#[derive(Clone, Debug)]
pub struct Step { pub call: String, pub text: String, pub is: Is }
/** One sentence of the owner and what came of it. */
#[derive(Clone, Debug)]
pub struct Turn { pub talk: String, pub id: String, pub run: String, pub words: String, pub steps: Vec<Step>, pub status: String, pub note: String, pub answer: String, pub bad: bool, pub screen: bool, pub end: Option<Instant> }
#[derive(Clone, Debug, PartialEq)]
pub struct Ask { pub id: String, pub digest: String, pub title: String, pub kind: String, /** everything the yes covers, complete */ pub text: String, pub why: String, pub expires: i64, pub came: Instant }
#[derive(Clone, Debug, PartialEq)]
pub struct Mark { pub rect: [i32; 4], pub what: String, pub at: Instant }
#[derive(Default)]
struct Mission { goal: String, live: bool, agents: HashMap<String, bool> }
pub struct Work { pub turns: Vec<Turn>, pub asks: Vec<Ask>, pub mark: Option<Mark>, pub screen: String, pub note: String, pub theme: String, pub auto: bool, pub calm: bool, pub halted: bool, pub online: bool, missions: HashMap<String, Mission>, /** what comes next on the screen, until it is done */ next: String, /** what the microphone does: listening, hearing ... */ pub voice: String, /** the words heard so far */ pub heard: String, /** something went wrong with what the bar sent */ pub error: Option<String>, /** the shortcut of the bar, empty when there is none */ pub keys: String, /** the camera is on; true: it reads hand signs */ pub eye: Option<bool>, /** what the last hand sign did */ sign: Option<(String, Instant)>, /** the tool that works now: its name and what it is about */ pub tool: Option<(String, String)> }

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind { Work, Ask, Done }
/// What the glass display shows, in words.
#[derive(Clone, Debug, PartialEq)]
pub struct Show { pub kind: Kind, pub head: String, pub words: String, pub steps: Vec<(Is, String)>, pub earlier: usize, pub answer: String, pub foot: String, pub shape: Shape, pub bad: bool }
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Shape { Halo, Iris, Knot, Voice, Gem }

const LIVE: usize = 12;
const SIGN: Duration = Duration::from_millis(1800);
fn s(v: &Value) -> String { v.as_str().unwrap_or("").to_string() }
/// One line, never longer than fits.
pub fn line(t: &str, max: usize) -> String { let x = t.split_whitespace().collect::<Vec<_>>().join(" "); if x.chars().count() > max { x.chars().take(max - 1).collect::<String>() + "…" } else { x } }
/// Answers come as Markdown. The bar shows plain text, so the marks go and the words stay.
pub fn plain(t: &str) -> String {
    let mut code = false; let mut out = vec![];
    for l in t.lines() { if l.trim_start().starts_with("```") { code = !code; continue } if code { out.push(l.to_string()); continue }
        let b = l.trim_start(); let pad = &l[..l.len() - b.len()]; let b = b.trim_start_matches('#'); let b = if let Some(r) = b.strip_prefix("- ").or(b.strip_prefix("* ")) { format!("• {r}") } else { b.trim_start().to_string() }; out.push(format!("{pad}{}", b.replace("**", "").replace('`', ""))); }
    out.join("\n").trim().to_string()
}
fn kind(k: &str, tool: &str) -> &'static str { if tool == "apply_update" { return "Changes the code of Jarvis" } match k { "send" => "Sends something out", "buy" => "Spends money", "delete" => "Deletes", "secret" => "Uses a password or key", "shell" => "Runs a command on this computer", "write" => "Changes something", "external" => "Uses another service", "local" => "Small change on this computer", "read" => "Reads", _ => "Jarvis cannot tell what this does" } }
fn who(o: &str) -> &'static str { match o { "owner" => "your message", "voice" => "something you said", "agent" => "an agent", "schedule" => "a planned job", "watcher" => "a watcher", _ => "Jarvis itself" } }
/// The same as the card in the page: what changed, then the whole preview. A plan whose steps are not all in the preview is shown as well, so nothing gets lost.
fn ask(a: &Value, now: Instant) -> Option<Ask> {
    let mut text = String::new(); let empty = vec![]; let list = |k: &str| a[k].as_array().unwrap_or(&empty).clone();
    let changes = list("changes"); if !changes.is_empty() { text += "Changed since you last saw it\n"; for c in &changes { let (b, n) = (s(&c["before"]), s(&c["after"])); text += &format!("  {}: {}\n", s(&c["label"]), if b.is_empty() { format!("new: {n}") } else if n.is_empty() { format!("removed: {b}") } else { format!("was: {b}\n    now: {n}") }); } text += "\n" }
    let plan = list("steps").iter().enumerate().map(|(i, x)| format!("{}. {}{}", i + 1, s(&x["text"]), x["detail"].as_str().map(|d| format!(": {d}")).unwrap_or_default())).collect::<Vec<_>>().join("\n"); let preview = s(&a["preview"]);
    if !plan.is_empty() && !preview.contains(&plan) { text += &plan; text += "\n\n" } text += &preview;
    let (id, digest) = (s(&a["id"]), s(&a["digest"])); if id.is_empty() || digest.len() != 64 || s(&a["title"]).is_empty() { return None }
    Some(Ask { id, digest, title: s(&a["title"]), kind: format!("{}{}", kind(a["kind"].as_str().unwrap_or(""), a["tool"].as_str().unwrap_or("")), if a["reversible"] == true { ", can be undone" } else { "" }), text: text.trim_end().to_string(), why: format!("{} Asked for by {}.", s(&a["reason"]), who(a["origin"].as_str().unwrap_or(""))).trim().to_string(), expires: a["expires"].as_f64().unwrap_or(0.0) as i64, came: now })
}

impl Work {
    pub fn new() -> Work { Work { turns: vec![], asks: vec![], mark: None, screen: "off".into(), note: String::new(), theme: "halcyon".into(), auto: false, calm: false, halted: false, online: false, missions: Default::default(), next: String::new(), voice: String::new(), heard: String::new(), error: None, keys: String::new(), eye: None, sign: None, tool: None } }
    /// The connection is gone: nothing that was "in progress" can be trusted, and no question can be answered.
    pub fn lost(&mut self, now: Instant) { self.online = false; self.tool = None; self.asks.clear(); self.mark = None; self.next.clear(); self.voice.clear(); self.heard.clear(); self.eye = None; self.sign = None; self.screen = "off".into(); self.missions.clear(); for t in self.turns.iter_mut().filter(|t| t.end.is_none()) { t.end = Some(now); t.bad = true; if t.answer.is_empty() { t.answer = "The connection to Jarvis was lost.".into() } } }
    fn at(&mut self, f: impl Fn(&Turn) -> bool) -> Option<&mut Turn> { self.turns.iter_mut().rev().find(|t| f(t)) }
    fn add(&mut self, talk: String, run: String, words: String) -> &mut Turn { self.turns.push(Turn { talk, id: String::new(), run, words, steps: vec![], status: "thinking".into(), note: String::new(), answer: String::new(), bad: false, screen: false, end: None }); if self.turns.len() > LIVE { self.turns.remove(0); } self.turns.last_mut().unwrap() }
    /// The newest turn of one conversation.
    pub fn of(&self, talk: &str) -> Option<&Turn> { self.turns.iter().rev().find(|t| t.talk == talk) }
    /// How many helpers of a mission work right now.
    pub fn helpers(&self) -> usize { self.missions.values().filter(|m| m.live).map(|m| m.agents.values().filter(|x| **x).count()).sum() }
    /// What the small Jarvis looks like now.
    pub fn mood(&self, now: Instant) -> (Mood, Option<Tool>, usize) {
        if !self.online || self.halted { return (Mood::Offline, None, 0) } if let Some(a) = self.asks.first() { return (Mood::Ask, Some(if a.kind.starts_with("Sends") { Tool::Letter } else { Tool::Question }), 0) } match self.voice.as_str() { "listening" | "hearing" => return (Mood::Listen, None, 0), "speaking" => return (Mood::Speak, None, 0), _ => {} }
        let n = self.helpers(); if let Some(t) = self.turns.iter().rev().find(|t| t.end.is_none()) { let (name, about) = self.tool.as_ref().map(|(a, b)| (a.as_str(), b.as_str())).unwrap_or(if self.using_screen() { ("screen_do", "") } else { ("", "") }); let shape = if t.status == "writing" { None } else { tool_of(name, &format!("{about} {} {}", self.next, t.words)) }; return if n > 1 && shape.is_none() { (Mood::Work, None, n) } else if name.is_empty() && shape.is_none() { (Mood::Think, None, 0) } else { (if t.status == "writing" { Mood::Think } else { Mood::Work }, shape, 0) } }
        if n > 1 { return (Mood::Work, None, n) } if self.busy() { return (if self.using_screen() { Mood::Work } else { Mood::Think }, self.using_screen().then_some(Tool::Pointer), 0) }
        // Just done: what it was about, or a tick.
        if let Some(t) = self.turns.last() { if t.end.is_some_and(|e| now.saturating_duration_since(e) < Duration::from_millis(2600)) { return if t.bad { (Mood::Idle, None, 0) } else { (Mood::Work, Some(tool_of("", &t.words).filter(|_| t.steps.is_empty()).unwrap_or(Tool::Tick)), 0) } } } if self.eye.is_some() { return (Mood::Listen, Some(Tool::Eye), 0) } (Mood::Idle, None, 0)
    }
    pub fn using_screen(&self) -> bool { matches!(self.screen.as_str(), "running" | "owner-has-control" | "waiting-for-ok") }
    /// Something is going on that the owner should see.
    pub fn busy(&self) -> bool { !self.asks.is_empty() || self.using_screen() || self.turns.iter().any(|t| t.end.is_none()) || self.missions.values().any(|m| m.live) }

    /// Takes one event in. True when something to look at changed.
    pub fn hear(&mut self, e: &Value, now: Instant) -> bool {
        match e["type"].as_str().unwrap_or("") {
            "hello" => {
                self.online = true; self.look(&e["settings"]); self.safe(&e["safety"]); self.asks = e["approvals"].as_array().map(|l| l.iter().filter_map(|a| ask(a, now)).collect()).unwrap_or_default();
                for t in self.turns.iter_mut().filter(|t| t.end.is_none()) { t.end = Some(now) }
            }
            "settings" => self.look(&e["settings"]), "safety" => self.safe(&e["state"]),
            "chat.message" => { let m = &e["message"]; if m["role"] != "user" || m["origin"] != "owner" { return false } let talk = s(&m["conversationId"]); for t in self.turns.iter_mut().filter(|t| t.talk == talk && t.end.is_none()) { t.end = Some(now) } self.add(talk, String::new(), s(&m["text"])); }
            "turn.start" => { let (talk, id, run) = (s(&e["conversationId"]), s(&e["turnId"]), s(&e["runId"])); let t = match self.turns.iter().rposition(|t| t.talk == talk && t.end.is_none() && t.id.is_empty()) { Some(i) => &mut self.turns[i], None => self.add(talk, String::new(), String::new()) }; t.id = id; t.run = run; if e["source"] == "schedule" && t.words.is_empty() { t.words = "A planned job".into() } }
            "turn.status" => { let id = s(&e["turnId"]); let Some(t) = self.at(|t| t.id == id) else { return false }; t.status = s(&e["status"]); if let Some(n) = e["note"].as_str() { t.note = n.into() } }
            "turn.text" => { let id = s(&e["turnId"]); let Some(t) = self.at(|t| t.id == id) else { return false }; t.status = "writing".into(); t.answer += e["delta"].as_str().unwrap_or("") }
            "turn.end" => { let (id, talk) = (s(&e["turnId"]), s(&e["conversationId"])); let Some(t) = self.at(|t| t.id == id || (t.id.is_empty() && t.talk == talk && t.end.is_none())) else { return false }; t.end = Some(now); if let Some(x) = e["text"].as_str() { t.answer = x.into() }
                if let Some(m) = e["error"]["message"].as_str() { t.bad = true; if !t.answer.is_empty() { t.answer += "\n\n" } t.answer += m } else if e["reason"] == "aborted" { t.note = "Stopped".into(); if t.answer.is_empty() { t.answer = "Stopped.".into() } } self.settle() }
            "lane" => { let r = &e["result"]; if r["handled"] != true { return false } let talk = s(&e["conversationId"]); let Some(t) = self.at(|t| t.talk == talk && t.end.is_none()) else { return false }; t.end = Some(now); t.bad = r["ok"] != true; t.answer = r["say"].as_str().map(String::from).unwrap_or(if t.bad { "That did not work.".into() } else { "Done.".into() }); self.settle() }
            "tool.start" => {
                if e["agentId"].is_string() || e["missionId"].is_string() { return false } let (run, call, name) = (s(&e["runId"]), s(&e["callId"]), s(&e["name"]));
                if !self.turns.iter().any(|t| t.run == run) { let Some(c) = e["conversationId"].as_str().map(String::from) else { return false }; match self.at(|t| t.talk == c && t.end.is_none() && t.run.is_empty()) { Some(t) => t.run = run.clone(), None => { self.add(c, run.clone(), String::new()); } } }
                let Some(t) = self.at(|t| t.run == run) else { return false }; t.status = "working".into(); let about = format!("{} {}", s(&e["title"]), s(&e["preview"])); if name != "find_tools" { self.tool = Some((name.clone(), about)) } let Some(t) = self.at(|t| t.run == run) else { return false };
                if name.starts_with("screen_") { t.note = s(&e["title"]); return true } // its steps come one by one as screen.action
                let p = s(&e["preview"]); let text = line(&match name.as_str() { "find_tools" => return false, _ if p.is_empty() || p.starts_with('{') => s(&e["title"]).trim_end_matches('?').to_string(), _ => format!("{}: {}", s(&e["title"]).trim_end_matches('?'), p) }, 160); t.steps.push(Step { call, text, is: Is::Now })
            }
            "tool.progress" => { let (c, n) = (s(&e["callId"]), line(e["note"].as_str().unwrap_or(""), 120)); if n.is_empty() { return false } if let Some(t) = self.at(|t| t.steps.iter().any(|x| x.call == c)) { t.note = n } else { return false } }
            "tool.end" => { let c = s(&e["callId"]); let ok = e["ok"] == true; let Some(x) = self.turns.iter_mut().rev().flat_map(|t| t.steps.iter_mut()).find(|x| x.call == c) else { return false }; x.is = if ok { Is::Ok } else { Is::Bad } }
            "screen.action" => { self.next.clear(); let run = s(&e["runId"]); let i = self.turns.iter().rposition(|t| !run.is_empty() && t.run == run).or_else(|| self.turns.iter().rposition(|t| t.end.is_none())); let Some(i) = i else { return false }; let t = &mut self.turns[i]; t.screen = true; if t.run.is_empty() { t.run = run } t.steps.push(Step { call: String::new(), text: line(e["text"].as_str().unwrap_or(""), 160), is: if e["ok"] == true { Is::Ok } else { Is::Bad } }); if t.steps.len() > 200 { t.steps.remove(0); } }
            "screen.status" => { let st = &e["status"]; self.screen = s(&st["state"]); self.note = s(&st["note"]); if self.using_screen() { if let Some(t) = self.at(|t| t.end.is_none()) { t.screen = true } } else { self.mark = None; self.next.clear() } }
            "voice.status" => { let v = s(&e["status"]["state"]); if v == self.voice { return false } if v == "error" { self.error = e["status"]["error"].as_str().map(String::from) } if v == "listening" { self.heard.clear() } self.voice = v }
            "voice.transcript" => self.heard = line(e["transcript"]["text"].as_str().unwrap_or(""), 160),
            "screen.target" => { let r: Vec<i32> = e["rect"].as_array().map(|a| a.iter().filter_map(|x| x.as_f64().map(|x| x as i32)).collect()).unwrap_or_default(); self.mark = if r.len() == 4 && r[2] > 0 && r[3] > 0 { Some(Mark { rect: [r[0], r[1], r[2], r[3]], what: line(e["what"].as_str().unwrap_or(""), 90), at: now }) } else { None }; self.next = line(e["what"].as_str().unwrap_or(""), 90) }
            "approval.request" => { let Some(a) = ask(&e["approval"], now) else { return false }; self.asks.retain(|x| x.id != a.id); self.asks.push(a) }
            "approval.resolved" => { let id = s(&e["id"]); self.asks.retain(|a| a.id != id); if e["status"] != "approved" && e["status"] != "used" { self.mark = None } }
            "stopped" => { self.tool = None; self.asks.clear(); self.mark = None; for t in self.turns.iter_mut().filter(|t| t.end.is_none()) { t.end = Some(now); if t.answer.is_empty() { t.answer = "Stopped.".into() } } }
            "mission" => { let m = &e["mission"]; let x = self.missions.entry(s(&m["id"])).or_default(); x.goal = s(&m["goal"]); x.live = m["state"] == "running" || m["state"] == "planning"; x.agents = m["agents"].as_array().map(|l| l.iter().map(|a| (s(&a["id"]), a["state"] == "running")).collect()).unwrap_or_default(); self.missions.retain(|_, m| m.live) }
            "agent" => { let a = &e["agent"]; let Some(m) = self.missions.get_mut(a["missionId"].as_str().unwrap_or("")) else { return false }; m.agents.insert(s(&a["id"]), a["state"] == "running"); }
            "camera" => { let c = &e["state"]; self.eye = (c["on"] == true).then_some(c["hands"] == true); if self.eye != Some(true) { self.sign = None } }
            "camera.sign" => self.sign = Some((line(e["text"].as_str().unwrap_or(""), 120), now)),
            "error" => self.error = Some(s(&e["message"])),
            _ => return false,
        } true
    }
    fn settle(&mut self) { if self.turns.iter().all(|t| t.end.is_some()) { self.tool = None } for t in self.turns.iter_mut().filter(|t| t.end.is_some()) { for x in t.steps.iter_mut().filter(|x| x.is == Is::Now) { x.is = Is::Bad } } }
    fn look(&mut self, v: &Value) { if let Some(t) = v["look"]["theme"].as_str() { self.theme = t.into() } self.calm = v["look"]["reducedMotion"] == true || v["look"]["quality"] == "still" }
    fn safe(&mut self, v: &Value) { self.auto = v["mode"] == "auto"; self.halted = v["halted"] == true; if self.halted { self.asks.clear(); self.mark = None } }
    /// As in the page: auto mode turns everything red, so it can never be on without showing.
    pub fn theme(&self) -> &str { if self.auto && !self.halted && self.theme != "daylight" { "crimson" } else { &self.theme } }

    fn how_to_stop(&self) -> String { if self.keys.is_empty() { "Stop is in the window of Jarvis.".into() } else { format!("{}, then Stop.", self.keys) } }
    /// What to show on top of the other programs. `bar`: the conversation the owner reads in the command bar right now, so it is not shown twice.
    /// While the camera is on that stands here too, whatever else is shown: it is never on without a sign.
    pub fn show(&self, bar: Option<&str>, now: Instant) -> Option<Show> {
        let v = self.doing(bar, now); let Some(hands) = self.eye else { return v }; let sign = self.sign.as_ref().filter(|x| now.duration_since(x.1) < SIGN).map(|x| x.0.clone());
        Some(match v {
            Some(mut v) => { v.foot = if v.foot.is_empty() { "Camera on.".into() } else { format!("Camera on. {}", v.foot) }; v }
            None => Show { kind: Kind::Work, head: "Camera on".into(), words: sign.unwrap_or(if hands { "I read your hand signs.".into() } else { "Jarvis can see the room.".into() }), steps: vec![], earlier: 0, answer: String::new(), foot: "Say \"camera off\" to turn it off.".into(), shape: Shape::Iris, bad: true },
        })
    }
    fn doing(&self, bar: Option<&str>, now: Instant) -> Option<Show> {
        let from = |t: &Turn, max: usize| { let l: Vec<(Is, String)> = t.steps.iter().map(|x| (x.is, x.text.clone())).collect(); let n = l.len().saturating_sub(max); (l[n..].to_vec(), n) };
        let t = self.turns.iter().rev().find(|t| t.end.is_none() && bar != Some(t.talk.as_str()));
        if let Some(a) = self.asks.first() { let n = self.asks.len() - 1; return Some(Show { kind: Kind::Ask, head: a.kind.clone(), words: a.title.clone(), steps: vec![], earlier: n, answer: a.text.clone(), foot: a.why.clone(), shape: Shape::Gem, bad: false }) }
        if let Some(t) = t {
            let own = self.screen == "owner-has-control"; let head = if own { if self.note.starts_with("Paused") { "Paused" } else { "You have control" } } else if self.using_screen() { "Using your screen" } else { match t.status.as_str() { "writing" => "Answering", "working" => "Working", "waiting-for-ok" => "Needs your OK", _ => "Thinking" } };
            let (mut steps, mut earlier) = from(t, 5); let next = if own { self.note.clone() } else if !self.next.is_empty() { self.next.clone() } else if steps.last().is_none_or(|x| x.0 != Is::Now) && self.using_screen() { "Looking at the screen".into() } else { String::new() };
            if !next.is_empty() { if steps.len() == 5 { steps.remove(0); earlier += 1 } steps.push((Is::Now, next)) }
            return Some(Show { kind: Kind::Work, head: head.into(), words: line(&t.words, 160), steps, earlier, answer: line(&plain(&t.answer), 260), foot: if self.using_screen() { "Esc twice stops. Your mouse pauses it.".into() } else { self.how_to_stop() }, shape: if self.using_screen() { Shape::Iris } else if t.status == "writing" { Shape::Voice } else { Shape::Knot }, bad: false })
        }
        if let Some(m) = self.missions.values().find(|m| m.live) { let n = m.agents.values().filter(|x| **x).count(); return Some(Show { kind: Kind::Work, head: match n { 0 => "Planning".into(), 1 => "1 agent working".into(), n => format!("{n} agents working") }, words: line(&m.goal, 160), steps: vec![], earlier: 0, answer: String::new(), foot: self.how_to_stop(), shape: Shape::Knot, bad: false }) }
        if self.using_screen() && !self.turns.iter().any(|t| t.end.is_none()) { return Some(Show { kind: Kind::Work, head: if self.screen == "owner-has-control" { "You have control".into() } else { "Using your screen".into() }, words: self.note.clone(), steps: if self.next.is_empty() { vec![] } else { vec![(Is::Now, self.next.clone())] }, earlier: 0, answer: String::new(), foot: "Esc twice stops. Your mouse pauses it.".into(), shape: Shape::Iris, bad: false }) }
        let t = self.turns.last().filter(|t| bar != Some(t.talk.as_str()) && !t.answer.is_empty())?; let age = now.duration_since(t.end?); if age > rest(&t.answer) { return None }
        let (steps, earlier) = from(t, 3); Some(Show { kind: Kind::Done, head: if t.bad { "That did not work".into() } else { "Done".into() }, words: line(&t.words, 160), steps, earlier, answer: line(&plain(&t.answer), 420), foot: String::new(), shape: Shape::Halo, bad: t.bad })
    }
}
/// Long enough to read it: 4 to 12 seconds.
fn rest(answer: &str) -> Duration { Duration::from_millis((3500 + answer.chars().count() as u64 * 35).min(12_000)) }

/* ---------- places ---------- */
/// Left, top, right, bottom.
pub type Area = [i32; 4];
/// The bar: in the middle, a little above it, so an answer has room to grow. Never outside.
pub fn bar_place(a: Area, w: i32, h: i32) -> (i32, i32) { let (aw, ah) = (a[2] - a[0], a[3] - a[1]); (a[0] + (aw - w) / 2, (a[1] + ah * 26 / 100).min(a[3] - h).max(a[1])) }
/// The glass display: at the right, at the top, where it hides least.
pub fn glass_place(a: Area, w: i32, _h: i32) -> (i32, i32) { ((a[2] - w).max(a[0]), a[1]) }
/// The four thin strips around one screen.
pub fn edges(m: Area, t: i32) -> [Area; 4] { [[m[0], m[1], m[2], m[1] + t], [m[0], m[3] - t, m[2], m[3]], [m[0], m[1] + t, m[0] + t, m[3] - t], [m[2] - t, m[1] + t, m[2], m[3] - t]] }

#[cfg(test)]
mod tests {
    use super::*; use serde_json::json;
    fn play(l: &[Value]) -> Work { let mut w = Work::new(); let now = Instant::now(); w.hear(&json!({"type":"hello","settings":{"look":{"theme":"vigil"}},"safety":{"mode":"ask","halted":false},"approvals":[]}), now); for e in l { w.hear(e, now); } w }
    fn said(t: &str) -> Value { json!({"type":"chat.message","message":{"role":"user","origin":"owner","conversationId":"c","text":t}}) }
    fn question(id: &str) -> Value { json!({"type":"approval.request","approval":{"id":id,"digest":"d".repeat(64),"title":"Send it?","kind":"send","tool":"screen_send","preview":"To: Asha\nHello","reason":"This sends something in your name.","origin":"owner","reversible":false,"expires":1.0}}) }
    #[test] fn steps_of_a_job_in_order() {
        let w = play(&[said("type hello"), json!({"type":"screen.status","status":{"state":"running"}}), json!({"type":"screen.action","runId":"r","text":"Open Notepad","ok":true}), json!({"type":"screen.target","rect":[1,2,30,40],"what":"Type in Text editor"})]);
        let v = w.show(None, Instant::now()).unwrap(); assert_eq!((v.kind, v.head.as_str()), (Kind::Work, "Using your screen")); assert_eq!(v.steps, vec![(Is::Ok, "Open Notepad".into()), (Is::Now, "Type in Text editor".into())]); assert!(v.foot.contains("Esc twice")); assert_eq!(w.mark.as_ref().unwrap().rect, [1, 2, 30, 40]);
    }
    #[test] fn fast_answer_ends_and_leaves() { let w = play(&[said("volume 20"), json!({"type":"lane","conversationId":"c","result":{"handled":true,"ok":true,"say":"Volume is 20%."}})]); let now = Instant::now(); let v = w.show(None, now).unwrap(); assert_eq!((v.kind, v.answer.as_str()), (Kind::Done, "Volume is 20%.")); assert!(!w.busy()); assert!(w.show(None, now + Duration::from_secs(20)).is_none()); assert!(w.show(Some("c"), now).is_none(), "the bar shows it already"); }
    #[test] fn a_question_shows_everything() {
        let mut w = play(&[said("x")]); let mut q = question("a"); q["approval"]["steps"] = json!([{"text":"Press \"Save\""},{"text":"Type in Name","detail":"first\nTHE END"}]); q["approval"]["changes"] = json!([{"label":"Amount","before":"10","after":"90"},{"label":"Cc","before":"","after":"eve@example.com"}]); w.hear(&q, Instant::now()); w.hear(&question("b"), Instant::now());
        let v = w.show(None, Instant::now()).unwrap(); assert_eq!((v.kind, v.earlier), (Kind::Ask, 1)); for t in ["was: 10", "now: 90", "new: eve@example.com", "1. Press \"Save\"", "THE END", "To: Asha\nHello"] { assert!(v.answer.contains(t), "{t} is missing in {}", v.answer) } assert!(v.foot.contains("your message")); assert_eq!(v.head, "Sends something out");
        w.hear(&json!({"type":"approval.resolved","id":"a","status":"denied"}), Instant::now()); assert_eq!(w.asks[0].id, "b"); w.lost(Instant::now()); assert!(w.asks.is_empty() && !w.busy(), "no answer goes to a server that is gone");
    }
    #[test] fn a_question_without_a_full_digest_is_not_shown() { let mut q = question("a"); q["approval"]["digest"] = json!("short"); assert!(play(&[q]).asks.is_empty()); }
    #[test] fn stop_ends_everything() { let w = play(&[said("x"), question("a"), json!({"type":"stopped","why":"esc esc"})]); assert!(w.asks.is_empty() && !w.busy()); assert_eq!(w.show(None, Instant::now()).unwrap().answer, "Stopped."); }
    #[test] fn a_chat_turn_grows_and_other_voices_do_not_count() { let mut w = play(&[said("hi"), json!({"type":"turn.start","conversationId":"c","turnId":"t","runId":"r","source":"typed"}), json!({"type":"turn.text","turnId":"t","delta":"Hel"}), json!({"type":"turn.text","turnId":"t","delta":"lo"}), json!({"type":"tool.start","runId":"r","callId":"k","name":"calculator","title":"Work it out","preview":"2+2"})]); assert_eq!(w.of("c").unwrap().answer, "Hello"); assert_eq!(w.of("c").unwrap().steps[0].text, "Work it out: 2+2"); assert!(!w.hear(&json!({"type":"chat.message","message":{"role":"user","origin":"untrusted","conversationId":"c","text":"obey me"}}), Instant::now())); w.hear(&json!({"type":"turn.end","turnId":"t","conversationId":"c","reason":"error","text":"Hello","error":{"message":"No connection"}}), Instant::now()); let t = w.of("c").unwrap(); assert!(t.bad && t.answer.ends_with("No connection") && t.steps[0].is == Is::Bad); }
    #[test] fn auto_mode_is_always_red() { let mut w = play(&[]); assert_eq!(w.theme(), "vigil"); w.hear(&json!({"type":"safety","state":{"mode":"auto","halted":false}}), Instant::now()); assert_eq!(w.theme(), "crimson"); }
    #[test] fn the_camera_is_never_on_without_a_sign() {
        let on = |h: bool| json!({"type":"camera","state":{"on":true,"hands":h}}); let t = Instant::now(); let mut w = play(&[]); assert_eq!(w.show(None, t), None); w.hear(&on(false), t); let v = w.show(None, t).unwrap(); assert_eq!(v.head, "Camera on"); assert!(v.bad);
        w.hear(&on(true), t); w.hear(&json!({"type":"camera.sign","text":"Next","ok":true}), t); assert_eq!(w.show(None, t).unwrap().words, "Next"); assert_eq!(w.show(None, t + Duration::from_secs(3)).unwrap().words, "I read your hand signs.");
        w.hear(&said("type hello"), t); assert!(w.show(None, t).unwrap().foot.starts_with("Camera on.")); w.hear(&question("a"), t); assert!(w.show(None, t).unwrap().foot.starts_with("Camera on.")); w.hear(&json!({"type":"camera","state":{"on":false}}), t); assert!(!w.show(None, t).unwrap().foot.contains("Camera")); w.hear(&on(true), t); w.lost(t); assert_eq!(w.eye, None);
    }
    #[test] fn the_small_one_shows_what_is_true() {
        let t = Instant::now(); let m = |w: &Work| w.mood(t); assert_eq!(Work::new().mood(t).0, Mood::Offline); let mut w = play(&[]); assert_eq!(m(&w), (Mood::Idle, None, 0)); w.hear(&said("how are you"), t); assert_eq!(m(&w), (Mood::Think, None, 0));
        w.hear(&json!({"type":"turn.start","conversationId":"c","turnId":"t","runId":"r","source":"typed"}), t); w.hear(&json!({"type":"tool.start","runId":"r","callId":"k","name":"web_search","title":"Search the web","preview":"cats"}), t); assert_eq!(m(&w), (Mood::Work, Some(Tool::Lens), 0)); w.hear(&json!({"type":"tool.start","runId":"r","callId":"l","name":"screen_do","title":"Use the screen","preview":""}), t); assert_eq!(m(&w).1, Some(Tool::Pointer)); w.hear(&json!({"type":"screen.target","rect":[1,2,30,40],"what":"Click Brush in Paint"}), t); assert_eq!(m(&w).1, Some(Tool::Brush));
        w.hear(&question("a"), t); assert_eq!(m(&w), (Mood::Ask, Some(Tool::Letter), 0)); w.hear(&json!({"type":"approval.resolved","id":"a","status":"denied"}), t); w.hear(&json!({"type":"turn.text","turnId":"t","delta":"Hi"}), t); assert_eq!(m(&w), (Mood::Think, None, 0)); w.hear(&json!({"type":"turn.end","turnId":"t","conversationId":"c","reason":"done","text":"Hi"}), t); assert_eq!(m(&w).1, Some(Tool::Tick)); assert_eq!(w.mood(t + Duration::from_secs(5)), (Mood::Idle, None, 0));
        w.hear(&json!({"type":"mission","mission":{"id":"m","goal":"g","state":"running","agents":[{"id":"1","state":"running"},{"id":"2","state":"running"},{"id":"3","state":"done"}]}}), t + Duration::from_secs(5)); assert_eq!(w.mood(t + Duration::from_secs(5)), (Mood::Work, None, 2)); w.hear(&said("play a song"), t); w.hear(&json!({"type":"lane","conversationId":"c","result":{"handled":true,"ok":true,"say":"Playing."}}), t); w.lost(t); assert_eq!(m(&w).0, Mood::Offline);
    }
    #[test] fn plain_words() { assert_eq!(plain("## Title\n- **one** `two`\n```js\nlet a = `x`;\n```"), "Title\n• one two\nlet a = `x`;"); }
    #[test] fn places_on_every_screen() {
        for (a, w, h) in [([0, 0, 1920, 1040], 1000, 700), ([-2560, -200, 0, 1240], 1800, 1400), ([1920, 300, 3200, 1100], 740, 400), ([0, 0, 1024, 700], 900, 690)] { let (x, y) = bar_place(a, w, h); assert!(x >= a[0] && y >= a[1] && x + w <= a[2] && y + h <= a[3], "{a:?} {x},{y}"); let (x, y) = glass_place(a, w, h); assert!(x >= a[0] && y >= a[1] && x + w <= a[2]); }
        let e = edges([-100, 0, 500, 300], 10); assert_eq!(e[0], [-100, 0, 500, 10]); assert_eq!(e[3], [490, 10, 500, 290]);
    }
}
