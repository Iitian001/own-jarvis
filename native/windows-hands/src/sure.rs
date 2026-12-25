//! Typing into Store programs, checked piece by piece.
//! What was measured on real Windows 11 (job programs11): of a group of keys the first ones arrive and the rest is gone ("ox jumps" -> "ox j", " 12 eggs" -> " "), and a line break can overtake letters.
//! The same groups arrive complete in the old Notepad, and in the new one when nothing else goes on. Most likely it drops keys while it answers somebody who reads its text or moves its focus for a moment.
//! So: nobody reads while keys are on their way, a piece goes out only when the one before it is seen, what is missing is added, and the last way is the clipboard. Where the field has a direct way in, no keys are used at all.
use crate::eyes::{self, Item, Uia};
use crate::state::*;
use crate::typed::{self, even, Next};
use crate::{clip, input};
use std::time::Instant;
use windows::Win32::Foundation::*;
use windows::Win32::UI::Accessibility::*;
use windows::Win32::UI::WindowsAndMessaging::*;

type Out = Result<usize, (usize, String)>;
const LONG: i32 = 100_000;
/// The text from the start of the field to the cursor, or to where the selection begins. None: this field does not say.
pub fn before(i: &Item) -> Option<String> { cursor(i).map(|c| c.0) }
/// That, and what is marked.
fn cursor(i: &Item) -> Option<(String, String)> { unsafe {
    if i.password { return None } let p = i.el.0.GetCurrentPatternAs::<IUIAutomationTextPattern>(UIA_TextPatternId).ok()?; let s = p.GetSelection().ok()?; if s.Length().ok()? < 1 { return None } let at = s.GetElement(0).ok()?;
    let r = p.DocumentRange().ok()?.Clone().ok()?; r.MoveEndpointByRange(TextPatternRangeEndpoint_End, &at, TextPatternRangeEndpoint_Start).ok()?; let t = r.GetText(LONG + 1).ok()?.to_string(); if t.chars().count() > LONG as usize { return None } Some((even(&t), even(&at.GetText(LONG).ok()?.to_string())))
} }
/// The text box of the new Notepad is a window of its own that takes text in one message: at the cursor, in one go, and it can be undone.
fn direct(front: isize) -> Option<HWND> { unsafe {
    let mut g = GUITHREADINFO { cbSize: std::mem::size_of::<GUITHREADINFO>() as u32, ..Default::default() }; GetGUIThreadInfo(GetWindowThreadProcessId(HWND(front as _), None), &mut g).ok()?; let h = g.hwndFocus; if h.0.is_null() || GetAncestor(h, GA_ROOT).0 as isize != front { return None }
    let mut c = [0u16; 64]; let n = GetClassNameW(h, &mut c) as usize; String::from_utf16_lossy(&c[..n]).to_lowercase().starts_with("richeditd2d").then_some(h)
} }
fn bad(front: isize) -> Result<(), String> { if halted() { return Err(halt_reason().into()) } if unsafe { GetForegroundWindow().0 as isize } != front { return Err("window_changed".into()) } if !watched() { return Err("no_watcher".into()) } Ok(()) }
struct Hush; impl Drop for Hush { fn drop(&mut self) { eyes::hush(false) } }

