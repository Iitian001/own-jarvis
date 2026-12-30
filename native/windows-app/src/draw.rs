//! What the bar, the glass display and the marker look like. Everything counts in points (1/96 inch) and is scaled to the screen it is on.
use crate::{glow::{Look, Rgb}, pic::{Art, Fit, Pen, Pic, Text}, real::Id, work::{Ask, Is, Kind, Show}};
use windows::core::Result;

// The small Jarvis stands on the desktop himself: then the panes show no second mind, and the words move to where it was.
thread_local! { pub static ALONE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }
fn lead() -> f32 { if ALONE.get() { 26.0 } else { 84.0 } }
/// Room around the pane for its shadow.
pub const EDGE: f32 = 24.0;
pub const BAR: f32 = 720.0;
/// Where the core stands, and where a click counts, in points inside the picture.
pub struct Out { pub pic: Pic, pub core: [f32; 3], pub zones: Vec<(Id, [f32; 4])>, /** how far the long text can be scrolled */ pub max: f32 }
fn fresh(a: &Art, old: Option<Pic>, w: f32, h: f32, s: f32) -> Result<Pic> { let (w, h) = ((w * s).ceil() as i32, (h * s).ceil() as i32); match old { Some(p) if p.fits(w, h, s) => Ok(p), _ => Pic::new(a, w, h, s) } }
fn sign(p: &Pen, is: Is, x: f32, y: f32, l: &Look) { match is {
    Is::Ok => { p.line(x, y + 8.5, x + 4.0, y + 12.5, l.ok, 1.0, 1.8); p.line(x + 3.6, y + 12.3, x + 11.0, y + 4.5, l.ok, 1.0, 1.8) }
    Is::Bad => { p.line(x + 1.0, y + 4.5, x + 9.5, y + 13.0, l.attn, 1.0, 1.8); p.line(x + 9.5, y + 4.5, x + 1.0, y + 13.0, l.attn, 1.0, 1.8) }
    Is::Now => { p.dot(x + 5.5, y + 9.0, 5.5, l.accent, 0.22); p.dot(x + 5.5, y + 9.0, 2.8, l.accent, 1.0) } } }
struct Row { is: Is, t: Text }
fn rows(a: &Art, l: &[(Is, String)], w: f32) -> Result<Vec<Row>> { l.iter().map(|(is, t)| Ok(Row { is: *is, t: a.text(t, 13.5, false, w - 22.0, Fit::Lines(2))? })).collect() }
fn put(p: &Pen, l: &[Row], x: f32, mut y: f32, k: &Look) -> f32 { for r in l { sign(p, r.is, x, y, k); p.text(&r.t, x + 22.0, y, if r.is == Is::Now { k.text } else { k.dim }); y += r.t.h + 6.0 } y }
fn tall(l: &[Row]) -> f32 { l.iter().map(|r| r.t.h + 6.0).sum() }
fn button(a: &Art, p: &Pen, r: [f32; 4], t: &str, back: Rgb, on: Rgb, full: bool, line: Rgb) { if full { p.fill(r, 9.0, back, 1.0) } else { p.frame([r[0] + 0.5, r[1] + 0.5, r[2] - 0.5, r[3] - 0.5], 9.0, line, 0.9, 1.0) } if let Ok(x) = a.text(t, 13.5, true, r[2] - r[0], Fit::One) { p.text(&x, (r[0] + r[2] - x.w) / 2.0, (r[1] + r[3] - x.h) / 2.0, on) } }
/// A long text in a frame of its own: what does not fit can be scrolled to, and a line at the side says where one is.
#[allow(clippy::too_many_arguments)]
fn long(p: &Pen, t: &Text, r: [f32; 4], at: f32, max: f32, k: &Look, c: Rgb) { p.only(r); p.text(t, r[0], r[1] - at, c); p.free(); if max > 0.5 { let h = r[3] - r[1]; let n = (h * h / (h + max)).max(24.0); let y = r[1] + (h - n) * (at / max).clamp(0.0, 1.0); p.fill([r[2] + 6.0, r[1], r[2] + 9.0, r[3]], 1.5, k.line, 0.25); p.fill([r[2] + 6.0, y, r[2] + 9.0, y + n], 1.5, k.accent, 0.9) } }

