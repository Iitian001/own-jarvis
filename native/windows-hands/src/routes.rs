//! Ways to get things done without clicking.
use serde_json::{json, Value};
use std::sync::{Mutex, OnceLock};
use windows::core::*;
use windows::Media::Control::*;
use windows::Win32::Foundation::*;
use windows::Win32::Media::Audio::Endpoints::*;
use windows::Win32::Media::Audio::*;
use windows::Win32::System::Com::*;
use windows::Win32::System::Variant::*;
use windows::Win32::UI::Shell::*;
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
type R<T> = std::result::Result<T, String>;
fn s<T>(r: windows::core::Result<T>) -> R<T> { r.map_err(|e| format!("{:08x} {}", e.code().0, e.message())) }

static APPS: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());
/// Everything the Start menu can start, Store apps included. Read once in the background, again on request.
pub fn index() -> usize { unsafe {
    let r: windows::core::Result<Vec<(String, String)>> = (|| {
        let f: IShellItem = SHCreateItemFromParsingName(w!("shell:AppsFolder"), None)?; let en: IEnumShellItems = f.BindToHandler(None, &BHID_EnumItems)?; let mut v = vec![];
        loop { let mut b = [None]; let mut n = 0; if en.Next(&mut b, Some(&mut n)).is_err() || n == 0 { break } if let Some(i) = b[0].take() { let g = |k| i.GetDisplayName(k).map(|p| { let s = p.to_string().unwrap_or_default(); CoTaskMemFree(Some(p.0 as _)); s }).unwrap_or_default(); v.push((g(SIGDN_NORMALDISPLAY), g(SIGDN_PARENTRELATIVEPARSING))) } }
        Ok(v) })();
    let v = r.unwrap_or_default(); let n = v.len(); *APPS.lock().unwrap() = v; n
} }
pub fn apps(q: &str) -> Value {
    let q = q.to_lowercase(); let g = APPS.lock().unwrap();
    let mut v: Vec<(i32, &(String, String))> = g.iter().filter_map(|a| { let n = a.0.to_lowercase(); let r = if n == q { 0 } else if n.starts_with(&q) { 1 } else if n.split([' ', '-']).any(|w| w.starts_with(&q)) { 2 } else if n.contains(&q) { 3 } else { return None }; Some((r * 1000 + n.len() as i32, a)) }).collect();
    v.sort_by_key(|x| x.0); json!(v.iter().take(if q.is_empty() { 2000 } else { 8 }).map(|x| json!({"name":x.1 .0,"target":format!("app:{}", x.1 .1)})).collect::<Vec<_>>())
}
const PAPERS: [&str; 24] = ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md", "csv", "jpg", "jpeg", "png", "gif", "webp", "mp4", "mp3", "wav", "mkv", "odt", "ods", "odp", "epub", "ics"];
/// May this be opened? Err: never. Ok(None): yes. Ok(Some(x)): with a ticket, and with a reason in x only after a yes from the owner.
/// `from`: "owner" or "recipe" when the server vouches for the whole address: the owner said it, or our own recipe code built it.
pub fn judge(t: &str, from: Option<&str>) -> R<Option<Option<&'static str>>> {
    let l = t.to_lowercase(); if t.is_empty() || t.trim() != t || t.chars().any(|c| c.is_control()) { return Err("bad_target".into()) }
    // Windows hands the owner's login proof to any computer named here, before anything opens.
    if l.replace('/', "\\").starts_with("\\\\") || l.starts_with("file:") { return Err("other_computer".into()) }
    if let Some(id) = t.strip_prefix("app:") { let Some(name) = APPS.lock().unwrap().iter().find(|x| x.1 == id).map(|x| x.0.clone()) else { return Err("not_in_start_menu".into()) }; return Ok(Some(removes(&name, id).then_some("removes or installs a program"))) }
    if let Some(p) = l.strip_prefix("ms-settings:") { return if p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') { Ok(None) } else { Err("bad_target".into()) } }
    if let Some(r) = l.strip_prefix("https://").or(l.strip_prefix("http://")) {
        let (host, path) = r.split_once('/').unwrap_or((r, "")); if host.is_empty() || r.contains('\\') || host.contains('@') { return Err("bad_target".into()) }
        // Room for a query or a long path is room to carry something out.
        let plain = l.starts_with("https://") && !r.contains(['?', '#']) && path.len() < 60 && host.len() <= 80;
        return Ok(if plain || matches!(from, Some("owner" | "recipe")) { None } else { Some(None) })
    }
    let b = l.as_bytes(); if b.len() > 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && matches!(b[2], b'\\' | b'/') && !l[2..].contains([':', '*', '?', '"', '<', '>', '|']) {
        let far = unsafe { windows::Win32::Storage::FileSystem::GetDriveTypeW(&HSTRING::from(&t[..2])) } == 4; let paper = l.rsplit(['\\', '/']).next().and_then(|n| n.rsplit_once('.')).is_some_and(|x| PAPERS.contains(&x.1));
        // "\\" at the end: it can only mean the folder, never a program with the same name beside it.
        let folder = l.ends_with('\\') && !l.contains('{') && std::fs::metadata(t).is_ok_and(|m| m.is_dir());
        return Ok(Some(if far { Some("opens a file on another computer") } else if paper || folder { None } else { Some("may start a program") }))
    }
    Err("bad_target".into())
}
/// Start menu entries that take a program away or put one in, by name, by file, and by where the shortcut really leads.
fn removes(name: &str, id: &str) -> bool {
    let bad = |s: &str| { let s = s.to_lowercase(); ["uninstall", "unins0", "deinstall", "desinstal", "désinstall", "disinstalla", "msiexec", "installer"].iter().any(|w| s.contains(w)) || s.split(|c: char| !c.is_alphanumeric()).any(|w| matches!(w, "remove" | "setup")) };
    if bad(name) || bad(id) { return true }
    // System.Link.TargetParsingPath. Empty for Store apps.
    const LINK: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0xb9b4b3fc_2b51_4a42_b5d8_324146afcf25), pid: 2 };
    unsafe { SHCreateItemFromParsingName::<_, _, IShellItem2>(&HSTRING::from(format!("shell:AppsFolder\\{id}")), None).and_then(|i| i.GetString(&LINK)).is_ok_and(|p| { let s = p.to_string().unwrap_or_default(); CoTaskMemFree(Some(p.0 as _)); bad(&s) }) }
}
pub fn open(t: &str) -> R<()> { unsafe {
    let f = match t.strip_prefix("app:") { Some(a) => format!("shell:AppsFolder\\{a}"), None => t.to_string() };
    crate::input::nudge(); // gives the new window the right to come to the front
    let h = HSTRING::from(f); let mut i = SHELLEXECUTEINFOW { cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32, fMask: SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC, lpFile: PCWSTR(h.as_ptr()), nShow: SW_SHOWNORMAL.0, ..Default::default() };
    s(ShellExecuteExW(&mut i))
} }
struct Vol(IAudioEndpointVolume); unsafe impl Send for Vol {} unsafe impl Sync for Vol {}
pub fn volume(m: &Value) -> R<Value> { unsafe {
    let en: IMMDeviceEnumerator = s(CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL))?; let d = s(en.GetDefaultAudioEndpoint(eRender, eMultimedia))?; let v = Vol(s(d.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None))?);
    if let Some(x) = m["set"].as_f64() { s(v.0.SetMasterVolumeLevelScalar((x / 100.0).clamp(0.0, 1.0) as f32, std::ptr::null()))? }
    if let Some(x) = m["by"].as_f64() { let c = s(v.0.GetMasterVolumeLevelScalar())?; s(v.0.SetMasterVolumeLevelScalar((c + x as f32 / 100.0).clamp(0.0, 1.0), std::ptr::null()))? }
    if let Some(x) = m["mute"].as_bool() { s(v.0.SetMute(x, std::ptr::null()))? }
    Ok(json!({"level":(s(v.0.GetMasterVolumeLevelScalar())? * 100.0).round(),"mute":s(v.0.GetMute())?.as_bool()}))
} }
static MEDIA: OnceLock<GlobalSystemMediaTransportControlsSessionManager> = OnceLock::new();
pub fn media(cmd: &str) -> R<Value> {
    let m = match MEDIA.get() { Some(m) => m.clone(), None => { let m = s(GlobalSystemMediaTransportControlsSessionManager::RequestAsync().and_then(|a| a.join()))?; let _ = MEDIA.set(m.clone()); m } };
    let c = s(m.GetCurrentSession()).map_err(|_| "nothing_playing".to_string())?;
    let ok = match cmd { "play" => s(c.TryPlayAsync().and_then(|a| a.join()))?, "pause" => s(c.TryPauseAsync().and_then(|a| a.join()))?, "toggle" => s(c.TryTogglePlayPauseAsync().and_then(|a| a.join()))?, "next" => s(c.TrySkipNextAsync().and_then(|a| a.join()))?, "prev" => s(c.TrySkipPreviousAsync().and_then(|a| a.join()))?, _ => true };
    let p = s(c.TryGetMediaPropertiesAsync().and_then(|a| a.join()))?; let st = c.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).map(|x| x.0).unwrap_or(-1);
    Ok(json!({"ok":ok,"title":p.Title().unwrap_or_default().to_string(),"artist":p.Artist().unwrap_or_default().to_string(),"app":c.SourceAppUserModelId().unwrap_or_default().to_string(),"playing":st==4}))
}
/// Late-bound COM (Excel, Word, classic Outlook): [["get","Workbooks"],["call","Add"],["set","Visible",true]]. Always needs approval; COM can do anything.
pub fn com(progid: &str, running: bool, path: &[Value]) -> R<Value> { unsafe {
    let id = s(CLSIDFromProgID(&HSTRING::from(progid)))?;
    let mut cur: IDispatch = if running { let mut u = None; s(windows::Win32::System::Ole::GetActiveObject(&id, None, &mut u))?; s(u.ok_or(Error::from(E_FAIL)).and_then(|u: IUnknown| u.cast()))? } else { s(CoCreateInstance(&id, None, CLSCTX_LOCAL_SERVER | CLSCTX_INPROC_SERVER))? };
    let mut last = VARIANT::default();
    for (k, p) in path.iter().enumerate() {
        let (kind, name) = (p[0].as_str().unwrap_or("get"), HSTRING::from(p[1].as_str().unwrap_or(""))); let mut di = 0; let np = PCWSTR(name.as_ptr()); s(cur.GetIDsOfNames(&GUID::zeroed(), &np, 1, 0x400, &mut di)).map_err(|e| format!("step {k}: {e}"))?;
        let mut a: Vec<VARIANT> = p.as_array().map(|v| v[2..].iter().rev().map(var).collect()).unwrap_or_default(); let mut put = -3;
        let d = DISPPARAMS { rgvarg: a.as_mut_ptr(), rgdispidNamedArgs: if kind == "set" { &mut put } else { std::ptr::null_mut() }, cArgs: a.len() as u32, cNamedArgs: (kind == "set") as u32 };
        let mut out = VARIANT::default(); let mut ex = EXCEPINFO::default();
        let fl = match kind { "set" => DISPATCH_PROPERTYPUT, "call" => DISPATCH_METHOD | DISPATCH_PROPERTYGET, _ => DISPATCH_PROPERTYGET };
        s(cur.Invoke(di, &GUID::zeroed(), 0x400, fl, &d, Some(&mut out), Some(&mut ex), None)).map_err(|e| format!("step {k}: {e} {}", ex.bstrDescription.to_string()))?;
        if let Ok(n) = IDispatch::try_from(&out) { cur = n; last = VARIANT::default() } else { last = out }
    }
    Ok(val(&last))
} }
fn var(v: &Value) -> VARIANT { match v { Value::Bool(b) => VARIANT::from(*b), Value::Number(n) if n.is_i64() => VARIANT::from(n.as_i64().unwrap() as i32), Value::Number(n) => VARIANT::from(n.as_f64().unwrap_or(0.0)), Value::String(x) => VARIANT::from(BSTR::from(x.as_str())), _ => VARIANT::default() } }
fn val(v: &VARIANT) -> Value { unsafe { match v.Anonymous.Anonymous.vt { VT_BOOL => json!(bool::try_from(v).unwrap_or(false)), VT_EMPTY | VT_NULL => Value::Null, VT_R8 | VT_R4 | VT_DATE | VT_CY => json!(f64::try_from(v).unwrap_or(0.0)), VT_I4 | VT_I2 | VT_UI1 | VT_INT => json!(i32::try_from(v).unwrap_or(0)), _ => json!(crate::eyes::vstr(v).unwrap_or_default()) } } }
