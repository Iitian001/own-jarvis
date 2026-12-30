//! jarvis-hands: one small process that Node starts once and talks to in JSON lines over stdin and stdout.
//! It opens no port, writes no file and starts no other process except what "open" is asked for.
#![windows_subsystem = "windows"]
#![allow(clippy::missing_safety_doc)]
mod approve; mod cap; mod clip; mod eyes; mod guard; mod hands; mod hooks; mod input; mod keys; mod overlay; mod routes; mod state; mod sure; mod tickets; mod typed; mod wake; mod win;
use serde_json::{json, Value};
use state::*;
use std::sync::atomic::Ordering::*;
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::time::Duration;
use windows::Win32::UI::HiDpi::*;

fn answer(m: &Value, t: u64, mut v: Value) { v["id"] = m["id"].clone(); v["us"] = json!(now_us() - t); send(v) }
/// One thread per kind of work, so a slow window never holds up a click, a pause or a volume change.
fn lane(f: impl FnOnce() -> Box<dyn FnMut(&Value) -> Value> + Send + 'static) -> Sender<(Value, u64)> {
    let (tx, rx) = channel::<(Value, u64)>();
    std::thread::spawn(move || { eyes::mta(); let mut f = f(); loop { match rx.recv_timeout(Duration::from_secs(10)) { Ok((m, t)) => { let v = f(&m); answer(&m, t, v) } Err(RecvTimeoutError::Timeout) => { f(&json!({"op":"idle"})); } Err(_) => return } } });
    tx
}
fn wrap(r: Result<Value, String>) -> Value { match r { Ok(v) if v.is_object() => v, Ok(v) => json!({"value":v}), Err(e) => json!({"err":e}) } }

