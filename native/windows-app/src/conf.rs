//! Where things are: Jarvis's folder and Node (written by "npm run app"), the owner's data folder, the few switches of the tray menu, and the log.
use serde_json::{json, Value};
use std::{env, fs, io::Write, path::{Path, PathBuf}, sync::{Mutex, OnceLock}};

pub struct Conf { /** the owner's download */ pub root: PathBuf, pub node: PathBuf, pub data: PathBuf }
static CONF: OnceLock<Conf> = OnceLock::new();
pub fn conf() -> &'static Conf { CONF.get().expect("conf") }
pub fn exe() -> PathBuf { env::current_exe().unwrap_or_default() }

/// Error = one plain sentence for the owner.
pub fn load() -> Result<(), String> {
    let here = exe().parent().map(Path::to_path_buf).unwrap_or_default();
    let j: Value = fs::read_to_string(here.join("app.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(Value::Null);
    // What was set for "npm run app" (another data folder or port) also counts when Windows starts the app.
    if let Some(o) = j["env"].as_object() { for (k, v) in o { if let (true, None, Some(v)) = (k.starts_with("JARVIS_"), env::var_os(k), v.as_str()) { env::set_var(k, v) } } }
    let data = match env::var_os("JARVIS_DATA").filter(|v| !v.is_empty()) { Some(d) => std::path::absolute(d).unwrap_or_default(), None => PathBuf::from(env::var_os("LOCALAPPDATA").ok_or("Windows did not say where my data belongs.")?).join("Jarvis") };
    // Straight from the download (native\bin) it works too.
    let root = j["root"].as_str().map(PathBuf::from).or_else(|| here.ancestors().nth(2).map(Path::to_path_buf)).unwrap_or_default();
    let node = j["node"].as_str().map(PathBuf::from).filter(|p| p.exists()).or_else(find_node);
    let _ = fs::create_dir_all(data.join("logs")); let _ = fs::create_dir_all(data.join("app"));
    let start = root.join("scripts").join("start.mjs").exists(); let _ = CONF.set(Conf { root: root.clone(), node: node.clone().unwrap_or_default(), data });
    if !start { return Err(format!("I cannot find the Jarvis folder. It was here: {}\n\nIf you moved it, open a terminal in the new folder and run: npm run app", root.display())) }
    if node.is_none() { return Err("I need Node.js, and it is not on this computer any more. Get it from https://nodejs.org, then start Jarvis again.".into()) } Ok(())
}
fn find_node() -> Option<PathBuf> {
    let mut v: Vec<PathBuf> = env::var_os("PATH").map(|p| env::split_paths(&p).collect()).unwrap_or_default(); if let Some(p) = env::var_os("ProgramFiles") { v.push(PathBuf::from(p).join("nodejs")) }
    v.into_iter().filter(|p| p.is_absolute()).map(|p| p.join("node.exe")).find(|p| p.exists())
}
/// Tells two copies with different data folders apart.
pub fn tag() -> String { let mut h = 0xcbf29ce484222325u64; for b in conf().data.to_string_lossy().to_lowercase().bytes() { h = (h ^ b as u64).wrapping_mul(0x100000001b3) } format!("{h:016x}") }

fn file() -> PathBuf { conf().data.join("app").join("settings.json") }
/// Everything in the file. None = there is no file yet. Not readable (a virus scanner holds it) is an error, and is never taken for "new here".
fn all() -> std::io::Result<Option<Value>> {
    let mut n = 0; loop { match fs::read_to_string(file()) { Ok(t) => return Ok(Some(serde_json::from_str(&t).ok().filter(Value::is_object).unwrap_or_else(|| json!({"started": true, "told": true, "closed": true})))), Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None), Err(e) if e.kind() == std::io::ErrorKind::InvalidData => return Ok(Some(json!({"started": true, "told": true, "closed": true}))), Err(e) if n >= 10 => return Err(e), Err(_) => { n += 1; std::thread::sleep(std::time::Duration::from_millis(50)) } } }
}
/// The very first start: nothing was ever written down. A damaged file is not that, or "Start with Windows" would come back by itself.
pub fn first() -> bool { matches!(all(), Ok(None)) }
pub fn get(k: &str) -> Value { all().ok().flatten().map(|v| v[k].clone()).unwrap_or(Value::Null) }
pub fn is(k: &str) -> bool { get(k) == json!(true) }
pub fn put(k: &str, v: Value) -> bool {
    let tmp = file().with_extension("tmp"); let r = all().and_then(|a| { let mut a = a.unwrap_or(json!({})); a[k] = v; let mut f = fs::File::create(&tmp)?; f.write_all(a.to_string().as_bytes())?; f.sync_all()?; drop(f); fs::rename(&tmp, file()) });
    if let Err(e) = &r { log(&format!("settings not saved: {e}")) } r.is_ok()
}

/// Two files of this size at most: app.log and app.log.old.
const MAX: u64 = 2 << 20;
/// The bar and the glass display run in a process of their own (top.rs) and write into their own file.
pub static SIDE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
static LOG: Mutex<Option<(fs::File, u64)>> = Mutex::new(None);
pub fn log(line: &str) { write(&format!("{} app: {line}\n", stamp())) }
pub fn write(text: &str) {
    let text = hide(text); let mut g = LOG.lock().unwrap_or_else(|e| e.into_inner()); let p = conf().data.join("logs").join(if SIDE.load(std::sync::atomic::Ordering::Relaxed) { "bar.log" } else { "app.log" });
    if g.as_ref().is_some_and(|x| x.1 > MAX) { *g = None; let _ = fs::rename(&p, p.with_extension("log.old")); }
    if g.is_none() { if let Ok(f) = fs::OpenOptions::new().create(true).append(true).open(&p) { let n = f.metadata().map(|m| m.len()).unwrap_or(0); *g = Some((f, n)) } }
    if let Some((f, n)) = g.as_mut() { let _ = f.write_all(text.as_bytes()); *n += text.len() as u64; }
}
/// A sign-in link never goes into a file.
fn hide(t: &str) -> String { let mut out = String::new(); let mut rest = t; while let Some(i) = rest.find("ticket=") { out.push_str(&rest[..i + 7]); out.push_str("..."); rest = rest[i + 7..].trim_start_matches(|c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_'); } out + rest }
fn stamp() -> String { let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() }; format!("{:04}-{:02}-{:02} {:02}:{:02}:{:02}", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond) }