struct Job<'a> { u: &'a Uia, i: &'a Item, front: isize, base: String, want: String, /** the same letters as `want`, but with the round quotes and long dashes the owner asked for */ raw: String, text: String, /** the whole field as it was */ was: String }
impl Job<'_> {
    fn whole(&self) -> String { even(&eyes::text(self.u, self.i, LONG * 2)) }
    /// Waits until the field shows what it should. It gets time as long as something still arrives.
    fn wait(&self, ms: u64) -> Result<Next, String> {
        let (t, mut last, mut still) = (Instant::now(), None::<String>, Instant::now()); let start = before(self.i);
        loop {
            let now = before(self.i); if let Some(n) = &now { let s = typed::next(&self.base, &self.want, n); if s == Next::Done { return Ok(s) } }
            if now != last { last = now; still = Instant::now() }
            let some = last != start; if still.elapsed().as_millis() as u64 > if some { ms / 2 } else { ms } || t.elapsed().as_secs() > 8 { break } if !nap(12) { return Err(halt_reason().into()) }
        }
        let Some(n) = last else { return Err("value_differs".into()) };
        // A field can be wrong about its cursor. When the whole text stands there once more than before, nothing is missing.
        if { let t = even(&self.text); !t.trim().is_empty() && self.whole().matches(t.as_str()).count() > self.was.matches(t.as_str()).count() } { return Ok(Next::Done) } Ok(typed::next(&self.base, &self.want, &n))
    }
    /// The last letters of what belongs here, as the owner wrote them.
    fn tail(&self, n: usize) -> String { let l = self.raw.chars().count(); self.raw.chars().skip(l.saturating_sub(n)).collect() }
    fn keys(&self, s: &str) -> Result<(), String> { bad(self.front)?; input::type_text(s, self.front, &mut |_| {}).map(|_| ()).map_err(|e| e.1) }
    /// The keyboard must still be in this very field. Otherwise "nothing arrived" means that it went somewhere else.
    fn mine(&self) -> Result<(), String> { bad(self.front)?; if eyes::focused(self.u).is_some_and(|f| f.id == self.i.id) { Ok(()) } else { Err("focus_failed".into()) } }
    /// Marks the last letters before the cursor that are not right. Gives back what belongs in their place. Nothing is taken away before the cursor is seen where it should be.
    fn mark(&self, n: usize) -> Result<String, String> {
        let want: Vec<char> = self.want.chars().collect(); let now = before(self.i).ok_or("value_differs")?.chars().count(); let to = now.saturating_sub(n); let mut at = now;
        for _ in 0..200 { // one press can pass several signs that belong together
            if at <= to { break } bad(self.front)?; for _ in 0..(at - to).min(8) { input::chord("shift+left")?; } if !nap(15) { return Err(halt_reason().into()) }
            let t = Instant::now(); loop { let k = before(self.i).ok_or("value_differs")?.chars().count(); if k < at { at = k; break } if t.elapsed().as_millis() > 400 { return Err("value_differs".into()) } if !nap(10) { return Err(halt_reason().into()) } }
        }
        if !nap(40) { return Err(halt_reason().into()) } let (b, marked) = cursor(self.i).ok_or("value_differs")?; let b: Vec<char> = b.chars().collect(); if marked.chars().count() != now.saturating_sub(b.len()) /* the cursor moved, but nothing is marked */ || b.len() > to || b.len() < self.base.chars().count() || typed::shared(&b, &want) != b.len() { return Err("value_differs".into()) } Ok(self.tail(want.len() - b.len()))
    }
    /// One piece that did not arrive as it should. Every try starts from what the field shows now.
    fn mend(&self, mut now: Next, n: &mut u32) -> Result<(), String> {
        for k in 0..4 {
            let rest = match now { Next::Done => return Ok(()), Next::Strange => return Err("value_differs".into()), Next::Add(ref t) => { self.mine()?; self.tail(t.chars().count()) } Next::Redo(n, _) => { self.mine()?; self.mark(n)? } }; *n += 1;
            let redo = matches!(now, Next::Redo(..)); let mut held = None;
            if rest.is_empty() { if redo { bad(self.front)?; input::chord("delete")? } }
            else if k < 2 { for p in typed::pieces(&rest, if k == 0 { 4 } else { 1 }, |_| false) { self.keys(&p)?; if !nap(if k == 0 { 30 } else { 45 }) { return Err(halt_reason().into()) } } }
            else { held = Some(clip::lend(&rest).ok_or("value_differs")?); if let Err(e) = self.mine().and_then(|_| input::chord("ctrl+v")) { clip::give(held.take().unwrap()); return Err(e) } }
            let r = self.wait(1500); if let Some(h) = held { if !matches!(r, Ok(Next::Done)) { std::thread::sleep(std::time::Duration::from_millis(500)) } clip::give(h) } now = r?;
        }
        if now == Next::Done { Ok(()) } else { Err("value_differs".into()) }
    }
}
/// What was pressed just before the text. A key waits in the queue of the program, but reading and the direct way overtake it.
#[derive(Clone, Copy, PartialEq)]
pub enum At { /** nothing known */ Here, /** everything in the field was marked, so nothing may stand before the cursor */ Fresh, /** the cursor went to the end */ End }
/// Is really everything in the field marked?
fn all_marked(u: &Uia, i: &Item) -> bool { cursor(i).is_some_and(|(b, m)| b.is_empty() && m.trim_end_matches('\n') == even(&eyes::text(u, i, LONG)).trim_end_matches('\n')) }
/// Where the text begins, read only when the cursor has come to rest.
fn begin(u: &Uia, i: &Item, at: At) -> Option<Result<String, String>> {
    let (t, mut b) = (Instant::now(), before(i)?);
    loop {
        if !nap(25) { return Some(Err(halt_reason().into())) } let now = before(i)?; let ms = t.elapsed().as_millis();
        if now == b { match at { At::Here => return Some(Ok(b)), At::Fresh if b.is_empty() && (ms > 500 || all_marked(u, i)) => return Some(Ok(b)), At::Fresh if ms > 800 => return Some(Err("value_differs".into())), At::End if ms > 600 || even(&eyes::text(u, i, LONG)).trim_end_matches('\n') == b.trim_end_matches('\n') => return Some(Ok(b)), _ => {} } }
        else if ms > 2000 { return Some(Err("value_differs".into())) } b = now;
    }
}
/// None: this field cannot be read well enough, so the caller types the plain way.
pub fn type_sure(u: &Uia, i: &Item, s: &str, front: isize, at: At) -> Option<Out> {
    let paper = i.role == "document" && crate::win::info(front).app == "notepad.exe"; if s.contains('\t') && !paper { return None } // there Tab goes to the next field
    let base = match begin(u, i, at)? { Ok(b) => b, Err(e) => return Some(Err((0, e))) };
    eyes::hush(true); let _h = Hush; let mut box_ = if i.pats & eyes::P_READONLY == 0 && (at != At::Fresh || all_marked(u, i)) /* otherwise only real keys, which wait behind the marking */ { direct(front) } else { None };
    let mut j = Job { u, i, front, want: base.clone(), raw: base.clone(), base, text: String::new(), was: String::new() }; j.was = j.whole(); let first = j.base.clone(); let (mut done, mut mended) = (0, 0u32);
    let list = if box_.is_some() { typed::pieces(s, 400, |_| false) } else { typed::pieces(s, 8, |c| !input::quick(c, front)) }; let mut todo: std::collections::VecDeque<String> = list.into();
    while let Some(p) = todo.pop_front() {
        if let Err(e) = bad(front) { return Some(Err((done, e))) } let len = p.chars().count(); j.base = j.want.clone(); /* what was seen to be right is never touched again */ j.want.push_str(&even(&p)); j.raw.push_str(&p); j.text.push_str(&p); let last = todo.is_empty();
        let r = (|| -> Result<(), String> {
            if let Some(h) = box_ { if direct(front) != Some(h) { box_ = None } }
            if let Some(h) = box_ {
                let w: Vec<u16> = p.replace('\n', "\r\n").encode_utf16().chain([0]).collect(); let mut o = 0usize;
                let ok = unsafe { SendMessageTimeoutW(h, 0xC2, WPARAM(1), LPARAM(w.as_ptr() as isize), SMTO_ABORTIFHUNG, 4000, Some(&mut o)).0 != 0 }; // EM_REPLACESEL
                let now = j.wait(if ok { 700 } else { 5000 })?; if now == Next::Done { return Ok(()) } if !ok { return Err("value_differs".into()) } // it may still come: never send it again
                box_ = None; if p == "\n" && !paper { return Err("value_differs".into()) } return j.mend(now, &mut mended);
            }
            if len > 8 { for q in typed::pieces(&p, 8, |c| !input::quick(c, front)) { j.keys(&q)?; if !nap(25) { return Err(halt_reason().into()) } } } else { j.keys(&p)? }
            if !nap(4 + len as u64) { return Err(halt_reason().into()) } let now = j.wait(if p == "\n" && last { 300 } else { 1500 })?;
            // Enter can also send a message or start a search. It is pressed once, whatever happens then.
            if p == "\n" && now != Next::Done && !paper { return if last { Ok(()) } else { Err("value_differs".into()) } }
            j.mend(now, &mut mended)
        })();
        if let Err(e) = r { return Some(Err((done, e))) } done += len;
    }
    // Keys that were only late, not lost, would now stand there twice.
    // Where Enter can send, nothing is mended across it: a message that has gone leaves an empty field, and that must not be filled and sent again.
    let entered = !paper && j.text.contains('\n'); if entered && j.text.ends_with('\n') { return Some(Ok(done)) }
    if mended > 0 { j.base = first; if !nap(500) { return Some(Err((done, halt_reason().into()))) } match j.wait(300).and_then(|n| if entered && n != Next::Done { Err("value_differs".into()) } else { j.mend(n, &mut mended) }) { Ok(()) => {} Err(e) => return Some(Err((done, e))) } }
    Some(Ok(done))
}
