//! The small Jarvis on the desktop: the mind of the page (web/src/core) in small, worked out here by the processor. It turns into what it is doing.
//! Nothing of Windows is in here. A picture is premultiplied BGRA, one u32 per pixel, see-through where nothing is.
use crate::glow::{over, px, smooth, Brain, Rnd, PLACES, V};
use std::f32::consts::{PI, TAU};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Mood { Asleep, Idle, Listen, Think, Speak, Work, Ask, Offline }
/// What the points become. Every one is a shape of its own, so nobody needs the colours.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Tool { Brush, Note, Lens, Film, Mail, Code, Page, Cube, Pointer, Eye, Tick, Question, Letter }
pub const TOOLS: [Tool; 13] = [Tool::Brush, Tool::Note, Tool::Lens, Tool::Film, Tool::Mail, Tool::Code, Tool::Page, Tool::Cube, Tool::Pointer, Tool::Eye, Tool::Tick, Tool::Question, Tool::Letter];
/// From the name of a tool, or from what stands in a step. None: he only thinks.
pub fn tool_of(name: &str, words: &str) -> Option<Tool> {
    let w = words.to_lowercase(); let any = |t: &str, l: &[&str]| l.iter().any(|x| t.split(|c: char| !c.is_alphanumeric()).any(|y| y == *x));
    if any(name, &["paint"]) { return Some(Tool::Brush) } if any(name, &["blender", "scene"]) { return Some(Tool::Cube) } if any(name, &["mail"]) { return Some(Tool::Mail) } if any(name, &["video", "ffmpeg", "media"]) && !name.starts_with("media") { return Some(Tool::Film) } if matches!(name, "media_control" | "now_playing" | "set_volume") { return Some(Tool::Note) }
    if any(name, &["camera", "look"]) && !name.starts_with("screen") { return Some(Tool::Eye) } if any(name, &["code", "project", "command", "improve", "update", "mcp"]) { return Some(Tool::Code) } if any(name, &["search", "find", "web", "page", "history", "memory"]) && !name.starts_with("draw") { return Some(Tool::Lens) }
    if any(name, &["file", "files", "folder", "document", "presentation", "slides", "table", "note", "notes", "artifact", "clipboard", "downloads", "poster"]) { return Some(Tool::Page) }
    if any(&w, &["paint", "draw", "brush", "colour", "color"]) { return Some(Tool::Brush) } if any(&w, &["blender", "cube", "sculpt"]) { return Some(Tool::Cube) } if any(&w, &["song", "songs", "music", "play", "spotify", "gaana", "volume"]) { return Some(Tool::Note) } if any(&w, &["video", "film", "reel"]) { return Some(Tool::Film) } if any(&w, &["mail", "email", "gmail", "outlook"]) { return Some(Tool::Mail) } if any(&w, &["search", "find", "google"]) { return Some(Tool::Lens) }
    if name.starts_with("screen") { Some(Tool::Pointer) } else { None }
}

/// Colours of the mind, in the light the chip counts in. On a bright theme he keeps his own light: over other programs dark lines are lost.
struct Dye { cool: V, w: [V; 3], attn: V, blocks: bool }
fn lin(x: u32) -> V { [16, 8, 0].map(|s| ((x >> s & 255) as f32 / 255.0).powf(2.2)) }
fn dye(theme: &str) -> Dye { let d = |c, a, b, e, t, blocks| Dye { cool: lin(c), w: [lin(a), lin(b), lin(e)], attn: lin(t), blocks }; match theme { "vigil" => d(0xa9c0d6, 0x1fae7a, 0x59e0a7, 0xeafff5, 0xff8a1f, false), "crimson" => d(0xc98d88, 0xff1a16, 0xff5a36, 0xffd9c0, 0xffd23f, true), _ => d(0xcfbce0, 0xff653b, 0xffae59, 0xffefce, 0xff6a3c, false) } }

