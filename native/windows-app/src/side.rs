//! Keeps the command bar and the glass display (top.rs) running, as a second process of this program. When it crashes, hangs or is ended, nothing here is touched: the window, the icon and the keeper of the server go on.
use crate::{conf::{self, conf, log}, ui};
use serde_json::Value;
use std::{sync::{Arc, Mutex}, thread, time::{Duration, Instant}};
use std::process::{Child, Command, Stdio};
use windows::{core::*, Win32::{Foundation::*, UI::WindowsAndMessaging::*}};

pub const CLASS: PCWSTR = w!("JarvisTop");
pub fn show_msg() -> u32 { static M: std::sync::OnceLock<u32> = std::sync::OnceLock::new(); *M.get_or_init(|| unsafe { RegisterWindowMessageW(w!("JarvisTop.show")) }) }
fn file() -> std::path::PathBuf { conf().data.join("app").join("top.json") }
/// What top.rs last wrote down: which shortcut works, and what is wrong with it.
pub fn read() -> Value { std::fs::read_to_string(file()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null) }
pub fn write(v: &Value) { let tmp = file().with_extension("top.tmp"); if let Err(e) = std::fs::write(&tmp, v.to_string()).and_then(|_| std::fs::rename(&tmp, file())) { log(&format!("top.json: {e}")) } }

/// Pauses between two starts, in seconds. Never given up.
const PAUSES: [u64; 6] = [1, 5, 20, 60, 300, 900];
#[derive(Default)]
struct Now { kid: Option<Child>, over: bool }
#[derive(Clone, Default)]
pub struct Side(Arc<Mutex<Now>>);
impl Side {
    pub fn start() -> Side {
        let s = Side::default(); let me = s.clone();
        thread::spawn(move || { let mut n = 0usize; loop {
            let born = Instant::now(); { let mut g = me.0.lock().unwrap(); if g.over { return } match Command::new(conf::exe()).args(["--top", &std::process::id().to_string()]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() { Ok(k) => g.kid = Some(k), Err(e) => log(&format!("the bar did not start: {e}")) } }
            let (mut looks, mut silent) = (0u32, 0u32); let code = loop { thread::sleep(Duration::from_millis(400)); looks += 1; if looks % 25 == 0 { silent = if me.alive() { 0 } else { silent + 1 }; if silent >= 3 { log("the bar does not answer any more, so it is ended"); if let Some(k) = me.0.lock().unwrap().kid.as_mut() { let _ = k.kill(); } } } let mut g = me.0.lock().unwrap(); if g.over { return } match g.kid.as_mut().map(|k| k.try_wait()) { Some(Ok(None)) => {} Some(Ok(Some(c))) => { g.kid = None; break c.code().unwrap_or(-1) } _ => { g.kid = None; break -1 } } };
            if born.elapsed() > Duration::from_secs(600) { n = 0 } let wait = PAUSES[n.min(PAUSES.len() - 1)]; n += 1; log(&format!("the bar and the glass display ended (code {code}), next start in {wait} s")); let t = Instant::now();
            while t.elapsed() < Duration::from_secs(wait) { thread::sleep(Duration::from_millis(300)); if me.0.lock().unwrap().over { return } }
        } }); s
    }
    /// It holds nothing that needs saving, so it is simply ended: that never waits.
    pub fn stop(&self) { let mut g = self.0.lock().unwrap(); g.over = true; if let Some(mut k) = g.kid.take() { let _ = k.kill(); let _ = k.wait(); } }
    /// The window of our own second process, and its number.
    fn window(&self) -> Option<(HWND, u32)> { unsafe {
        let pid = self.0.lock().unwrap().kid.as_ref().map(|k| k.id())?; let mut h = None;
        loop { h = FindWindowExW(None, h, CLASS, None).ok().filter(|h| !h.is_invalid()); let w = h?; let mut p = 0; GetWindowThreadProcessId(w, Some(&mut p)); if p == pid { return Some((w, pid)) } }
    } }
    /// Does it still take messages? Asked every 10 seconds; the lock is not held while we wait.
    fn alive(&self) -> bool { self.window().is_some_and(|(w, _)| unsafe { SendMessageTimeoutW(w, WM_NULL, WPARAM(0), LPARAM(0), SMTO_NORMAL, 4000, None).0 != 0 }) }
    /// Opens the bar. False: it is not running right now.
    pub fn show(&self) -> bool { self.window().is_some_and(|(w, pid)| unsafe { let _ = AllowSetForegroundWindow(pid); PostMessageW(Some(w), show_msg(), WPARAM(1), LPARAM(0)).is_ok() }) }
}
/// From top.rs: ask the program with the window. 1 = open it, 4 = say what is wrong with the shortcut, 5 = put it away.
/// Nothing in here waits. It must come before the bar goes away: only the program in front may hand over the front.
pub fn main_window(what: usize) { unsafe { if let Some(w) = crate::other() { let mut pid = 0; GetWindowThreadProcessId(w, Some(&mut pid)); let _ = AllowSetForegroundWindow(pid); let _ = PostMessageW(Some(w), ui::ask_msg(), WPARAM(what), LPARAM(0)); } } }
