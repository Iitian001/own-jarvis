//! Keeps the server running: starts scripts/start.mjs without a window, writes down what it says, checks that it answers, and starts it again after a crash, a hang or a sleep.
//! The server ends by itself when our end of its input closes, so nothing stays behind even when this program is ended the hard way.
use crate::{conf::{self, conf, log}, net::{self, Run}};
use std::{collections::HashMap, ffi::c_void, io::{BufRead, BufReader}, os::windows::{io::AsRawHandle, process::CommandExt}, process::{Child, Command, Stdio}, sync::{mpsc::{self, Receiver, RecvTimeoutError, Sender}, Arc, Mutex}, thread, time::{Duration, Instant, SystemTime}};
use windows::Win32::{Foundation::*, System::{Diagnostics::ToolHelp::*, JobObjects::*, Threading::*}};

#[derive(Clone, PartialEq, Debug)]
pub enum Phase { Starting, Ready(Run), /** what went wrong, when it is tried again, how often in a row */ Trouble(String, Instant, u32), Gone }
pub enum Cmd { Quit, /** Windows is shutting down: only seconds are left */ Bye, Restart, Previous, Hard, Wake }
#[derive(Clone)]
pub struct Keeper { tx: Sender<Cmd>, pub phase: Arc<Mutex<Phase>>, session: Arc<Mutex<String>> }

/// Pauses between two starts, in seconds.
const PAUSES: [u64; 8] = [1, 2, 5, 15, 30, 60, 120, 300];
/// So long without trouble, and the count starts again.
const CALM: Duration = Duration::from_secs(600);
/// The first start builds the page; a new version can need a minute and a half more. After this it hangs.
const PATIENCE: Duration = Duration::from_secs(600);
const MISSES: u32 = 4;
/// A server that still works, or a computer that is busy with something else, gets this many usual pauses, 3 or 7 minutes: a long piece of work, a game, or drawing without a graphics chip is not a hang. After that it is ended all the same.
const BUSY: u32 = 12;
const BUSY_LONG: u32 = 28;