/* ---------- shapes ---------- */
const G: usize = 220;
/// A small sheet from -1 to 1 where a shape is painted, x to the right and y down.
struct Sheet { c: Vec<Option<V>> }
impl Sheet {
    fn put(&mut self, c: Option<V>, f: impl Fn(f32, f32) -> bool) { for j in 0..G { for i in 0..G { let (x, y) = ((i as f32 + 0.5) / G as f32 * 2.0 - 1.0, (j as f32 + 0.5) / G as f32 * 2.0 - 1.0); if f(x, y) { self.c[j * G + i] = c } } } }
    fn line(&mut self, c: V, thick: f32, l: &[[f32; 2]]) { self.put(Some(c), |x, y| l.windows(2).any(|w| { let (dx, dy) = (w[1][0] - w[0][0], w[1][1] - w[0][1]); let t = (((x - w[0][0]) * dx + (y - w[0][1]) * dy) / (dx * dx + dy * dy).max(1e-9)).clamp(0.0, 1.0); (x - w[0][0] - dx * t).hypot(y - w[0][1] - dy * t) < thick / 2.0 })) }
    fn area(&mut self, c: Option<V>, l: &[[f32; 2]]) { self.put(c, |x, y| { let mut on = false; let mut j = l.len() - 1; for i in 0..l.len() { if (l[i][1] > y) != (l[j][1] > y) && x < (l[j][0] - l[i][0]) * (y - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0] { on = !on } j = i } on }) }
    fn oval(&mut self, c: V, x0: f32, y0: f32, a: f32, b: f32, turn: f32) { let (s, k) = turn.sin_cos(); self.put(Some(c), |x, y| { let (x, y) = (x - x0, y - y0); ((x * k + y * s) / a).hypot((y * k - x * s) / b) < 1.0 }) }
    fn ring(&mut self, c: V, x0: f32, y0: f32, r: f32, thick: f32) { self.put(Some(c), |x, y| ((x - x0).hypot(y - y0) - r).abs() < thick / 2.0) }
    fn frame(&mut self, c: V, r: [f32; 4], k: f32, thick: f32) { self.put(Some(c), |x, y| { let d = crate::glow::round(x, y, r, k); d < thick / 2.0 && d > -thick / 2.0 }) }
    fn block(&mut self, c: V, r: [f32; 4], k: f32) { self.put(Some(c), |x, y| crate::glow::round(x, y, r, k) < 0.0) }
}
/// The shape as places and colours for the points. A colour below zero in front stands for the warning colour, as strong as the second number says.
fn form(t: Tool, n: usize) -> Vec<(V, V)> {
    let mut r = Rnd(99); if t == Tool::Question {
        let mut h: Vec<V> = (0..=26).map(|i| { let a = PI * (1.02 - i as f32 / 26.0 * 1.28); [a.cos() * 0.42, 0.42 + a.sin() * 0.39, 0.0] }).collect(); let e = h[26]; h.extend([[e[0] * 0.62, e[1] - 0.17, 0.0], [0.03, -0.14, 0.0], [0.0, -0.36, 0.0]]); let long: Vec<f32> = h.windows(2).map(|w| (w[1][0] - w[0][0]).hypot(w[1][1] - w[0][1])).collect(); let all: f32 = long.iter().sum();
        return (0..n).map(|_| { let mut j = |k: f32| (r.n() + r.n() + r.n() - 1.5) * k; let o = [j(0.062), j(0.062), j(0.12)]; let c = [-1.0, 0.3 + 0.5 * r.n(), 0.0]; if r.n() < 0.08 { return ([o[0] * 1.5, -0.7 + o[1] * 1.5, o[2]], c) } let mut k = r.n() * all; let mut i = 0; while i + 1 < long.len() && k > long[i] { k -= long[i]; i += 1 } let u = (k / long[i].max(1e-6)).min(1.0); ([h[i][0] + (h[i + 1][0] - h[i][0]) * u + o[0], h[i][1] + (h[i + 1][1] - h[i][1]) * u + o[1], o[2]], c) }).collect()
    }
    let (a, v, p, w) = (lin(0xffb27c), lin(0xcbb8f0), lin(0xff7a4a), lin(0xf6efe8)); let mut s = Sheet { c: vec![None; G * G] };
    match t {
        Tool::Brush => { let (sn, cs) = 0.72f32.sin_cos(); let q = |l: &[[f32; 2]]| l.iter().map(|k| { let (x, y) = (k[0], k[1] + 0.04); [x * cs - y * sn, x * sn + y * cs] }).collect::<Vec<_>>();
            s.area(Some(v), &q(&[[-0.045, -0.89], [0.0, -0.94], [0.045, -0.89], [0.1, 0.05], [-0.1, 0.05]])); s.area(Some(w), &q(&[[-0.115, 0.09], [0.115, 0.09], [0.115, 0.27], [-0.115, 0.27]])); s.area(Some(p), &q(&[[-0.115, 0.31], [-0.17, 0.42], [-0.18, 0.54], [-0.12, 0.68], [0.03, 0.86], [0.07, 0.72], [0.15, 0.56], [0.17, 0.43], [0.115, 0.31]])) }
        Tool::Note => { s.oval(p, -0.41, 0.54, 0.25, 0.18, -0.35); s.oval(p, 0.44, 0.39, 0.25, 0.18, -0.35); s.line(v, 0.1, &[[-0.21, 0.5], [-0.21, -0.55]]); s.line(v, 0.1, &[[0.64, 0.35], [0.64, -0.72]]); s.area(Some(a), &[[-0.26, -0.59], [0.69, -0.8], [0.69, -0.52], [-0.26, -0.31]]) }
        Tool::Lens => { s.ring(a, -0.15, -0.15, 0.49, 0.13); s.line(v, 0.19, &[[0.31, 0.31], [0.71, 0.71]]); s.put(Some(v), |x, y| ((x + 0.15).hypot(y + 0.15) - 0.32).abs() < 0.022 && x < -0.2 && y < -0.1) }
        Tool::Film => { s.block(v, [-0.75, -0.28, 0.75, 0.7], 0.1); s.area(None, &[[-0.18, -0.07], [-0.18, 0.49], [0.33, 0.21]]); let (sn, cs) = (-0.2f32).sin_cos(); for i in 0..5 { let k = i as f32 * 0.3; let q: Vec<[f32; 2]> = [[k + 0.04, -0.22], [k + 0.26, -0.22], [k + 0.2, 0.0], [k - 0.02, 0.0]].iter().map(|e| [-0.75 + e[0] * cs - e[1] * sn, -0.36 + e[0] * sn + e[1] * cs]).collect(); s.area(Some(if i % 2 == 1 { w } else { p }), &q) } }
        Tool::Mail | Tool::Letter => { s.frame(v, [-0.8, -0.54, 0.8, 0.54], 0.13, 0.1); s.line(a, 0.1, &[[-0.73, -0.45], [0.0, 0.15], [0.73, -0.45]]) }
        Tool::Code => { s.line(v, 0.15, &[[-0.42, -0.44], [-0.84, 0.0], [-0.42, 0.44]]); s.line(v, 0.15, &[[0.42, -0.44], [0.84, 0.0], [0.42, 0.44]]); s.line(p, 0.13, &[[0.16, -0.62], [-0.16, 0.62]]) }
        Tool::Page => { s.line(v, 0.09, &[[-0.54, -0.8], [0.22, -0.8], [0.56, -0.46], [0.56, 0.8], [-0.54, 0.8], [-0.54, -0.8]]); s.area(Some(a), &[[0.2, -0.8], [0.56, -0.44], [0.2, -0.44]]); for (i, k) in [-0.14, 0.14, 0.42].iter().enumerate() { s.line(if i == 1 { w } else { p }, 0.08, &[[-0.3, *k], [if i == 2 { 0.08 } else { 0.32 }, *k]]) } }
        Tool::Cube => { let (t0, l0, r0, m) = ([0.0, -0.84], [-0.72, -0.44], [0.72, -0.44], [0.0, -0.04]); let (lb, rb, mb) = ([-0.72, 0.4], [0.72, 0.4], [0.0, 0.82]); s.area(Some(a), &[t0, r0, m, l0]); s.area(Some(v), &[l0, m, mb, lb]); s.area(Some(p.map(|x| x * 0.55)), &[r0, m, mb, rb]); for l in [[l0, m], [r0, m], [m, mb]] { s.line(w, 0.035, &l) } }
        Tool::Pointer => { s.area(Some(v), &[[-0.42, -0.84], [0.62, 0.16], [0.13, 0.2], [0.4, 0.74], [0.16, 0.86], [-0.1, 0.32], [-0.42, 0.62]]) }
        Tool::Eye => { s.put(Some(v), |x, y| { let k = (1.0 - (x / 0.92).powi(2)).max(0.0) * 0.56; x.abs() < 0.92 && (y.abs() - k).abs() < 0.055 }); s.ring(a, 0.0, 0.0, 0.28, 0.12); s.oval(p, 0.0, 0.0, 0.13, 0.13, 0.0) }
        Tool::Tick => { let g = lin(0x8fd6a6); s.line(g, 0.2, &[[-0.6, 0.06], [-0.18, 0.5], [0.66, -0.46]]) }
        Tool::Question => {}
    }
    let on = |i: i32, j: i32| i >= 0 && j >= 0 && i < G as i32 && j < G as i32 && s.c[j as usize * G + i as usize].is_some(); let mut all = vec![]; let mut rim = vec![];
    for j in 0..G as i32 { for i in 0..G as i32 { if on(i, j) { all.push((i, j)); let own = s.c[j as usize * G + i as usize]; if [(1, 0), (-1, 0), (0, 1), (0, -1)].iter().any(|d| !on(i + d.0, j + d.1) || s.c[(j + d.1) as usize * G + (i + d.0) as usize] != own) { rim.push((i, j)) } } } }
    (0..n).map(|_| { let edge = r.n() < 0.42; let l = if edge { &rim } else { &all }; let (i, j) = l[(r.n() * l.len() as f32) as usize % l.len()]; let z = if edge { r.n() * 2.0 - 1.0 } else if r.n() < 0.5 { 1.0 } else { -1.0 }; let k = (if edge { 1.25 } else { 0.30 + 0.35 * r.n() }) * (0.5 + r.n() * 0.9) * 1.5; let c = s.c[j as usize * G + i as usize].unwrap_or(w);
        ([(i as f32 + r.n()) / G as f32 * 2.0 - 1.0, 1.0 - (j as f32 + r.n()) / G as f32 * 2.0, z * 0.13 + (r.n() - 0.5) * 0.02], if t == Tool::Letter { [-1.0, 0.45 * k, 0.0] } else { c.map(|x| x * k) }) }).collect()
}

