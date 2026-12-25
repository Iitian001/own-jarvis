//! Our own line to the server, for the bar and the glass display: the same socket and the same proof as the page (shared/prove.ts).
//! The server first has to show that it knows our key. Then it gets a pass that ends with this start of Jarvis. The key itself stays in memory and is never sent again.
use crate::{conf::log, net::{self, Run}};
use serde_json::{json, Value};
use std::{io::{BufRead, BufReader, Read, Write}, net::{SocketAddr, TcpStream}, sync::{Arc, Mutex}, thread, time::Duration};
use windows::Win32::Security::Cryptography::*;

pub enum In { /** one event, as it came */ Event(String), Lost }
#[derive(Default)]
pub struct Live { out: Mutex<Option<TcpStream>> }
const SOON: Duration = Duration::from_secs(4);
/// The server says something at least every 30 s (a ping). Longer than this without a word: it is gone.
const QUIET: Duration = Duration::from_secs(75);
const MAX: u64 = 32 << 20;

pub fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }
pub fn sha(b: &[u8]) -> [u8; 32] { let mut o = [0; 32]; unsafe { let r = BCryptHash(BCRYPT_SHA256_ALG_HANDLE, None, b, &mut o); assert!(r.is_ok(), "sha256") } o }
pub fn sign(key: &[u8], t: &str) -> String { let mut o = [0; 32]; unsafe { let r = BCryptHash(BCRYPT_HMAC_SHA256_ALG_HANDLE, Some(key), t.as_bytes(), &mut o); assert!(r.is_ok(), "hmac") } hex(&o) }
pub fn random<const N: usize>() -> [u8; N] { let mut b = [0; N]; unsafe { let r = BCryptGenRandom(None, &mut b, BCRYPT_USE_SYSTEM_PREFERRED_RNG); assert!(r.is_ok(), "random") } b }
fn same(a: &str, b: &str) -> bool { a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |d, (x, y)| d | (x ^ y)) == 0 }
pub fn uuid() -> String { let mut b = random::<16>(); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; let h = hex(&b); format!("{}-{}-{}-{}-{}", &h[..8], &h[8..12], &h[12..16], &h[16..20], &h[20..]) }

enum Not { SignedOut, Stranger, Later }
/// The page's side of shared/prove.ts. The answer is a pass for the server that is running now.
fn prove(r: &Run, key: &str) -> Result<String, Not> {
    let secret = sha(key.as_bytes()); let id = hex(&sha(&secret)); let nonce = hex(&random::<32>()); if !net::ours(r) { return Err(Not::Later) }
    let (code, body) = net::ask(r.port, "POST", "/prove", &[("origin", &format!("http://127.0.0.1:{}", r.port))], &json!({"id": id, "nonce": nonce}).to_string(), SOON).ok_or(Not::Later)?; if code == 401 { return Err(Not::SignedOut) }
    let v: Value = serde_json::from_str(&body).map_err(|_| Not::Stranger)?; let (start, proof) = (v["start"].as_str().unwrap_or(""), v["proof"].as_str().unwrap_or(""));
    if code != 200 || !same(proof, &sign(&secret, &format!("jarvis server|{}|{nonce}|{start}", r.port))) { return Err(Not::Stranger) } Ok(format!("{id}.{}", sign(&secret, &format!("jarvis page|{}|{start}", r.port))))
}

fn frame(op: u8, data: &[u8]) -> Vec<u8> {
    let mut f = vec![0x80 | op]; match data.len() { n if n < 126 => f.push(0x80 | n as u8), n if n < 65536 => { f.push(0xfe); f.extend((n as u16).to_be_bytes()) } n => { f.push(0xff); f.extend((n as u64).to_be_bytes()) } }
    let m = random::<4>(); f.extend(m); f.extend(data.iter().enumerate().map(|(i, b)| b ^ m[i & 3])); f
}
fn read(s: &mut impl BufRead) -> std::io::Result<(bool, u8, Vec<u8>)> {
    let mut h = [0; 2]; s.read_exact(&mut h)?; let n = match h[1] & 127 { 126 => { let mut b = [0; 2]; s.read_exact(&mut b)?; u16::from_be_bytes(b) as u64 } 127 => { let mut b = [0; 8]; s.read_exact(&mut b)?; u64::from_be_bytes(b) } n => n as u64 };
    if n > MAX || h[1] & 128 != 0 || h[0] & 0x70 != 0 { return Err(std::io::ErrorKind::InvalidData.into()) } let mut d = Vec::new(); s.take(n).read_to_end(&mut d)?; if d.len() as u64 != n { return Err(std::io::ErrorKind::UnexpectedEof.into()) } Ok((h[0] & 128 != 0, h[0] & 15, d))
}