impl Keeper {
    /// `tell` is called on every change, from another thread.
    pub fn start(tell: impl Fn() + Send + 'static) -> Keeper {
        let (tx, rx) = mpsc::channel(); let k = Keeper { tx, phase: Arc::new(Mutex::new(Phase::Starting)), session: Default::default() }; let phase = k.phase.clone();
        thread::spawn(move || { let mut w = Work { rx, set: Box::new(move |p| { let mut g = phase.lock().unwrap(); if *g != p { *g = p; drop(g); tell() } }) }; w.run(); (w.set)(Phase::Gone) }); k
    }
    pub fn send(&self, c: Cmd) { let _ = self.tx.send(c); }
    pub fn now(&self) -> Phase { self.phase.lock().unwrap().clone() }
    /// Ends every running task. When the server does not even answer to that, it is ended and started again: stop means stop.
    pub fn stop_all(&self, said: impl FnOnce(&'static str) + Send + 'static) {
        let k = self.clone(); thread::spawn(move || { let ok = net::run_file().is_some_and(|r| net::stop_all(&r, &mut k.session.lock().unwrap()));
            log(if ok { "stop everything: done" } else { "stop everything: no answer, so the server is ended" }); if ok { said("Stopped. Nothing is running.") } else { k.send(Cmd::Hard); said("Jarvis did not answer, so I am ending it. It starts again by itself.") } });
    }
}

enum Why { Quit, Bye, Again, Fail(String) }
struct Kid { p: Child, job: HANDLE, last: Arc<Mutex<Vec<String>>> }
struct Work { rx: Receiver<Cmd>, set: Box<dyn Fn(Phase) + Send> }
impl Work {
    fn run(&mut self) {
        let (mut tries, mut extra) = (0u32, None);
        loop {
            let other = net::run_file().filter(net::answers); let born = Instant::now();
            let mut kid = if let Some(r) = &other { log(&format!("a Jarvis is already running (process {}), so its page is used", r.pid)); None } else { (self.set)(Phase::Starting); match spawn(extra.take()) { Ok(k) => { log(&format!("server started, process {}", k.p.id())); Some(k) } Err(e) => { log(&format!("node did not start: {e}")); None } } };
            let why = if other.is_none() && kid.is_none() { Why::Fail("Node.js could not be started.".into()) } else { self.watch(&mut kid, &mut extra) };
            let tail = kid.as_ref().map(|k| k.last.clone()); if let Some(k) = kid { end(k, if matches!(why, Why::Bye) { 4 } else { 17 }) }
            match why {
                Why::Quit | Why::Bye => return,
                Why::Again => { tries = 0; continue }
                Why::Fail(w) if other.is_some() => { log(&w); thread::sleep(Duration::from_millis(300)) } // now it is our turn
                Why::Fail(w) => {
                    if born.elapsed() > CALM { tries = 0 } let wait = PAUSES[(tries as usize).min(PAUSES.len() - 1)]; tries += 1;
                    let said = tail.and_then(|t| reason(&t.lock().unwrap())); let text = said.map(|s| format!("{w} It said: {s}")).unwrap_or(w); log(&format!("{text} Next start in {wait} s (number {tries})."));
                    let until = Instant::now() + Duration::from_secs(wait); (self.set)(Phase::Trouble(text, until, tries));
                    while let Some(left) = until.checked_duration_since(Instant::now()) { match self.rx.recv_timeout(left) { Ok(Cmd::Quit | Cmd::Bye) | Err(RecvTimeoutError::Disconnected) => return, Ok(Cmd::Restart) => { tries = 0; break } Ok(Cmd::Previous) => { tries = 0; extra = Some("--previous"); break } Ok(Cmd::Wake | Cmd::Hard) => break, Err(RecvTimeoutError::Timeout) => break } }
                }
            }
        }
    }
    /// Until it ends, hangs or the owner wants something else.
    fn watch(&mut self, kid: &mut Option<Kid>, extra: &mut Option<&'static str>) -> Why {
        let every = Duration::from_millis(std::env::var("JARVIS_APP_PING_MS").ok().and_then(|v| v.parse().ok()).unwrap_or(15_000)); let me = kid.as_ref().map(|k| k.p.id());
        let (mut misses, mut next, mut seen, mut ready, mut absent) = (0, Instant::now(), SystemTime::now(), false, Instant::now()); let (mut load, mut working, mut lifted) = (None::<Load>, 0u32, 0u32);
        loop {
            match self.rx.recv_timeout(Duration::from_millis(if ready { 500 } else { 150 })) {
                Ok(Cmd::Quit) | Err(RecvTimeoutError::Disconnected) => return Why::Quit, Ok(Cmd::Bye) => return Why::Bye, Ok(Cmd::Restart) => { log("restart, asked by the owner"); return Why::Again } Ok(Cmd::Previous) => { *extra = Some("--previous"); return Why::Again }
                Ok(Cmd::Hard) => { match kid { Some(k) => { kill(k); let _ = k.p.wait(); } /* started in a terminal: only the process that really holds the port */ None => if let Some(r) = net::run_file().filter(net::ours) { stop(r.pid) } } return Why::Again } Ok(Cmd::Wake) => { misses = 0; next = Instant::now() } Err(RecvTimeoutError::Timeout) => {}
            }
            // This thread did not run for a while: the laptop slept. The server gets a fresh chance, and is looked at now.
            let now = SystemTime::now(); let gap = now.duration_since(seen).unwrap_or_default(); seen = now; if gap > Duration::from_secs(20) { log(&format!("back after {} s without running", gap.as_secs())); misses = 0; absent = Instant::now(); next = absent }
            if let Some(k) = kid { if let Ok(Some(c)) = k.p.try_wait() { return Why::Fail(format!("Jarvis stopped by itself ({}).", c.code().map(|c| format!("code {c}")).unwrap_or("ended by Windows".into()))) } }
            if Instant::now() < next { continue }
            match net::run_file().filter(|r| me.is_none() || Some(r.starter) == me) {
                Some(r) if net::answers(&r) => { if !ready || misses > 0 { log(&format!("answers on port {}, process {}", r.port, r.pid)) } ready = true; misses = 0; absent = Instant::now(); load = Load::now(r.pid); if me.is_some() && lifted != r.pid { lifted = r.pid; lift(r.pid) } (self.set)(Phase::Ready(r)); next = Instant::now() + every }
                None if me.is_none() => return Why::Fail("The other Jarvis was closed.".into()),
                Some(r) if ready || me.is_none() => {
                    if misses == 0 { working = 0 } misses += 1; let new = Load::now(r.pid); let (all, own) = match (&load, &new) { (Some(a), Some(b)) => a.until(b), _ => (0., 0.) }; load = new;
                    // `all`: how busy the whole computer was since the last look. `own`: how much of one core the server used itself.
                    if all > 0.85 || own > 0.02 { working += 1 } let quiet = absent.elapsed(); let time = if working * 2 < misses { Duration::ZERO } else if all > 0.85 { every * BUSY_LONG } else { every * BUSY };
                    log(&format!("no answer ({misses}), {} s, computer {}% busy, server {}% of a core", quiet.as_secs(), (all * 100.) as u32, (own * 100.) as u32));
                    if misses >= MISSES && quiet >= time { return Why::Fail("Jarvis stopped answering.".into()) } next = Instant::now() + every.min(Duration::from_secs(5)) }
                // Nothing written yet, or it changes to another version right now.
                _ => { if ready { ready = false; absent = Instant::now(); (self.set)(Phase::Starting) } if absent.elapsed() > PATIENCE { return Why::Fail("Jarvis did not start in ten minutes.".into()) } next = Instant::now() + Duration::from_millis(250) }
            }
        }
    }
}

fn spawn(extra: Option<&str>) -> std::io::Result<Kid> {
    let c = conf(); let mut p = Command::new(&c.node).arg(c.root.join("scripts").join("start.mjs")).args(extra).current_dir(&c.root).env("JARVIS_APP", "1").env("JARVIS_NO_BROWSER", "1").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).creation_flags(CREATE_NO_WINDOW.0).spawn()?;
    // The job only remembers which processes belong to the server. It has no limits: programs the owner opened through Jarvis stay open.
    let job = unsafe { CreateJobObjectW(None, None).unwrap_or_default() }; unsafe { if let Err(e) = AssignProcessToJobObject(job, HANDLE(p.as_raw_handle())) { log(&format!("job: {e}")) } }
    let last = Arc::new(Mutex::new(Vec::new())); listen(p.stdout.take().unwrap(), None); listen(p.stderr.take().unwrap(), Some(last.clone())); Ok(Kid { p, job, last })
}
fn listen(from: impl std::io::Read + Send + 'static, keep: Option<Arc<Mutex<Vec<String>>>>) {
    thread::spawn(move || { let mut r = BufReader::new(from); let mut b = Vec::new(); loop { b.clear(); match std::io::Read::take(&mut r, 16 << 10).read_until(b'\n', &mut b) { Ok(0) | Err(_) => return, _ => {} } let t = String::from_utf8_lossy(&b).into_owned(); if t.trim().is_empty() { continue } conf::write(&if t.ends_with('\n') { t.clone() } else { t.clone() + "\n" }); if let Some(k) = &keep { let mut k = k.lock().unwrap(); k.push(t.trim().to_string()); if k.len() > 40 { k.remove(0); } } } });
}
/// The line of its last words that says most.
fn reason(l: &[String]) -> Option<String> { l.iter().rev().find(|l| !l.starts_with("at ") && ["error", "cannot", "not ", "fail", "needs", "first"].iter().any(|w| l.to_lowercase().contains(w))).map(|l| l.chars().take(220).collect()) }

