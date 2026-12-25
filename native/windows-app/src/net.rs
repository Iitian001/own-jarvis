//! Talking to our own server on this computer. Before the launch key is sent, Windows is asked which program owns the port: only the process named in run.json gets it.
use crate::conf::conf;
use serde_json::Value;
use std::{io::{Read, Write}, net::{SocketAddr, TcpStream}, time::{Duration, Instant}};
use windows::Win32::{NetworkManagement::IpHelper::*, Networking::WinSock::AF_INET};

/// What the server wrote about itself (data folder, run.json).
#[derive(Clone, PartialEq, Debug)]
pub struct Run { pub pid: u32, pub port: u16, pub key: String, pub starter: u32 }
pub fn run_file() -> Option<Run> {
    let v: Value = serde_json::from_str(&std::fs::read_to_string(conf().data.join("run.json")).ok()?).ok()?;
    let key = v["launchKey"].as_str()?.to_string(); if !key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') { return None }
    Some(Run { pid: v["pid"].as_u64()? as u32, port: u16::try_from(v["port"].as_u64()?).ok()?, key, starter: v["starter"].as_u64().unwrap_or(0) as u32 })
}
/// The program that listens on 127.0.0.1:port.
fn owner(port: u16) -> Option<u32> { unsafe {
    let mut n = 0u32; GetExtendedTcpTable(None, &mut n, false, AF_INET.0 as u32, TCP_TABLE_OWNER_PID_LISTENER, 0); let mut b = vec![0u32; n as usize / 4 + 256]; n = b.len() as u32 * 4;
    if GetExtendedTcpTable(Some(b.as_mut_ptr() as _), &mut n, false, AF_INET.0 as u32, TCP_TABLE_OWNER_PID_LISTENER, 0) != 0 { return None }
    let t = b.as_ptr() as *const MIB_TCPTABLE_OWNER_PID; let rows = std::slice::from_raw_parts(std::ptr::addr_of!((*t).table) as *const MIB_TCPROW_OWNER_PID, (*t).dwNumEntries as usize);
    rows.iter().find(|r| u16::from_be(r.dwLocalPort as u16) == port && r.dwLocalAddr == u32::from_ne_bytes([127, 0, 0, 1])).map(|r| r.dwOwningPid)
} }
/// The practice program looks at a server on Linux, where Windows cannot name the owner of a port.
#[cfg(feature = "practice")]
pub fn ours(_: &Run) -> bool { true }
#[cfg(not(feature = "practice"))]
pub fn ours(r: &Run) -> bool { owner(r.port) == Some(r.pid) }
/// Is it still our server that stands at this port, right now? After a crash any program could take the port.
pub fn still(port: u16) -> bool { run_file().is_some_and(|r| r.port == port && ours(&r)) }

pub fn ask(port: u16, method: &str, path: &str, headers: &[(&str, &str)], body: &str, wait: Duration) -> Option<(u16, String)> {
    let end = Instant::now() + wait; let mut s = TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), wait).ok()?; let _ = s.set_write_timeout(Some(wait));
    let mut q = format!("{method} {path} HTTP/1.1\r\nhost: 127.0.0.1:{port}\r\nconnection: close\r\ncontent-length: {}\r\n", body.len()); for (k, v) in headers { q += &format!("{k}: {v}\r\n") }
    s.write_all((q + "\r\n" + body).as_bytes()).ok()?; let (mut all, mut b) = (Vec::new(), [0u8; 4096]);
    loop { let left = end.checked_duration_since(Instant::now()).filter(|d| !d.is_zero())?; s.set_read_timeout(Some(left)).ok()?; match s.read(&mut b) { Ok(0) => break, Ok(n) => { all.extend_from_slice(&b[..n]); if all.len() > 1 << 20 { return None } } Err(_) => return None } }
    let t = String::from_utf8_lossy(&all); let (head, rest) = t.split_once("\r\n\r\n")?; Some((head.split(' ').nth(1)?.parse().ok()?, rest.to_string()))
}
const SOON: Duration = Duration::from_secs(4);
/// Does it really answer? The page itself, not only an open port.
pub fn answers(r: &Run) -> bool { ours(r) && matches!(ask(r.port, "HEAD", "/", &[], "", SOON), Some((200, _))) }
/// A sign-in link for our window: works once, for a minute.
fn ticket(r: &Run) -> Option<String> {
    if !ours(r) { return None } let (code, body) = ask(r.port, "POST", "/launch", &[("x-jarvis-launch", &r.key)], "", SOON)?; if code != 200 { return None }
    let url = serde_json::from_str::<Value>(&body).ok()?["url"].as_str()?.to_string(); let t = url.strip_prefix(&format!("http://127.0.0.1:{}/#ticket=", r.port))?.to_string(); t.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_').then_some(t)
}
/// `n` makes every address different, so the page really loads again and uses its new ticket.
pub fn link(r: &Run, n: u32) -> Option<String> { Some(format!("http://127.0.0.1:{}/?window={n}#ticket={}", r.port, ticket(r)?)) }
/// A sign-in of our own, for the bar and the glass display (live.rs). It stays in memory.
pub fn pair(r: &Run) -> Option<String> { let t = ticket(r)?; if !ours(r) { return None } let (code, b) = ask(r.port, "POST", "/pair", &[("origin", &format!("http://127.0.0.1:{}", r.port))], &format!("{{\"ticket\":\"{t}\"}}"), SOON)?; if code != 200 { return None } serde_json::from_str::<Value>(&b).ok()?["key"].as_str().map(String::from) }
/// The same Stop as in the page: ends every running task. Signs in once and keeps that sign-in in memory only.
pub fn stop_all(r: &Run, session: &mut String) -> bool {
    let me = format!("http://127.0.0.1:{}", r.port);
    for _ in 0..2 {
        if session.is_empty() { let Some(t) = ticket(r) else { return false }; let Some((200, b)) = ask(r.port, "POST", "/pair", &[("origin", &me)], &format!("{{\"ticket\":\"{t}\"}}"), SOON) else { return false }; *session = serde_json::from_str::<Value>(&b).ok().and_then(|v| v["key"].as_str().map(String::from)).unwrap_or_default() }
        match ask(r.port, "POST", "/api/safety/stop", &[("origin", &me), ("x-jarvis-key", session)], "", SOON) { Some((200, _)) => return true, Some((401, _)) => session.clear(), _ => return false }
    } false
}