impl Live {
    pub fn start(tell: impl Fn(In) + Send + 'static) -> Arc<Live> {
        let l = Arc::new(Live::default()); let me = l.clone();
        thread::spawn(move || { let (mut key, mut n, mut open) = (String::new(), 0u32, false); loop {
            if let Some(r) = net::run_file().filter(net::ours) { let was = std::mem::replace(&mut open, false); let _ = was; if me.stay(&r, &mut key, &tell, &mut open) { n = 0 } if open { *me.out.lock().unwrap() = None; tell(In::Lost) } }
            n += 1; thread::sleep(Duration::from_millis(match n { 0..4 => 250, 4..20 => 1000, _ => 4000 }));
        } }); l
    }
    /// One connection, until it ends. True when it was a real one.
    fn stay(&self, r: &Run, key: &mut String, tell: &impl Fn(In), open: &mut bool) -> bool {
        if key.is_empty() { match net::pair(r) { Some(k) => *key = k, None => return false } }
        let pass = match prove(r, key) { Ok(p) => p, Err(Not::SignedOut) => { key.clear(); return false } Err(Not::Stranger) => { log("whoever answers at our port is not Jarvis: nothing was said to it"); thread::sleep(SOON); return false } Err(Not::Later) => return false };
        self.talk(r, &pass, key, tell, open).is_some()
    }
    fn talk(&self, r: &Run, pass: &str, key: &mut String, tell: &impl Fn(In), open: &mut bool) -> Option<()> {
        let s = TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], r.port)), SOON).ok()?; if !net::ours(r) { return None } let _ = s.set_nodelay(true); s.set_write_timeout(Some(SOON)).ok()?; s.set_read_timeout(Some(QUIET)).ok()?; let mut w = s.try_clone().ok()?; let mut b = BufReader::with_capacity(64 << 10, s);
        let me = format!("127.0.0.1:{}", r.port); w.write_all(format!("GET /ws HTTP/1.1\r\nhost: {me}\r\norigin: http://{me}\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-version: 13\r\nsec-websocket-key: {}\r\n\r\n", base64(&random::<16>())).as_bytes()).ok()?;
        let mut first = String::new(); (&mut b).take(4096).read_line(&mut first).ok()?; if !first.starts_with("HTTP/1.1 101") { return None } loop { let mut l = String::new(); (&mut b).take(8192).read_line(&mut l).ok()?; if l.trim().is_empty() { break } }
        w.write_all(&frame(1, json!({"type": "key", "key": pass}).to_string().as_bytes())).ok()?; w.write_all(&frame(1, br#"{"type":"hello"}"#)).ok()?; let _ = w.write_all(&frame(1, br#"{"type":"overlay.here"}"#));
        *self.out.lock().unwrap() = Some(w); let mut whole = Vec::new();
        loop { let Ok((fin, op, d)) = read(&mut b) else { return Some(()) }; match op {
            8 => { if d.len() >= 2 && u16::from_be_bytes([d[0], d[1]]) == 4401 { key.clear() } return Some(()) } 9 => self.put(10, &d),
            0 | 1 => { if whole.len() as u64 + d.len() as u64 > MAX { return Some(()) } whole.extend(d); if !fin { continue } let t = String::from_utf8_lossy(&std::mem::take(&mut whole)).into_owned(); if !*open { *open = true; log("the bar and the glass display are connected") } if !t.starts_with("{\"type\":\"telemetry\"") { tell(In::Event(t)) } }
            _ => {} // sound and pictures are for the page
        } }
    }
    fn put(&self, op: u8, d: &[u8]) { let mut g = self.out.lock().unwrap(); if g.as_mut().is_some_and(|s| s.write_all(&frame(op, d)).is_err()) { *g = None } }
    /// False when there is no connection. Nothing is kept for later, so an old command never runs late.
    pub fn send(&self, v: Value) -> bool { let mut g = self.out.lock().unwrap(); let ok = g.as_mut().is_some_and(|s| s.write_all(&frame(1, v.to_string().as_bytes())).is_ok()); if !ok { *g = None } ok }
}
fn base64(b: &[u8]) -> String { const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; b.chunks(3).map(|c| { let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32; (0..4).map(|i| if i <= c.len() { A[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' }).collect::<String>() }).collect() }

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn known_numbers() { assert_eq!(hex(&sha(b"abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"); assert_eq!(sign(b"Jefe", "what do ya want for nothing?"), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"); assert_eq!(base64(b"any carnal pleas"), "YW55IGNhcm5hbCBwbGVhcw=="); }
    #[test] fn frames() { for n in [0usize, 5, 125, 126, 70_000] { let d = vec![7u8; n]; let f = frame(1, &d); assert_eq!(f[0], 0x81); assert!(f[1] & 128 != 0, "masked"); let at = f.len() - n; assert!(f[at..].iter().enumerate().all(|(i, b)| b ^ f[at - 4 + (i & 3)] == 7)); } let mut s: &[u8] = &[0x81, 126, 0, 200, 1]; assert!(read(&mut s).is_err(), "cut off"); let mut s: &[u8] = &[0x81, 2, b'h', b'i']; assert_eq!(read(&mut s).unwrap(), (true, 1, b"hi".to_vec())); }
}