/* ---------- the mind ---------- */
struct Dot { p: V, n: V, w: f32, a: f32, b: f32 }
const DOTS: usize = 24_000; const THREADS: usize = 420; const BENDS: usize = 16;
const MORPH: f32 = 0.75; const HOP: f32 = 0.7; const DIST: f32 = 3.4;
#[derive(Clone, Copy)]
struct Look { act: f32, turn: f32, tilt: f32, gain: f32, loose: f32 }
fn look(m: Mood) -> Look { let l = |act, turn, tilt, gain, loose| Look { act, turn, tilt, gain, loose }; match m { Mood::Asleep => l(0.0, -0.3, 0.1, 0.62, 0.0), Mood::Idle => l(0.15, -0.3, 0.1, 1.0, 0.0), Mood::Listen => l(0.3, 0.12, 0.04, 1.0, 0.0), Mood::Think => l(1.0, 0.28, 0.12, 1.0, 0.0), Mood::Speak => l(0.4, -0.34, 0.06, 1.0, 0.0), Mood::Work => l(0.8, 0.0, 0.1, 1.0, 0.0), Mood::Ask => l(0.0, -0.2, 0.1, 1.0, 0.0), Mood::Offline => l(0.0, 0.1, 0.1, 0.55, 0.8) } }
/// Several jobs at once: one small mind each. Place of each, and how big they are. The same as on the page.
fn crowd(c: usize) -> (Vec<[f32; 2]>, f32) { let rows = if c > 3 { 2 } else { 1 }; let per = c.div_ceil(rows); let gap = if per == 1 { 0.0 } else { (1.62 / (per - 1) as f32).min(0.86) }; ((0..c).map(|i| { let row = i / per; let here = if row == rows - 1 { c - per * (rows - 1) } else { per }; [((i - row * per) as f32 - (here - 1) as f32 / 2.0) * gap, if rows == 1 { 0.08 } else if row == 1 { -0.4 } else { 0.46 }] }).collect(), if c == 1 { 0.62 } else { (gap * 0.43).min(0.37) }) }