/// A microphone around (x, y), 44 points of room. Filled while Jarvis listens.
fn mike(p: &Pen, x: f32, y: f32, k: &Look, on: bool) {
    let c = if on { p.dot(x, y, 18.0, k.accent, 1.0); k.on } else { k.dim }; p.fill([x - 3.6, y - 10.0, x + 3.6, y + 2.5], 3.6, c, 1.0);
    p.only([x - 9.0, y - 1.5, x + 9.0, y + 8.0]); p.frame([x - 6.6, y - 9.0, x + 6.6, y + 5.6], 6.6, c, 1.0, 1.7); p.free(); p.line(x, y + 5.6, x, y + 9.6, c, 1.0, 1.7); p.line(x - 4.0, y + 9.6, x + 4.0, y + 9.6, c, 1.0, 1.7);
}

/* ---------- the bar ---------- */
pub struct Bar<'a> { pub text: &'a str, pub sel: (u32, u32), /** the caret is there to see */ pub blink: bool, pub focus: bool, pub hint: &'a str, pub chips: &'a [String], /** the owner's last sentence and what came of it */ pub words: &'a str, pub steps: &'a [(Is, String)], pub note: &'a str, pub answer: &'a str, pub bad: bool, pub busy: bool, pub error: &'a str, pub foot: &'a str, pub scroll: f32, /** keep the end in sight */ pub follow: bool, /** the most the answer may take */ pub room: f32, /** the microphone key; true while Jarvis listens */ pub mic: bool }
pub struct BarOut { pub out: Out, pub scroll: f32 }
const LINE: f32 = 27.0; const SEEN: f32 = 6.0;
/// Where the caret stands in the text, and how far the text is moved up so that it is in sight.
pub fn caret(t: &Text, at: u32) -> (f32, f32, f32) { let (mut x, mut y) = (0.0, 0.0); let mut m = Default::default(); if unsafe { t.l.HitTestTextPosition(at, false, &mut x, &mut y, &mut m) }.is_err() { (x, y) = (t.w, (t.h - LINE).max(0.0)) } (x, y, (y + LINE - t.h.min(LINE * SEEN)).max(0.0)) }
/// The place of the text field: text layout, its left and top.
pub fn field(a: &Art, t: &str) -> Result<(Text, f32, f32)> { Ok((a.text(t, 19.0, false, BAR - lead() - 66.0, Fit::Wrap)?, EDGE + lead(), EDGE + 22.0)) }
pub fn bar(a: &Art, old: Option<Pic>, s: f32, k: &Look, b: &Bar) -> Result<BarOut> {
    let (t, tx, ty) = field(a, b.text)?; let shown = t.h.min(LINE * SEEN); let (cx, cy, up) = caret(&t, b.sel.1); let top = (22.0 + shown + 20.0).max(70.0);
    let inner = BAR - 48.0; let talk = !b.words.is_empty() || !b.answer.is_empty() || !b.error.is_empty() || !b.chips.is_empty() || !b.note.is_empty() || b.busy; let words = a.text(b.words, 13.5, false, inner - 14.0, Fit::Lines(2))?; let list = rows(a, b.steps, inner)?; let note = a.text(b.note, 13.5, false, inner, Fit::One)?; let ans = a.text(b.answer, 15.0, false, inner - 14.0, Fit::Wrap)?; let err = a.text(b.error, 13.5, false, inner, Fit::Wrap)?; let foot = a.text(b.foot, 12.0, false, 420.0, Fit::One)?;
    let mut chips = vec![]; let mut at = EDGE + 24.0; for c in b.chips { let q = a.text(c, 12.5, false, 180.0, Fit::One)?; let r = [at, EDGE + top + 14.0, at + q.w + 20.0, EDGE + top + 40.0]; at = r[2] + 8.0; chips.push((q, r)) }
    let see = ans.h.min(b.room); let max = (ans.h - see).max(0.0); let scroll = if b.follow { max } else { b.scroll.clamp(0.0, max) }; let gap = |on: bool, h: f32| if on { h } else { 0.0 };
    let body = if talk { 14.0 + gap(!b.chips.is_empty(), 36.0) + gap(!b.error.is_empty(), err.h + 12.0) + gap(!b.words.is_empty(), words.h + 12.0) + gap(!list.is_empty(), tall(&list) + 6.0) + gap(!b.note.is_empty(), note.h + 10.0) + gap(!b.answer.is_empty(), see + 14.0) } else { 0.0 }; let h = top + body + if talk { 46.0 } else { 0.0 };
    let mut pic = fresh(a, old, BAR + 2.0 * EDGE, h + 2.0 * EDGE, s)?; let mut zones = vec![]; let pane = [EDGE, EDGE, EDGE + BAR, EDGE + h]; let lit = if b.bad { k.attn } else { k.accent }; let core = if ALONE.get() { [0.0; 3] } else { [EDGE + 12.0, EDGE + 5.0, 60.0] };
    pic.paint(pane, 20.0, k, lit, [EDGE + 42.0, EDGE + 35.0, 190.0], |p| {
        mike(p, EDGE + BAR - 40.0, EDGE + 35.0, k, b.mic); p.only([tx - 2.0, ty, EDGE + BAR - 62.0, ty + shown + 2.0]);
        if b.sel.0 != b.sel.1 { let mut r = [Default::default(); 160]; let mut n = 0; unsafe { let r: &mut [windows::Win32::Graphics::DirectWrite::DWRITE_HIT_TEST_METRICS] = &mut r; if t.l.HitTestTextRange(b.sel.0.min(b.sel.1), b.sel.0.abs_diff(b.sel.1), tx, ty - up, Some(r), &mut n).is_ok() { for q in &r[..n as usize] { p.fill([q.left, q.top, q.left + q.width, q.top + q.height], 3.0, k.accent, 0.30) } } } }
        if b.text.is_empty() { if let Ok(x) = a.text(b.hint, 19.0, false, BAR - 150.0, Fit::One) { p.text(&x, tx, ty, k.faint) } } else { p.text(&t, tx, ty - up, k.text) }
        if b.focus && b.blink { p.fill([tx + cx - 0.5, ty + cy - up + 2.0, tx + cx + 1.5, ty + cy - up + 25.0], 1.0, k.accent, 1.0) } p.free();
        let (x, mut y) = (EDGE + 24.0, EDGE + top); if !talk { return } p.line(x, y, x + inner, y, k.line, 0.35, 1.0); y += 14.0;
        if !b.chips.is_empty() { for (q, r) in &chips { p.fill(*r, 8.0, k.raised, 1.0); p.frame(*r, 8.0, k.line, 0.6, 1.0); p.text(q, r[0] + 10.0, r[1] + 4.0, k.dim) } y += 36.0 }
        if !b.error.is_empty() { p.text(&err, x, y, k.attn); y += err.h + 12.0 }
        if !b.words.is_empty() { p.fill([x, y + 1.0, x + 2.0, y + words.h - 1.0], 1.0, k.accent, 1.0); p.text(&words, x + 14.0, y, k.dim); y += words.h + 12.0 }
        if !list.is_empty() { y = put(p, &list, x, y, k) + 6.0 } if !b.note.is_empty() { p.text(&note, x, y, k.faint); y += note.h + 10.0 }
        if !b.answer.is_empty() { long(p, &ans, [x, y, x + inner - 14.0, y + see], scroll, max, k, if b.bad { k.attn } else { k.text }) }
        let y = EDGE + h - 42.0; let right = EDGE + BAR - 14.0; button(a, p, [right - 126.0, y, right, y + 30.0], "Open in Jarvis", k.accent, k.text, false, k.line); if b.busy { button(a, p, [right - 204.0, y, right - 134.0, y + 30.0], "Stop", k.attn, k.on_attn, true, k.line) } p.text(&foot, x, y + 7.0, k.faint);
    })?;
    if talk { let y = EDGE + h - 42.0; let right = EDGE + BAR - 14.0; zones.push((Id::Open, [right - 126.0, y, right, y + 30.0])); if b.busy { zones.push((Id::Stop, [right - 204.0, y, right - 134.0, y + 30.0])) } for (i, (_, r)) in chips.iter().enumerate() { zones.push((Id::Chip(i as u8), *r)) } if !b.answer.is_empty() { zones.push((Id::Body, [EDGE, EDGE + top + 1.0, EDGE + BAR, y - 4.0])) } }
    zones.push((Id::Mic, [EDGE + BAR - 60.0, EDGE + 13.0, EDGE + BAR - 18.0, EDGE + 57.0])); zones.push((Id::Field, [EDGE, EDGE, EDGE + BAR, EDGE + top])); zones.push((Id::Pane, pane)); Ok(BarOut { out: Out { pic, core, zones, max }, scroll })
}