/// Closing its input is the sign to put everything away and leave. What is still there after `secs` is ended, but only our own programs: Node and the screen helper.
fn end(mut k: Kid, secs: u64) {
    drop(k.p.stdin.take()); let t = Instant::now(); while t.elapsed() < Duration::from_secs(secs) && !(matches!(k.p.try_wait(), Ok(Some(_))) && left(&k).is_empty()) { thread::sleep(Duration::from_millis(50)) }
    let n = left(&k).len(); if n > 0 { log(&format!("{n} processes did not leave, so they are ended")) } kill(&mut k); let _ = k.p.wait(); log(&format!("server ended in {} ms", t.elapsed().as_millis())); unsafe { let _ = CloseHandle(k.job); }
}
fn kill(k: &mut Kid) { for _ in 0..3 { let l = left(k); if l.is_empty() { break } for p in l { stop(p) } thread::sleep(Duration::from_millis(100)) } }
fn stop(p: u32) { unsafe { if let Ok(h) = OpenProcess(PROCESS_TERMINATE, false, p) { let _ = TerminateProcess(h, 1); let _ = CloseHandle(h); } } }
/// Our processes that still run. The owner can have the same Node: one that was started by a program he opened through Jarvis (his editor) is his.
fn left(k: &Kid) -> Vec<u32> { unsafe {
    #[repr(C)] struct List { all: u32, n: u32, ids: [usize; 512] } let mut l = List { all: 0, n: 0, ids: [0; 512] };
    if QueryInformationJobObject(Some(k.job), JobObjectBasicProcessIdList, &mut l as *mut _ as *mut c_void, size_of::<List>() as u32, None).is_err() && l.n == 0 { return vec![] }
    let ids: Vec<u32> = l.ids[..(l.n as usize).min(512)].iter().map(|&p| p as u32).collect(); let v: Vec<u32> = ids.iter().copied().filter(|&p| mine(p)).collect(); if v.is_empty() { return v } let all = parents();
    v.into_iter().filter(|p| { let mut q = *p; for _ in 0..64 { let Some((up, _)) = all.get(&q) else { break }; if !ids.contains(up) { break } let Some((_, n)) = all.get(up) else { break }; if !["node.exe", "jarvis-hands.exe", "cmd.exe", "conhost.exe"].contains(&n.as_str()) && !mine(*up) { return false } q = *up } true }).collect()
} }
/// Every process: who started it, and its file name in small letters.
fn parents() -> HashMap<u32, (u32, String)> { unsafe {
    let mut m = HashMap::new(); let Ok(s) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return m }; let mut e = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() }; let mut ok = Process32FirstW(s, &mut e).is_ok();
    while ok { let n = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(260); m.insert(e.th32ProcessID, (e.th32ParentProcessID, String::from_utf16_lossy(&e.szExeFile[..n]).to_lowercase())); ok = Process32NextW(s, &mut e).is_ok() } let _ = CloseHandle(s); m
} }
/// Drawing or a game must not starve the server: it needs little, but it needs it soon. What it starts keeps the usual place.
fn lift(pid: u32) { unsafe { if let Ok(h) = OpenProcess(PROCESS_SET_INFORMATION, false, pid) { if let Err(e) = SetPriorityClass(h, ABOVE_NORMAL_PRIORITY_CLASS) { log(&format!("priority: {e}")) } let _ = CloseHandle(h); } } }
/// Processor time so far, in units of 100 nanoseconds: idle and in all on every core, and of one process.
struct Load { at: Instant, idle: u64, all: u64, own: u64 }
impl Load {
    fn now(pid: u32) -> Option<Load> { unsafe {
        let n = |f: FILETIME| (f.dwHighDateTime as u64) << 32 | f.dwLowDateTime as u64; let (mut i, mut k, mut u, mut z) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default()); GetSystemTimes(Some(&mut i), Some(&mut k), Some(&mut u)).ok()?; let (idle, all) = (n(i), n(k) + n(u)); // the kernel's time holds the idle time
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?; let ok = GetProcessTimes(h, &mut z, &mut i, &mut k, &mut u).is_ok(); let _ = CloseHandle(h); ok.then(|| Load { at: Instant::now(), idle, all, own: n(k) + n(u) })
    } }
    fn until(&self, b: &Load) -> (f64, f64) { let all = b.all.saturating_sub(self.all).max(1) as f64; (1. - (b.idle.saturating_sub(self.idle) as f64 / all).min(1.), b.own.saturating_sub(self.own) as f64 / (b.at.duration_since(self.at).as_secs_f64() * 1e7).max(1.)) }
}
fn mine(pid: u32) -> bool { let f = path_of(pid).to_lowercase(); f == conf().node.to_string_lossy().to_lowercase() || f.ends_with("\\jarvis-hands.exe") }
pub fn path_of(pid: u32) -> String { unsafe {
    let Ok(h) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return String::new() }; let mut b = [0u16; 1024]; let mut n = 1024; let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, windows::core::PWSTR(b.as_mut_ptr()), &mut n).is_ok(); let _ = CloseHandle(h);
    if ok { String::from_utf16_lossy(&b[..n as usize]) } else { String::new() }
} }