pub struct Pal {
    brain: Brain, dots: Vec<Dot>, lines: Vec<[f32; 5]>, at: [V; 7], pub mood: Mood, l: Look, time: f32, /** burning places and for how long */ fires: Vec<(V, f32)>, last: (usize, f32), hop: Option<(V, V, f32)>, beat: f32, turn: usize, phase: f32, spots: [(i64, V); 6],
    want: Option<Tool>, has: Option<Tool>, form: Vec<(V, V)>, /** 0 = the mind, 1 = the shape */ mix: f32, level: f32, jobs: usize, many: f32, crowd: (Vec<[f32; 2]>, f32), light: Vec<V>, mips: Vec<(usize, Vec<V>)>, dark: Vec<f32>, gamma: Vec<f32>, sine: Vec<f32>,
}
fn dist2(a: V, b: V) -> f32 { let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; d[0] * d[0] + d[1] * d[1] + d[2] * d[2] }
impl Pal {
    pub fn new() -> Pal {
        let br = Brain::new(); let mut r = Rnd(4242); let mut dots = Vec::with_capacity(DOTS);
        while dots.len() < DOTS { let q = r.n(); let (p, n, w) = if q < 0.87 { loop { let d = r.dir(); let lobe = r.n() < 0.2; let side = if r.n() < 0.5 { 1.0 } else { -1.0 }; let (p, n, mut v) = br.skin([d[0], d[1], d[2].abs()], side, lobe); if !lobe && p[1] < -0.02 && (p[0] + 0.1).abs() < 0.45 { v *= 0.25 } if r.n() <= 0.03 + 0.97 * v * v { break (p, n, 0.08 + 0.92 * v) } } }
            else if q < 0.97 { let d = r.dir(); ([0.62 + d[0] * 0.31, -0.4 + d[1] * 0.2, d[2] * 0.42], d, 0.05 + 0.95 * (0.5 + 0.5 * ((d[1] * 0.8 + d[0] * 0.25) * 34.0).sin()).powi(2)) }
            else { let t = r.n(); let (s, c) = (r.n() * TAU).sin_cos(); let k = 0.115 - t * 0.035; ([0.26 + t * 0.13 + c * k, -0.36 - t * 0.62, s * k], [c, 0.0, s], 0.4 * (1.0 - t)) };
            let l = (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt().max(1e-6); dots.push(Dot { p, n: n.map(|v| v / l), w, a: r.n(), b: r.n() }) }
        let mut lines = Vec::with_capacity(THREADS * BENDS); for _ in 0..THREADS {
            let (d, e) = (r.dir(), r.dir()); let same = r.n() < 0.55; let s1 = if r.n() < 0.5 { 1.0 } else { -1.0 }; let a = br.skin([d[0], d[1], d[2].abs() * 0.9], s1, false).0; let b = br.skin(if same { [d[0] * 0.4 + e[0], d[1] * 0.4 + e[1], e[2].abs() * 0.9] } else { [e[0] - d[0] * 0.3, e[1], e[2].abs() * 0.9] }, if same { s1 } else { -s1 }, false).0; let own = r.n();
            let mid = [(a[0] + b[0]) * 0.22 + 0.08, (a[1] + b[1]) * 0.16 + if same { 0.04 } else { 0.12 }, if same { s1 * 0.12 } else { 0.0 }];
            for k in 0..BENDS { let x = k as f32 / (BENDS - 1) as f32; let u = 1.0 - x; let wave = (x * 9.0 + own * 40.0).sin() * 0.012; let c: V = std::array::from_fn(|k| u * u * u * a[k] * 0.97 + 3.0 * u * u * x * (mid[k] * 0.75 + a[k] * 0.25) + 3.0 * u * x * x * (mid[k] * 0.75 + b[k] * 0.25) + x * x * x * b[k] * 0.97); lines.push([c[0] + wave, c[1] + wave * 0.7, c[2], x, own]) } }
        let at = std::array::from_fn(|i| br.skin(PLACES[i], 1.0, i == 1 || i == 6).0);
        Pal { brain: br, dots, lines, at, mood: Mood::Idle, l: look(Mood::Idle), time: 3.0, fires: vec![], last: (3, -99.0), hop: None, beat: 0.0, turn: 0, phase: 0.35, spots: [(-1, [0.0; 3]); 6], want: None, has: None, form: vec![], mix: 0.0, level: 0.0, jobs: 0, many: 0.0, crowd: (vec![], 0.37), light: vec![], mips: vec![], dark: vec![], gamma: (0..=1024).map(|i| (i as f32 / 1024.0).powf(1.0 / 2.2)).collect(), sine: (0..1024).map(|i| (i as f32 / 1024.0 * TAU).sin()).collect() }
    }
    /// What he does now. `jobs`: more than one helper at work.
    pub fn be(&mut self, m: Mood, t: Option<Tool>, jobs: usize) {
        if m != self.mood { self.mood = m; let p = match m { Mood::Listen => 1, Mood::Speak => 2, Mood::Think => 3, Mood::Work => 5, Mood::Ask => 4, _ => 6 }; if !matches!(m, Mood::Asleep | Mood::Offline) { self.think(p) } }
        self.want = t; let jobs = jobs.min(8); if jobs != self.jobs { if jobs > 1 { self.crowd = crowd(jobs) } self.jobs = jobs }
    }
    /// The work got further: the light runs to another place.
    pub fn next(&mut self) { self.turn += 1; self.think([3, 0, 5, 4, 6][self.turn % 5]) }
    fn think(&mut self, p: usize) { let near = self.time - self.last.1 < 12.0 && self.last.0 != p; let from = self.last.0; self.last = (p, self.time); if near { self.hop = Some((self.at[from], self.at[p], 0.0)) } self.fires.push((self.at[p], if near { -HOP * 0.85 } else { 0.0 })); if self.fires.len() > 6 { self.fires.remove(0); } }
    /// Nothing is on its way any more: the next picture is the same as this one.
    pub fn settled(&self) -> bool { let up = self.want.is_some() && self.want == self.has; self.mix == if up { 1.0 } else { 0.0 } && (up || self.want.is_none()) }
    pub fn step(&mut self, dt: f32) {
        let k = |r: f32| 1.0 - (-dt * r).exp(); let t = look(self.mood); let e = k(2.4); let l = &mut self.l; for (a, b) in [(&mut l.act, t.act), (&mut l.turn, t.turn), (&mut l.tilt, t.tilt), (&mut l.gain, t.gain), (&mut l.loose, t.loose)] { *a += (b - *a) * e } self.time += dt; let now = self.time;
        if self.want.is_some() && self.want != self.has && self.mix <= 0.0 { self.has = self.want; self.form = form(self.has.unwrap_or(Tool::Tick), DOTS) } let up = self.want.is_some() && self.want == self.has; self.mix = (self.mix + if up { dt } else { -dt * if self.want.is_some() { 2.0 } else { 1.0 } } / MORPH).clamp(0.0, 1.0); if self.mix <= 0.0 && !up { self.has = None }
        let many = if self.jobs > 1 { 1.0 } else { 0.0 }; self.many += (many - self.many) * k(3.4); if self.many < 0.002 { self.many = 0.0 }
        // Nobody tells this program how loud it is. That somebody speaks is true, so it moves like speech.
        let loud = if matches!(self.mood, Mood::Listen | Mood::Speak) { 0.55 + 0.45 * (now * 9.0).sin() * (now * 3.7).sin() } else { 0.0 }; self.level += (loud - self.level) * k(9.0);
        for f in &mut self.fires { f.1 += dt } self.fires.retain(|f| f.1 < 5.0); if let Some(h) = &mut self.hop { h.2 += dt / HOP; if h.2 >= 1.0 { self.hop = None } }
        if matches!(self.mood, Mood::Think | Mood::Work) { self.beat += dt; if self.beat > 0.8 { self.beat = 0.0; self.next() } }
    }
    /// The end of every movement at once, for a computer that shall not move things.
    pub fn settle(&mut self) { for _ in 0..12 { self.step(0.4) } self.level = 0.0; }

    /// Draws into a square of `n` pixels, `r` pixels for half the length of the mind. `s`: how big a point of the screen is.
    pub fn draw(&mut self, out: &mut [u32], n: usize, r: f32, s: f32, theme: &str) {
        let d = dye(theme); let (time, m) = (self.time, self.mix); let half = n as f32 / 2.0; self.light.clear(); self.light.resize(n * n, [0.0; 3]); let sine = std::mem::take(&mut self.sine); let sin = |x: f32| sine[(x * (1024.0 / TAU)).floor() as i64 as usize & 1023];
        // Own thoughts, then small sparks: few at rest, many while he thinks.
        let beat = (2.6 - 1.9 * self.l.act.min(1.0)) * 6.0; let mut fire: Vec<(V, f32, f32)> = self.fires.iter().filter(|f| f.1 > 0.0).map(|f| (f.0, f.1, 0.0)).collect();
        if !matches!(self.mood, Mood::Asleep | Mood::Offline) { self.phase = time / beat; for k in 0..6usize { let x = self.phase + k as f32 / 6.0; let i = x.floor() as i64; if self.spots[k].0 != i { let mut q = Rnd(((k as i64 * 57 + i) * 7919 + 13) as u32); q.n(); let a = q.n() * TAU; let z = 0.15 + 0.85 * q.n(); let c = (1.0 - z * z).sqrt(); let side = if q.n() < 0.75 { 1.0 } else { -1.0 }; self.spots[k] = (i, self.brain.skin([c * a.cos(), c * a.sin(), z], side, false).0) } let age = (x - i as f32) * beat; if age < 5.0 { fire.push((self.spots[k].1, age, 0.0)) } } }
        // Counted once for all points: how strong the place still glows, and how strong its ring is.
        let fire: Vec<(V, f32, f32, f32)> = fire.into_iter().map(|(p, w, _)| (p, w * 0.95, (-w * 1.15).exp() * (w * 9.0).min(1.0), 0.75 * (-w * 2.3).exp())).collect();
        let heat = |p: V, who: usize, many: usize| { let mut h = 0.0; for (i, f) in fire.iter().enumerate() { if many > 0 && i % many != who { continue } let q = dist2(p, f.0); if q < 0.34 { h += (-q * 19.0).exp() * f.2 } if f.3 > 0.01 { let e = q.sqrt(); let g = (e - f.1) / 0.055; if g.abs() < 2.3 { h += f.3 * (-g * g).exp() * smooth(0.0, 0.12, e) } } } h };
        let warm = |h: f32| -> V { let (a, b, t) = if h < 0.5 { (d.w[0], d.w[1], h * 2.0) } else { (d.w[1], d.w[2], (h - 0.5).min(1.0)) }; std::array::from_fn(|k| h * (a[k] + (b[k] - a[k]) * t)) };
        let still = if self.mood == Mood::Asleep { 0.0 } else { 1.0 }; let (sy, cy) = (self.l.turn + (time * 0.33).sin() * 0.15 * still).sin_cos(); let (sp, cp) = (self.l.tilt + (time * 0.27 + 1.0).sin() * 0.04 * still).sin_cos(); let b = 1.0 + (time * 1.5).sin() * 0.006;
        let turn = |p: V| -> V { let z = cy * p[2] - sy * p[0]; [(cy * p[0] + sy * p[2]) * b, (cp * p[1] - sp * z) * b, (sp * p[1] + cp * z) * b] };
        let unit = r / 315.0; let gain = self.l.gain * (1.0 + self.level * 0.35) * (52_000.0 / DOTS as f32).sqrt() * (1.0 + 0.9 * (1.0 - m)); let voice = if self.mood == Mood::Speak { self.at[2] } else { self.at[1] }; let jobs = if self.many > 0.0 { self.crowd.0.len() } else { 0 }; let many = self.many;
        let light = &mut self.light;
        for (i, o) in self.dots.iter().enumerate() {
            let e = ((m * 1.0 - o.a * 0.55) / 0.45).clamp(0.0, 1.0); let g = e * e * (3.0 - 2.0 * e); let go = if g > 0.0 && g < 1.0 { sin(PI * g) } else { 0.0 }; let who = if jobs > 0 { ((o.a * jobs as f32) as usize).min(jobs - 1) } else { 0 };
            let nor = turn(o.n); let face = nor[2]; let see = 0.012 + 0.988 * smooth(-0.12, 0.3, face); let mut p = o.p; let mut hot = 0.0; if g < 1.0 { hot = heat(p, who, if many > 0.5 { jobs } else { 0 }) * (0.35 + o.w); if see < 0.02 && hot < 0.05 && g <= 0.0 && self.l.loose < 0.05 { continue }
                if self.level > 0.01 { let q = dist2(p, voice).sqrt(); let v = self.level * (0.02 + 0.05 * self.level) * sin(q * 17.0 - time * 9.0) * (1.0 - g); for k in 0..3 { p[k] += o.n[k] * v } } if d.blocks && g < 0.5 { p = p.map(|v| (v * 24.0 + 0.5).floor() / 24.0) } }
            let far = go * 0.24 + self.l.loose * (0.1 + 0.4 * o.b); if far > 0.002 { let q = p.map(|v| v * 0.9); let t = time * 0.6; p = [p[0] + (sin(q[1] * 2.7 + t + o.a * 6.0) + sin(q[2] * 3.1 - t + PI / 2.0)) * far, p[1] + (sin(q[2] * 2.9 + t * 1.1) + sin(q[0] * 2.3 + t + o.b * 6.0 + PI / 2.0)) * far, p[2] + (sin(q[0] * 3.3 - t) + sin(q[1] * 2.1 + t * 0.9 + PI / 2.0)) * far] }
            let mut c = [0.0; 3]; if g < 1.0 { let rim = (1.0 - face.abs()).max(0.0); let key = ((nor[0] * -0.55 + nor[1] * 0.65 + nor[2] * 0.55) / 1.0124).max(0.0); let job = if jobs > 0 { 1.0 + 0.15 * many } else { 1.0 }; let body = o.w * o.w * (0.13 + 1.25 * key * key + 0.55 * rim * rim) * see * job * (1.0 - hot.min(0.85)); let w = warm(hot); let f = 1.25 * (0.12 + 0.88 * see); for k in 0..3 { c[k] = d.cool[k] * body + w[k] * f } }
            if g > 0.0 { if let Some((q, k)) = self.form.get(i) { let k = if k[0] < 0.0 { d.attn.map(|x| x * k[1] * 1.6) } else { *k }; for j in 0..3 { p[j] += (q[j] - p[j]) * g; c[j] += (k[j] - c[j]) * g } } }
            let mut off = [0.0; 2]; if jobs > 0 { let k = 1.0 + (self.crowd.1 - 1.0) * many * (1.0 - g); p = p.map(|v| v * k); let j = self.crowd.0[who]; off = [j[0] * many * (1.0 - g), j[1] * many * (1.0 - g)] }
            // One thought leads to the next: a train of light runs through the inside from place to place.
            let mut burn = hot.min(1.0) * (1.0 - g); if let Some((a, z, u)) = self.hop { if o.b < 0.05 && m < 0.1 && many < 0.5 { let t = u * 1.45 - o.a * 0.45; if t > 0.0 && t < 1.0 { let f = (o.b * 977.0).fract(); let w = 0.045 * sin(t * PI) * (0.12 + o.a); for k in 0..3 { let c = (a[k] + z[k]) * 0.16 + [0.0, 0.12, 0.1][k]; let (e, f) = (a[k] * 0.96 + (c - a[k] * 0.96) * t, c + (z[k] * 0.96 - c) * t); p[k] = e + (f - e) * t } p[0] += sin(f * 40.0 + t * 7.0) * w; p[1] += sin(f * 70.0 + t * 6.0 + PI / 2.0) * w; p[2] += sin(f * 90.0) * w; let s = 1.25 * (1.0 - o.a).powf(1.7) + 0.07; c = warm(1.5 - o.a * 0.7).map(|v| v * s); burn = 1.0 } } }
            let v = turn(p); let z = DIST - v[2]; if z < 0.7 { continue } let q = DIST / z; let (x, y) = (half + (v[0] * q + off[0]) * r, half - (v[1] * q + off[1]) * r);
            let blur = (0.34 - v[2]).abs(); let s0 = (1.15 + burn * 1.6 + go * 0.7) * (0.65 + 0.9 * o.b * o.b) * 3.2 / z; let wide = s0 + blur * blur * 3.4; let px = wide * unit; let one = (s0 * s0 / (wide * wide)) * (px * px).min(1.0) * (0.9 + 0.3 * sin(time * (1.0 + o.b * 3.0) + o.a * 60.0)) * gain;
            spot(light, n, x, y, c.map(|v| v * one), px)
        }
        let show = (1.0 - m).powi(3) * (1.0 - many) * (1.0 - self.l.loose * 0.8) * self.l.gain; if show > 0.05 { let k = show * unit.min(1.0) * 1500.0 / THREADS as f32 * 1.6; for l in self.lines.chunks(BENDS) { let own = l[0][4]; let dir = if own > 0.5 { 1.0 } else { -1.0 }; let sp = (0.16 + 0.3 * (own * 37.0).fract()) * (0.6 + self.l.act); let runs = (own * 91.0).fract() <= 0.03 + 0.1 * self.l.act; let mut was: Option<(f32, f32)> = None;
            for q in l { let p = [q[0], q[1], q[2]]; let h = heat(p, 0, 0).min(1.4); let u = (q[3] * dir - time * sp + own * 13.0).rem_euclid(1.0); let run = if runs { u.powi(30) } else { 0.0 }; let (w, f) = (warm(h), warm(0.9)); let c: V = std::array::from_fn(|j| (d.cool[j] * 0.0035 + w[j] * 0.055 + f[j] * run * 0.42) * k); let v = turn(p); let z = DIST / (DIST - v[2]); let (x, y) = (half + v[0] * z * r, half - v[1] * z * r);
                if let Some((a, b)) = was { let far = (x - a).abs().max((y - b).abs()); let steps = far.ceil().clamp(1.0, 40.0) as usize; for i in 0..steps { let t = i as f32 / steps as f32; spot(light, n, a + (x - a) * t, b + (y - b) * t, c, 1.0) } } was = Some((x, y)) } } }
        self.sine = sine; self.finish(out, n, s)
    }
    /// Light runs out softly, then it becomes colours, on a little darkness of its own so that he can be seen on a white page too.
    fn finish(&mut self, out: &mut [u32], n: usize, s: f32) {
        let mut w = n; self.mips.resize(5, (0, vec![])); for i in 0..5 { let half = w.div_ceil(2); let (a, b) = self.mips.split_at_mut(i); let src: &[V] = if i == 0 { &self.light } else { &a[i - 1].1 }; let (m, to) = &mut b[0]; *m = half; to.clear(); to.resize(half * half, [0.0; 3]); for y in 0..half { let (y0, y1) = (y * 2, (y * 2 + 1).min(w - 1)); for x in 0..half { let (x0, x1) = (x * 2, (x * 2 + 1).min(w - 1)); let (p, q, r, t) = (src[y0 * w + x0], src[y0 * w + x1], src[y1 * w + x0], src[y1 * w + x1]); to[y * half + x] = std::array::from_fn(|k| (p[k] + q[k] + r[k] + t[k]) * 0.25) } } soften(to, half); w = half }
        for i in (0..4).rev() { let (a, b) = self.mips.split_at_mut(i + 1); let (m, to) = &mut a[i]; let (sm, small) = &b[0]; grow(small, *sm, to, *m, 0.6) }
        let (m, big) = (self.mips[0].0, std::mem::take(&mut self.mips[0].1)); grow(&big, m, &mut self.light, n, 0.8); self.mips[0].1 = big;
        let half = n as f32 / 2.0; let gamma = &self.gamma; let aces = |x: f32| ((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)).clamp(0.0, 1.0); let dn = n.div_ceil(2); self.dark.clear(); self.dark.resize(dn * dn, 0.0);
        for y in 0..n { for x in 0..n { let c = &mut self.light[y * n + x]; let top = c[0].max(c[1]).max(c[2]); if top < 0.0004 { *c = [0.0; 3]; continue } let t = aces(top); for k in c.iter_mut() { let v = aces(*k) * 0.44 + *k / top * t * 0.56; *k = gamma[(v.min(1.0) * 1024.0) as usize] } let top = c[0].max(c[1]).max(c[2]); self.dark[y / 2 * dn + x / 2] += ((top - 0.055) * 3.2).clamp(0.0, 1.0) * 0.25 } }
        let own = 1.0 - self.mix; /* the mind has gaps, so it needs more darkness than a full shape */ let r = (((2.6 + 1.2 * own) * s) as usize).max(1); let deep = 0.56 + 0.32 * own; for _ in 0..2 { boxed(&mut self.dark, dn, r) }
        for y in 0..n { let dy = y as f32 + 0.5 - half; for x in 0..n { let dx = x as f32 + 0.5 - half; let far = dx.hypot(dy) / half; let fade = if far < 0.84 { 1.0 } else { 1.0 - smooth(0.84, 1.0, far) }; let c = self.light[y * n + x]; let q = self.dark[y / 2 * dn + x / 2]; let under = (1.0 - (1.0 - q) * (1.0 - q)) * deep * fade; let top = ((c[0].max(c[1]).max(c[2]) - 0.02) / 0.98).max(0.0); out[y * n + x] = if top <= 0.0 && under < 0.002 { 0 } else { let a = top * fade; let f = 1.0 / top.max(0.02); over(px(c.map(|v| (v * f).min(1.0)), a), px([0.05, 0.035, 0.08], under)) } } }
    }
}
/// One point of light, `d` pixels wide.
fn spot(l: &mut [V], n: usize, x: f32, y: f32, c: V, d: f32) {
    if d < 1.7 { let (x, y) = (x - 0.5, y - 0.5); if x < 0.0 || y < 0.0 { return } let (i, j) = (x as usize, y as usize); if i + 1 >= n || j + 1 >= n { return } let (u, v) = (x - i as f32, y - j as f32); let e = (d * d * 0.7).max(1.0); for (o, w) in [(j * n + i, (1.0 - u) * (1.0 - v)), (j * n + i + 1, u * (1.0 - v)), ((j + 1) * n + i, (1.0 - u) * v), ((j + 1) * n + i + 1, u * v)] { let p = &mut l[o]; let w = w * e; p[0] += c[0] * w; p[1] += c[1] * w; p[2] += c[2] * w } return }
    let e = d / 2.0; let (x0, y0) = ((x - e).max(0.0) as usize, (y - e).max(0.0) as usize); let (x1, y1) = ((x + e).ceil().clamp(0.0, n as f32) as usize, (y + e).ceil().clamp(0.0, n as f32) as usize); for j in y0..y1 { for i in x0..x1 { let q = (i as f32 + 0.5 - x).hypot(j as f32 + 0.5 - y) / d; if q >= 0.5 { continue } let w = smooth(0.0, 1.0, (0.5 - q) / 0.38); let p = &mut l[j * n + i]; p[0] += c[0] * w; p[1] += c[1] * w; p[2] += c[2] * w } }
}
/// 1 2 1 along the rows and the columns.
fn soften(p: &mut [V], n: usize) { for (step, jump) in [(1, n), (n, 1)] { for j in 0..n { let mut was = p[j * jump]; for i in 0..n { let o = j * jump + i * step; let now = p[o]; let next = if i + 1 < n { p[o + step] } else { now }; p[o] = std::array::from_fn(|k| (was[k] + 2.0 * now[k] + next[k]) * 0.25); was = now } } } }
/// Adds a picture of half the size, smoothly.
fn grow(a: &[V], n: usize, to: &mut [V], m: usize, f: f32) {
    let at = |i: usize| { let x = (i as f32 + 0.5) / 2.0 - 0.5; let k = x.max(0.0) as usize; (k.min(n - 1), (k + 1).min(n - 1), (x - k as f32).max(0.0)) }; let xs: Vec<_> = (0..m).map(at).collect();
    for y in 0..m { let (j, q, v) = at(y); let (r0, r1) = (&a[j * n..(j + 1) * n], &a[q * n..(q + 1) * n]); for (o, (i, k, u)) in to[y * m..(y + 1) * m].iter_mut().zip(&xs) { let (p, q, r, t) = (r0[*i], r0[*k], r1[*i], r1[*k]); for c in 0..3 { let e = p[c] + (q[c] - p[c]) * u; let g = r[c] + (t[c] - r[c]) * u; o[c] += (e + (g - e) * v) * f } } }
}
fn boxed(p: &mut [f32], n: usize, r: usize) { let mut row = vec![0.0; n]; let k = 1.0 / (2 * r + 1) as f32; for (step, jump) in [(1, n), (n, 1)] { for j in 0..n { let o = j * jump; let mut s: f32 = (0..=r.min(n - 1)).map(|i| p[o + i * step]).sum(); for (i, q) in row.iter_mut().enumerate() { *q = s.max(0.0) * k; if i + r + 1 < n { s += p[o + (i + r + 1) * step] } if i >= r { s -= p[o + (i - r) * step] } } for i in 0..n { p[o + i * step] = row[i] } } } }

/* ---------- places ---------- */
type Area = [i32; 4];
/// Kept inside the screen: `c` is his middle, `r` how much room he needs around it.
pub fn inside(a: Area, c: (i32, i32), r: i32) -> (i32, i32) { (c.0.min(a[2] - r).max(a[0] + r), c.1.min(a[3] - r).max(a[1] + r)) }
/// Where a pane of w by h stands so that he stays in sight: above him, under him, or beside him. Always inside the screen.
pub fn beside(a: Area, c: (i32, i32), r: i32, w: i32, h: i32) -> (i32, i32) {
    let x = if c.0 > (a[0] + a[2]) / 2 { c.0 + r - w } else { c.0 - r }.min(a[2] - w).max(a[0]); if c.1 - r - h >= a[1] { return (x, c.1 - r - h) } if c.1 + r + h <= a[3] { return (x, c.1 + r) }
    let y = (c.1 + r - h).min(a[3] - h).max(a[1]); let x = if c.0 - r - w >= a[0] { c.0 - r - w } else { c.0 + r }; (x.min(a[2] - w).max(a[0]), y)
}
/// Next to the place he works on, never over it. None: there is no room.
pub fn near(a: Area, m: [i32; 4], r: i32) -> Option<(i32, i32)> {
    let gap = r / 5; let (l, t, e, b) = (m[0], m[1], m[0] + m[2], m[1] + m[3]); let mid = ((l + e) / 2, (t + b) / 2); let y = mid.1.min(a[3] - r).max(a[1] + r); let x = mid.0.min(a[2] - r).max(a[0] + r);
    [(e + gap + r, y), (l - gap - r, y), (x, t - gap - r), (x, b + gap + r)].into_iter().find(|c| c.0 - r >= a[0] && c.0 + r <= a[2] && c.1 - r >= a[1] && c.1 + r <= a[3])
}

#[cfg(test)]
mod tests {
    use super::*;
    fn one(m: Mood, t: Option<Tool>, jobs: usize, n: usize, theme: &str) -> Vec<u32> { let mut p = Pal::new(); p.be(m, t, jobs); p.settle(); let mut o = vec![0; n * n]; p.draw(&mut o, n, n as f32 * 0.295, n as f32 / 264.0, theme); o }
    #[test] fn every_shape_is_there_whole_and_its_own() {
        let n = 200; let mut seen: Vec<Vec<u32>> = vec![]; let mut all = vec![(Mood::Idle, None, 0), (Mood::Work, None, 5)]; all.extend(TOOLS.iter().filter(|t| **t != Tool::Letter).map(|t| (Mood::Work, Some(*t), 0)));
        for (m, t, j) in all { let p = one(m, t, j, n, "halcyon"); assert!(p.iter().all(|x| { let a = x >> 24; (x & 255) <= a && (x >> 8 & 255) <= a && (x >> 16 & 255) <= a }), "{t:?}: a colour over its alpha"); let on = p.iter().filter(|x| *x >> 24 > 60).count(); assert!(on > n * n / 40, "{m:?} {t:?} is hardly there: {on}"); assert!((0..n).all(|i| p[i] >> 24 < 12 && p[i * n] >> 24 < 12 && p[(n - 1) * n + i] >> 24 < 12), "{t:?} is cut off");
            for q in &seen { let same = p.iter().zip(q).filter(|(a, b)| (**a >> 24).abs_diff(**b >> 24) < 40).count(); assert!(same < n * n * 97 / 100, "{m:?} {t:?} looks like another one") } seen.push(p) }
    }
    #[test] fn a_shape_comes_and_goes() { let mut p = Pal::new(); assert!(p.settled()); p.be(Mood::Work, Some(Tool::Brush), 0); assert!(!p.settled()); for _ in 0..30 { p.step(0.033) } assert!(p.settled() && p.mix == 1.0); p.be(Mood::Work, Some(Tool::Note), 0); for _ in 0..60 { p.step(0.033) } assert!(p.has == Some(Tool::Note) && p.settled()); p.be(Mood::Idle, None, 0); for _ in 0..40 { p.step(0.033) } assert!(p.mix == 0.0 && p.settled()) }
    #[test] fn tools() {
        for (n, w, t) in [("paint_picture", "", Some(Tool::Brush)), ("build_in_blender", "", Some(Tool::Cube)), ("mail_send", "", Some(Tool::Mail)), ("make_video", "", Some(Tool::Film)), ("media_control", "", Some(Tool::Note)), ("web_search", "", Some(Tool::Lens)), ("code_edit", "", Some(Tool::Code)), ("make_presentation", "", Some(Tool::Page)), ("look_through_camera", "", Some(Tool::Eye)), ("screen_do", "Click Save", Some(Tool::Pointer)), ("screen_do", "Open Paint", Some(Tool::Brush)), ("", "play Jadugari on YouTube", Some(Tool::Note)), ("", "what time is it", None), ("calculator", "2+2", None)] { assert_eq!(tool_of(n, w), t, "{n} {w}") }
    }
    #[test] fn never_over_the_work_and_never_outside() {
        let a = [0, 0, 1920, 1032]; let r = 120; for m in [[10, 10, 80, 30], [1800, 980, 100, 40], [900, 500, 60, 20], [0, 400, 1700, 60], [1500, 0, 420, 1032]] { let c = near(a, m, r).unwrap(); assert!(c.0 - r >= 0 && c.0 + r <= 1920 && c.1 - r >= 0 && c.1 + r <= 1032); assert!(c.0 + r <= m[0] || c.0 - r >= m[0] + m[2] || c.1 + r <= m[1] || c.1 - r >= m[1] + m[3], "{m:?} {c:?}") } assert!(near(a, [0, 0, 1920, 1032], r).is_none());
        for c in [(1800, 920), (120, 120), (960, 500), (120, 900)] { for (w, h) in [(420, 300), (528, 980), (768, 118)] { let p = beside(a, c, r, w, h); assert!(p.0 >= 0 && p.1 >= 0 && p.0 + w <= 1920 && p.1 + h <= 1032, "{c:?} {p:?}") } } assert_eq!(inside(a, (5000, -40), r), (1800, 120));
    }
    /// JARVIS_LOOK=file.ppm: all of them on a dark and on a white desktop, and how long one takes.
    #[test] fn picture() { let Ok(f) = std::env::var("JARVIS_LOOK") else { return }; let n = 330; let mut l = vec![(Mood::Idle, None, 0), (Mood::Asleep, None, 0), (Mood::Think, None, 0), (Mood::Speak, None, 0), (Mood::Work, None, 5), (Mood::Offline, None, 0)]; l.extend(TOOLS.iter().map(|t| (Mood::Work, Some(*t), 0))); l.push((Mood::Idle, None, 0)); let (w, h) = (n * 5, n * 4); let mut p = vec![0u32; w * h];
        let mut pal = Pal::new(); for (i, (m, t, j)) in l.into_iter().enumerate() { pal.be(m, None, 0); pal.settle(); pal.be(m, t, j); pal.settle(); pal.next(); for _ in 0..22 { pal.step(0.033) } let mut o = vec![0; n * n]; let t0 = std::time::Instant::now(); for _ in 0..5 { pal.draw(&mut o, n, 78.0 * 1.25, 1.25, "halcyon") } eprintln!("{m:?} {t:?}: {:.1} ms", t0.elapsed().as_secs_f32() * 200.0); let (x, y) = (i % 5 * n, i / 5 * n); for b in 0..n { for a in 0..n { let q = o[b * n + a]; let back = if a + b < n || i % 2 == 0 && t.is_none() { 0xff17324f } else { 0xfffbfbfc }; p[(y + b) * w + x + a] = over(q, back) } } }
        let mut o = format!("P6 {w} {h} 255\n").into_bytes(); for x in p { o.extend([(x >> 16) as u8, (x >> 8) as u8, x as u8]) } std::fs::write(f, o).unwrap() }
}