/* ---------- the glass display ---------- */
pub fn glass_width(k: Kind) -> f32 { if k == Kind::Ask { 480.0 } else { 372.0 } }
/// `room`: how high it may get at most. `say`: what stands where the buttons would be, when there are none.
#[allow(clippy::too_many_arguments)]
pub fn glass(a: &Art, old: Option<Pic>, s: f32, k: &Look, v: &Show, ask: Option<(&Ask, &str)>, scroll: f32, room: f32, say: Option<&str>, may: bool) -> Result<Out> {
    let w = glass_width(v.kind); let inner = w - 40.0; let q = v.kind == Kind::Ask; let lit = if q || v.bad { k.attn } else if v.kind == Kind::Done { k.ok } else { k.accent }; let n = if ALONE.get() { -8.0 } else if v.kind == Kind::Done { 56.0 } else { 76.0 }; let side = inner - n - 8.0; let pane = |h: f32| [EDGE, EDGE, EDGE + w, EDGE + h];
    let head = a.text(&v.head, 14.0, true, side, Fit::One)?; let x = EDGE + 20.0; let hx = x + n + 8.0;
    if let (true, Some((ask, clock))) = (q, ask) {
        let title = a.text(&ask.title, 16.5, true, side, Fit::Wrap)?; let body = a.text(&ask.text, 14.0, false, inner - 40.0, Fit::Wrap)?; let foot = a.text(&v.foot, 12.5, false, inner, Fit::Wrap)?; let more = if v.earlier > 0 { format!("{clock}  {} more after this.", v.earlier) } else { clock.into() }; let tail = a.text(&more, 12.0, false, inner, Fit::One)?; let say = say.map(|t| a.text(t, 13.0, true, inner, Fit::Wrap)).transpose()?;
        let up = (16.0 + head.h + 3.0 + title.h).max(n + 8.0) + 12.0; let low = 12.0 + foot.h + 4.0 + tail.h + 12.0 + say.as_ref().map(|t| t.h).unwrap_or(38.0 + 20.0) + 16.0; let see = if ask.text.is_empty() { 0.0 } else { body.h.min((room - up - low - 24.0).max(60.0)) }; let max = (body.h - see).max(0.0); let boxed = if see > 0.0 { see + 24.0 } else { 0.0 }; let h = up + boxed + low; let at = scroll.clamp(0.0, max);
        let mut pic = fresh(a, old, w + 2.0 * EDGE, h + 2.0 * EDGE, s)?; let by = EDGE + h - 16.0 - 58.0; let mid = x + inner / 2.0; let (yes, no) = ([x, by, mid - 5.0, by + 38.0], [mid + 5.0, by, x + inner, by + 38.0]);
        pic.paint(pane(h), 20.0, k, lit, [x + n / 2.0, EDGE + 14.0 + n / 2.0, 210.0], |p| {
            p.text(&head, hx, EDGE + 16.0, k.attn); p.text(&title, hx, EDGE + 19.0 + head.h, k.text); let y = EDGE + up; if see > 0.0 { p.fill([x, y, x + inner, y + boxed], 11.0, k.raised, 0.92); p.frame([x, y, x + inner, y + boxed], 11.0, k.line, 0.45, 1.0); long(p, &body, [x + 14.0, y + 12.0, x + inner - 26.0, y + 12.0 + see], at, max, k, k.text) }
            let y = y + boxed + 12.0; p.text(&foot, x, y, k.dim); p.text(&tail, x, y + foot.h + 4.0, k.faint); if let Some(t) = &say { p.text(t, x, EDGE + h - 16.0 - t.h, k.attn); return }
            if may { button(a, p, yes, "Allow once", k.attn, k.on_attn, true, k.line) } else { button(a, p, yes, if max > 0.5 && at < max - 1.0 { "Scroll to the end first" } else { "Allow once" }, k.attn, k.faint, false, k.line) } button(a, p, no, "Do not allow", k.attn, k.text, false, k.line);
            for (r, t) in [(yes, "Ctrl + Alt + Y"), (no, "Ctrl + Alt + N")] { if let Ok(t) = a.text(t, 11.5, false, 200.0, Fit::One) { p.text(&t, (r[0] + r[2] - t.w) / 2.0, by + 42.0, k.faint) } }
        })?;
        let mut zones = vec![]; if say.is_none() { if may { zones.push((Id::Yes, yes)) } zones.push((Id::No, no)) } zones.push((Id::Body, pane(h))); return Ok(Out { pic, core: [x - 4.0, EDGE + 10.0, n.max(0.0)], zones, max })
    }
    let words = a.text(&v.words, 13.5, false, side, Fit::Lines(2))?; let list = rows(a, &v.steps, inner)?; let before = a.text(&if v.earlier > 0 { format!("{} earlier {} done", v.earlier, if v.earlier == 1 { "step" } else { "steps" }) } else { String::new() }, 12.0, false, inner, Fit::One)?; let ans = a.text(&v.answer, 13.5, false, inner, Fit::Lines(if v.kind == Kind::Done { 8 } else { 4 }))?; let foot = a.text(&v.foot, 12.0, false, inner, Fit::One)?;
    let gap = |on: bool, h: f32| if on { h } else { 0.0 }; let up = (18.0 + head.h + 2.0 + words.h).max(n + 14.0); let h = up + 10.0 + gap(v.earlier > 0, before.h + 6.0) + gap(!list.is_empty(), tall(&list) + 4.0) + gap(!v.answer.is_empty(), ans.h + 10.0) + gap(!v.foot.is_empty(), foot.h + 8.0) + 6.0; let mut pic = fresh(a, old, w + 2.0 * EDGE, h + 2.0 * EDGE, s)?;
    pic.paint(pane(h), 18.0, k, lit, [x + n / 2.0 - 4.0, EDGE + 8.0 + n / 2.0, 190.0], |p| {
        p.text(&head, hx, EDGE + 18.0, if v.kind == Kind::Done && !v.bad { k.ok } else { lit }); p.text(&words, hx, EDGE + 20.0 + head.h, k.dim); let mut y = EDGE + up + 10.0; if v.earlier > 0 { p.text(&before, x + 22.0, y, k.faint); y += before.h + 6.0 } if !list.is_empty() { y = put(p, &list, x, y, k) + 4.0 }
        if !v.answer.is_empty() { p.text(&ans, x, y, if v.bad { k.attn } else { k.text }); y += ans.h + 10.0 } if !v.foot.is_empty() { p.line(x, y - 2.0, x + inner, y - 2.0, k.line, 0.28, 1.0); p.text(&foot, x, y + 4.0, k.faint) }
    })?; Ok(Out { pic, core: [x - 6.0, EDGE + 8.0, n.max(0.0)], zones: vec![], max: 0.0 })
}