fn main() {
    now_us(); let a: Vec<String> = std::env::args().collect();
    if let Some(k) = a.iter().position(|x| x == "--watch") { let n = |i: usize| a.get(k + i).and_then(|x| x.parse::<u64>().ok()).unwrap_or(0); unsafe { let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); } guard::run(n(1) as u32, n(2) as u32, n(3) as usize) }
    start_writer(); guard::open_flag(); guard::stay_awake(false);
    std::panic::set_hook(Box::new(|i| { input::release_all(); event(json!({"ev":"error","where":"panic","msg":i.to_string(),"at":i.location().map(|l| format!("{}:{}", l.file().rsplit(['/', '\\']).next().unwrap_or(""), l.line()))}));
        std::thread::sleep(Duration::from_millis(30)); std::process::exit(101) })); // a dead thread would leave its questions unanswered for ever; the server starts us again
    let v2 = unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2).is_ok() };
    let seed = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.subsec_nanos()).unwrap_or(1) ^ std::process::id().rotate_left(16);
    TAG.store((seed | 1) as usize & 0x7FFF_FFFF, SeqCst);
    hooks::start(); hooks::events(); guard::listen(); overlay::start(); eyes::start(); { let t = now_ms(); while (hooks::HOOK_TID.load(SeqCst) == 0 || guard::EAR.load(SeqCst) == 0) && now_ms() - t < 2000 { std::thread::sleep(Duration::from_millis(1)) } }
    std::thread::spawn(|| loop { wait_halt(); std::thread::sleep(Duration::from_millis(25)); if input::holding() { input::release_all() } wait_unhalt() });
    let u = || eyes::new_uia();
    let hands = lane(move || { let u = u(); Box::new(move |m| match (&u, m["op"].as_str()) { (_, Some("idle")) => Value::Null, (Ok(u), _) => hands::run(u, m), (Err(e), _) => json!({"err":e.to_string()}) }) });
    let look = lane(move || { let u = u(); Box::new(move |m| { let Ok(u) = &u else { return json!({"err":"uia"}) }; match m["op"].as_str().unwrap_or("") {
        "at" => { let (x, y) = (m["x"].as_i64().unwrap_or(0) as i32, m["y"].as_i64().unwrap_or(0) as i32); json!({"line":eyes::at(u, x, y).as_ref().map(eyes::line),"hwnd":win::at(x, y)}) }
        "fact" => hands::fact(u, m), "facts" => hands::facts(u, m), "ticket" => hands::ticket(m),
        // "of" is the control. "id" is the number of the question itself.
        "text" => eyes::find(&{ let mut q = m.clone(); q["id"] = m["of"].clone(); q }).map(|(i, _)| match eyes::read(u, &i, m["max"].as_i64().unwrap_or(20000) as i32) { Some(t) => { let none = t.is_empty() && eyes::nothing(&i); json!({"text":t,"empty":none}) }, None => json!({"err":"unreadable"}) }).unwrap_or(json!({"err":"not_found"})),
        "read" => { let h = m["hwnd"].as_i64().unwrap_or(0) as isize; let b = eyes::build(u, h); json!({"title":b.title,"app":b.app,"build_ms":b.build_us as f64/1000.0,"lines":b.items.iter().map(eyes::line).collect::<Vec<_>>(),"err":b.err}) }
        _ => Value::Null } }) });
    let shots = lane(|| { let mut c = cap::Cap::new(); Box::new(move |m| match m["op"].as_str() { Some("shot") => c.shot(m), Some("settle") => c.settle(m["quiet"].as_u64().unwrap_or(60), m["ms"].as_u64().unwrap_or(1500)), _ => { c.idle(); Value::Null } }) });
    let route = lane(|| { routes::index(); Box::new(|m| match m["op"].as_str().unwrap_or("") {
        "apps" => { if m["refresh"] == true { routes::index(); } json!({"apps":routes::apps(m["q"].as_str().unwrap_or(""))}) }
        "volume" => wrap(routes::volume(m)), "media" => wrap(routes::media(m["cmd"].as_str().unwrap_or("info"))),
        // Office can do anything at all, so: only for the task that is running, and one yes for one call.
        "com" => { let p = m["path"].as_array().cloned().unwrap_or_default(); let show = json!({"act":"com","progid":m["progid"],"path":p,"running":m["running"] == true}); if m["dry"] != true { if !TASK.load(SeqCst) || m["task"].as_u64() != Some(TASK_NO.load(SeqCst)) { return json!({"err":"old_task"}) } if halted() { return json!({"err":halt_reason()}) } if !watched() { return json!({"err":"no_watcher"}) } }
            if let Err(x) = hands::need(m, m["dry"] == true, &show, "", Some("controls a program directly"), None) { return x } tickets::ACTS.fetch_add(1, SeqCst); wrap(routes::com(m["progid"].as_str().unwrap_or(""), m["running"] == true, &p)) }
        _ => Value::Null }) });
    send(json!({"ev":"ready","version":env!("CARGO_PKG_VERSION"),"pid":std::process::id(),"hook":hook_ok(),"tid":guard::EAR.load(SeqCst),"tag":TAG.load(SeqCst),"dpi_v2":v2,"admin":win::integrity(None).unwrap_or(0) >= 0x3000,"monitors":win::monitors(),"start_ms":now_us() as f64/1000.0}));
    if std::env::args().any(|a| a == "--recover") { input::recover(); }

    let mut l = String::new(); let mut i = std::io::stdin().lock();
    loop {
        use std::io::BufRead; l.clear();
        match i.read_line(&mut l) { Ok(0) | Err(_) => break, _ => {} }
        let t = now_us(); let Ok(m) = serde_json::from_str::<Value>(&l) else { send(json!({"err":"bad_json"})); continue };
        match m["op"].as_str().unwrap_or("") {
            // answered here at once, never queued behind anything
            "ping" => answer(&m, t, json!({"ok":true})),
            "pause" => { pause("asked"); answer(&m, t, json!({"ok":true})) }
            "stop" => { stop("asked"); answer(&m, t, json!({"ok":true})) }
            "resume" => { let ok = !STOPPED.load(SeqCst); if ok { PAUSED.store(false, SeqCst); PAUSE_ASKED.store(false, SeqCst) } answer(&m, t, json!({"ok":ok})) }
            "task" => { let on = m["on"] == true; let no = m["task"].as_u64().unwrap_or(0);
                // A task that was stopped or replaced can never be switched on again.
                if on && no <= TASK_NO.load(SeqCst) { answer(&m, t, json!({"err":"old_task"})); continue }
                if on { TASK_NO.store(no, SeqCst); wake(); STOPPED.store(false, SeqCst) } tickets::forget(); PAUSED.store(false, SeqCst); PAUSE_ASKED.store(false, SeqCst); TASK.store(on, SeqCst); if !on { overlay::cmd(overlay::Cmd::Hide) } answer(&m, t, json!({"ok":true})) }
            "watch" => { let on = m["on"] == true; WATCH.store(on, SeqCst); eyes::kick(); answer(&m, t, json!({"ok":true})) }
            "list" => { let v = if m["items"] == true { eyes::items(m["max"].as_u64().unwrap_or(400) as usize) } else { eyes::list(m["since"].as_u64().unwrap_or(0), m["max"].as_u64().unwrap_or(400) as usize) }; answer(&m, t, v) }
            "windows" => answer(&m, t, win::list()),
            "monitors" => answer(&m, t, json!({"monitors":win::monitors()})),
            "config" => { guard::config(&m); if let Some(x) = m["ticket_ms"].as_u64() { tickets::LIFE.fetch_min(x, SeqCst); } if let Some(x) = m["overlay"].as_bool() { overlay::ON.store(x, SeqCst) } answer(&m, t, json!({"ok":true})) }
            "arm" => { let s = |k: &str| m[k].as_str().filter(|s| !s.is_empty() && s.len() <= 200).map(String::from); // without its id and digest nothing can be answered
                let q = if m["on"] == true { s("q").zip(s("digest")).map(|(id, digest)| approve::Question { id, digest }) } else { None }; let q = q.filter(|_| hook_ok()); /* deaf: then the glass display or the page has to do it */ let armed = q.is_some(); approve::arm(q); answer(&m, t, json!({"ok":true,"armed":armed})) }
            "status" => { let (age, gap) = beats(m["fresh"] == true); answer(&m, t, json!({"beat":age,"gap":gap,"paused":PAUSED.load(SeqCst),"stopped":STOPPED.load(SeqCst),"asked":PAUSE_ASKED.load(SeqCst),"task":TASK_NO.load(SeqCst),"acting":ACTING.load(SeqCst),"hook":hook_ok(),"watched":watched(),"own":OWN_SEEN.load(SeqCst),"owner":OWNER_SEEN.load(SeqCst),"foreign":FOREIGN_SEEN.load(SeqCst),"uia_events":eyes::UIA_EVENTS.load(SeqCst),"desktop_ok":win::normal_desktop(),"cursor":input::cursor(),"overlay":[overlay::HW[0].load(SeqCst),overlay::HW[1].load(SeqCst)]})) }
            "box" => { let n = |k: usize| m["rect"][k].as_i64().unwrap_or(0) as i32; overlay::cmd(if m["rect"].is_array() { overlay::Cmd::Box(windows::Win32::Foundation::RECT { left: n(0), top: n(1), right: n(0) + n(2), bottom: n(1) + n(3) }) } else { overlay::Cmd::Hide }); answer(&m, t, json!({"ok":true})) }
            "do" => { let _ = hands.send((m, t)); }
            "at" | "text" | "read" | "fact" | "facts" | "ticket" => { let _ = look.send((m, t)); }
            "shot" | "settle" => { let _ = shots.send((m, t)); }
            "apps" | "volume" | "media" | "com" => { let _ = route.send((m, t)); }
            _ => answer(&m, t, json!({"err":"unknown_op"})),
        }
    }
    stop("node left"); std::thread::sleep(Duration::from_millis(5)); input::release_all(); std::process::exit(0)
}