/* ---------- where Jarvis is about to click or type ---------- */
/// Room around the target for the corners, and above it for the words.
pub const ROOM: f32 = 34.0;
/// `w`, `h`: the target in points. `near`: 0 = still far out, 1 = right around it.
pub fn mark(a: &Art, old: Option<Pic>, s: f32, k: &Look, c: Rgb, w: f32, h: f32, what: &str, near: f32) -> Result<Pic> {
    let t = a.text(what, 12.5, true, 340.0, Fit::One)?; let wide = (w + 2.0 * ROOM).max(t.w + 24.0 + ROOM); let mut pic = fresh(a, old, wide, h + 2.0 * ROOM, s)?; let d = 5.0 + 20.0 * (1.0 - near) * (1.0 - near); let r = [ROOM - d, ROOM - d, ROOM + w + d, ROOM + h + d]; let n = (w.min(h) * 0.4 + d).clamp(7.0, 22.0);
    pic.clear(|p| {
        for i in 0..4 { let g = i as f32 * 2.0 + 1.0; p.frame([r[0] - g, r[1] - g, r[2] + g, r[3] + g], 6.0 + g, c, 0.10 * near, 2.0) } p.fill(r, 5.0, c, 0.07);
        for (x, y, dx, dy) in [(r[0], r[1], 1.0, 1.0), (r[2], r[1], -1.0, 1.0), (r[0], r[3], 1.0, -1.0), (r[2], r[3], -1.0, -1.0)] { for (th, c, al) in [(5.0, k.bg, 0.55), (2.6, c, 1.0)] { p.line(x - dx * th / 2.0, y, x + dx * n, y, c, al, th); p.line(x, y - dy * th / 2.0, x, y + dy * n, c, al, th) } }
        if !what.is_empty() { let y = r[1] - 4.0 - 23.0; let y = y.max(0.0); p.fill([r[0], y, r[0] + t.w + 18.0, y + 22.0], 7.0, k.bg, 0.95); p.frame([r[0] + 0.5, y + 0.5, r[0] + t.w + 17.5, y + 21.5], 7.0, c, 0.8, 1.0); p.text(&t, r[0] + 9.0, y + 2.0, k.text) }
    })?; Ok(pic)
}
/// A strip of light along one side of the screen. `side`: 0 top, 1 bottom, 2 left, 3 right.
pub fn strip(a: &Art, side: usize, w: i32, h: i32, c: Rgb) -> Result<Pic> {
    let mut p = Pic::new(a, w, h, 1.0)?; let deep = if side < 2 { h } else { w } as f32; let long = if side < 2 { w } else { h } as f32; let px = p.px();
    for y in 0..h { for x in 0..w { let (d, l) = match side { 0 => (y, x), 1 => (h - 1 - y, x), 2 => (x, y), _ => (w - 1 - x, y) }; let f = 1.0 - (d as f32 + 0.5) / deep; let mid = 1.0 - ((l as f32 / long) * 2.0 - 1.0).abs().powi(3) * 0.35; px[(y * w + x) as usize] = crate::glow::px(c, if d == 0 { 0.85 * mid } else { f * f * f * 0.42 * mid }) } } Ok(p)
}
