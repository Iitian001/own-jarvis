//! The core of light and the glass it stands on, as plain numbers: the same shapes and colours as the page (web/src/core, web/src/tokens.css), small and cheap enough to draw on a processor.
//! Nothing of Windows is in here. A picture is premultiplied BGRA, one u32 per pixel.
use crate::work::Shape;

pub type Rgb = [f32; 3];
const fn c(x: u32) -> Rgb { [(x >> 16 & 255) as f32 / 255.0, (x >> 8 & 255) as f32 / 255.0, (x & 255) as f32 / 255.0] }
#[derive(Clone, Copy, PartialEq)]
pub struct Look { pub bg: Rgb, pub raised: Rgb, pub line: Rgb, pub text: Rgb, pub dim: Rgb, pub faint: Rgb, pub accent: Rgb, pub on: Rgb, pub alt: Rgb, pub attn: Rgb, pub on_attn: Rgb, pub ok: Rgb, /** the core */ pub deep: Rgb, pub mid: Rgb, pub hot: Rgb, pub calt: Rgb, pub cattn: Rgb, /** dark lines on light glass */ pub ink: bool, /** auto mode: small blocks instead of a soft surface */ pub broken: bool }
pub fn look(theme: &str) -> Look { match theme {
    "vigil" => Look { bg: c(0x0a0c10), raised: c(0x161b23), line: c(0x5b687a), text: c(0xf0f4f8), dim: c(0xaab6c3), faint: c(0x808e9d), accent: c(0x59e0a7), on: c(0x03170e), alt: c(0xa9bccd), attn: c(0xff9a3d), on_attn: c(0x1f0f00), ok: c(0x59e0a7), deep: c(0x30405a), mid: c(0xa9bccd), hot: c(0xf6fbff), calt: c(0x59e0a7), cattn: c(0xff8a1f), ink: false, broken: false },
    "crimson" => Look { bg: c(0x0d0506), raised: c(0x1d0c0e), line: c(0x96505a), text: c(0xfbeeea), dim: c(0xc9aaa7), faint: c(0xa37f7f), accent: c(0xff5a50), on: c(0x1c0202), alt: c(0xffb48f), attn: c(0xffd23f), on_attn: c(0x1c1400), ok: c(0xffb48f), deep: c(0x5a0713), mid: c(0xff1a16), hot: c(0xffb48f), calt: c(0xa80d1c), cattn: c(0xffd23f), ink: false, broken: true },
    "daylight" => Look { bg: c(0xf4f3ee), raised: c(0xffffff), line: c(0x85877e), text: c(0x10211f), dim: c(0x465653), faint: c(0x596663), accent: c(0x1f5a60), on: c(0xffffff), alt: c(0x9c4f16), attn: c(0xb52a12), on_attn: c(0xffffff), ok: c(0x24694a), deep: c(0x14363b), mid: c(0x5b8286), hot: c(0x0b2024), calt: c(0xc0692a), cattn: c(0xc8321a), ink: true, broken: false },
    _ => Look { bg: c(0x0e0b11), raised: c(0x17131b), line: c(0x746a80), text: c(0xf6efe8), dim: c(0xb9aebb), faint: c(0x928896), accent: c(0xffb27c), on: c(0x241009), alt: c(0xcfbce0), attn: c(0xff7154), on_attn: c(0x210600), ok: c(0x8fd6a6), deep: c(0x4a3f58), mid: c(0xcfbce0), hot: c(0xffe3bd), calt: c(0xff8a4a), cattn: c(0xff6a3c), ink: false, broken: false },
} }
pub fn mix(a: Rgb, b: Rgb, t: f32) -> Rgb { [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] }
/// One pixel: `k` is the straight colour, `a` how much of it.
pub fn px(k: Rgb, a: f32) -> u32 { let a = a.clamp(0.0, 1.0); let v = |x: f32| (x.clamp(0.0, 1.0) * a * 255.0 + 0.5) as u32; (a * 255.0 + 0.5) as u32 * 0x1000000 | v(k[0]) << 16 | v(k[1]) << 8 | v(k[2]) }
/// `top` over `under`, both premultiplied.
pub fn over(top: u32, under: u32) -> u32 { let n = 255 - (top >> 24); if n == 255 { return under } if n == 0 { return top } let m = |s: u32| { let x = (under >> s & 255) * n + 128; (x + (x >> 8)) >> 8 }; let mut o = 0; for s in [0, 8, 16, 24] { o |= ((top >> s & 255) + m(s)).min(255) << s } o }

/* ---------- the glass ---------- */
/// Distance to a rounded rectangle, negative inside.
pub fn round(x: f32, y: f32, r: [f32; 4], k: f32) -> f32 { let (cx, cy) = ((r[0] + r[2]) / 2.0, (r[1] + r[3]) / 2.0); let (qx, qy) = ((x - cx).abs() - (r[2] - r[0]) / 2.0 + k, (y - cy).abs() - (r[3] - r[1]) / 2.0 + k); (qx.max(0.0).hypot(qy.max(0.0))) + qx.max(qy).min(0.0) - k }
/// A pane of dark glass with a soft shadow, a hair of light along its upper edge, and a glow at `lamp` (x, y, how far) in the colour `lit`.
#[allow(clippy::too_many_arguments)]
pub fn pane(out: &mut [u32], w: usize, h: usize, r: [f32; 4], k: f32, s: f32, l: &Look, lit: Rgb, lamp: [f32; 3]) {
    let soft = 16.0 * s; let drop = 5.0 * s; let dark = if l.ink { 0.20 } else { 0.42 }; let deep = if l.ink { 0.975 } else { 0.955 };
    for y in 0..h { let fy = y as f32 + 0.5; let row = &mut out[y * w..(y + 1) * w]; let v = ((fy - r[1]) / (r[3] - r[1]).max(1.0)).clamp(0.0, 1.0); let base = mix(l.bg, l.raised, 0.55 * (1.0 - v));
        let flat = px(base, deep); let near = (fy - lamp[1]).abs() < lamp[2]; let inside = fy > r[1] + k && fy < r[3] - k;
        for (x, p) in row.iter_mut().enumerate() { let fx = x as f32 + 0.5;
            if inside && fx > r[0] + 3.0 * s && fx < r[2] - 3.0 * s && !(near && (fx - lamp[0]).abs() < lamp[2]) { *p = flat; continue }
            let d = round(fx, fy, r, k); let a = (0.5 - d).clamp(0.0, 1.0); let mut o = 0;
            if a < 1.0 { let q = round(fx, fy - drop, r, k); let z = (1.0 - q.max(0.0) / soft).clamp(0.0, 1.0); o = px([0.0; 3], dark * z * z * z) }
            if a > 0.0 { let g = (1.0 - (fx - lamp[0]).hypot(fy - lamp[1]) / lamp[2].max(1.0)).max(0.0); let mut t = mix(base, lit, g * g * if l.ink { 0.10 } else { 0.17 });
                let rim = (1.0 - (d + 0.75 * s).abs() / (0.85 * s)).clamp(0.0, 1.0); t = mix(t, mix(l.line, lit, 0.35 + 0.5 * g), rim * (0.75 - 0.35 * v)); o = over(px(t, a * deep.max(rim * 0.98)), o) }
            *p = o } }
}

/* ---------- the core: a small mind ---------- */
pub type V = [f32; 3];
const PI: f32 = std::f32::consts::PI; const TAU: f32 = PI * 2.0;
fn mixv(a: V, b: V, t: f32) -> V { [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] }
pub fn smooth(a: f32, b: f32, x: f32) -> f32 { let t = ((x - a) / (b - a)).clamp(0.0, 1.0); t * t * (3.0 - 2.0 * t) }
pub struct Rnd(pub u32);
impl Rnd { pub fn n(&mut self) -> f32 { self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223); self.0 as f32 / 4294967296.0 } pub fn dir(&mut self) -> V { let z = self.n() * 2.0 - 1.0; let a = self.n() * TAU; let s = (1.0 - z * z).max(0.0).sqrt(); [s * a.cos(), s * a.sin(), z] } }
/// The brain of the page (web/src/core/mind.ts), counted out here with fewer points. x: front is left, y: up, z: towards the owner.
pub struct Brain { t: Vec<f32> }
impl Brain {
    pub fn new() -> Brain { let mut r = Rnd(77); Brain { t: (0..32 * 32 * 32).map(|_| r.n()).collect() } }
    fn noise(&self, p: V) -> f32 {
        let f = p.map(|v| v.floor()); let i = f.map(|v| v as i32); let u: [f32; 3] = std::array::from_fn(|k| { let a = p[k] - f[k]; a * a * (3.0 - 2.0 * a) });
        let g = |x: i32, y: i32, z: i32| self.t[((i[0] + x) & 31) as usize + ((i[1] + y) & 31) as usize * 32 + ((i[2] + z) & 31) as usize * 1024]; let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
        l(l(l(g(0, 0, 0), g(1, 0, 0), u[0]), l(g(0, 1, 0), g(1, 1, 0), u[0]), u[1]), l(l(g(0, 0, 1), g(1, 0, 1), u[0]), l(g(0, 1, 1), g(1, 1, 1), u[0]), u[1]), u[2])
    }
    fn fold(&self, p: V, q: f32, f: f32) -> f32 {
        let wx = self.noise([p[0] * 2.1 + q, p[1] * 2.1, p[2] * 2.1]) * 2.2; let wy = self.noise([p[0] * 2.1 + 9.0 + q, p[1] * 2.1 + 4.0, p[2] * 2.1]) * 2.2;
        let a = self.noise([p[0] * f + wx + q, p[1] * f + wy, p[2] * f + wx]); let g = f * 0.8; let b = self.noise([p[0] * g + 40.0 + wy, p[1] * g + q, p[2] * g + wx]); smooth(0.02, 0.2, (2.0 * a - 1.0).abs()).min(smooth(0.01, 0.16, (2.0 * b - 1.0).abs()))
    }
    pub fn skin(&self, d: V, side: f32, lobe: bool) -> (V, V, f32) {
        let l = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).sqrt().max(1e-6); let [dx, dy, dz] = d.map(|v| v / l); let q = if side > 0.0 { 0.0 } else { 31.0 };
        let (p, n) = if lobe { let (s, c) = 0.2f32.sin_cos(); let u = dx * 0.6; let w = dy * (0.185 + 0.03 * dx); ([-0.1 + u * c - w * s, -0.262 + u * s + w * c, 0.27 + dz * 0.23], [dx / 0.6, dy / 0.185, dz / 0.23]) }
            else { let mut y = dy * 0.7; if y < 0.0 { y *= 0.42 + 0.25 * smooth(0.2, 0.9, dx) } y += 0.1 - 0.13 * dx * dx - if dx > 0.0 { 0.05 * dx } else { 0.0 }; ([dx, y, (0.05 + dz * 0.47) * (1.0 - 0.16 * (1.0 - smooth(-1.0, 0.2, dx)))], [dx, dy / 0.6, dz / 0.47]) };
        let mut v = self.fold(p, q, if lobe { 6.2 } else { 5.0 }); if !lobe && p[1] >= 0.05 { v = v.min(smooth(0.0, 0.045, (p[0] - 0.02 - (p[1] - 0.3) * 0.42 + (p[1] * 13.0).sin() * 0.018).abs())) }
        let k = 1.0 - 0.1 * (1.0 - v); ([p[0] * k, p[1] * k, side * (0.03 + p[2] * k)], [n[0], n[1], n[2] * side], v)
    }
}
#[derive(Clone, Copy)]
struct Dot { p: V, n: V, w: f32, a: f32, b: f32, /** its place in the question mark */ q: V }
/// Places that light up: seeing at the back, hearing at the side, planning in front, moving at the top, as in people. The same as on the page.
pub const PLACES: [V; 7] = [[0.93, 0.1, 0.36], [0.1, 0.1, 1.0], [-0.66, 0.06, 0.72], [-0.86, 0.34, 0.5], [-0.6, 0.62, 0.6], [0.04, 0.9, 0.5], [0.75, -0.2, 0.6]];
const POINTS: usize = 2600; const FIRES: usize = 5;
pub struct Core { dots: Vec<Dot>, at: Vec<V>, /** what burns: place, and for how long already */ fire: Vec<(usize, f32)>, next: f32, turnof: usize, steps: usize, pub shape: Shape, /** 0 = the mind, 1 = the question mark */ ask: f32, time: f32, light: Vec<[f32; 4]>, soft: Vec<[f32; 4]> }
impl Core {
    pub fn new() -> Core {
        let br = Brain::new(); let mut r = Rnd(4242); let hook: Vec<V> = { let mut h: Vec<V> = (0..=26).map(|i| { let a = PI * (1.02 - i as f32 / 26.0 * 1.28); [a.cos() * 0.36, 0.36 + a.sin() * 0.33, 0.0] }).collect(); let e = h[26]; h.extend([[e[0] * 0.62, e[1] - 0.15, 0.0], [0.03, -0.12, 0.0], [0.0, -0.3, 0.0]]); h };
        let long: Vec<f32> = hook.windows(2).map(|w| (w[1][0] - w[0][0]).hypot(w[1][1] - w[0][1])).collect(); let all: f32 = long.iter().sum();
        let dots = (0..POINTS).map(|_| { let q = r.n(); let (p, n, w) =
            if q < 0.87 { loop { let d = r.dir(); let lobe = r.n() < 0.2; let side = if r.n() < 0.5 { 1.0 } else { -1.0 }; let (p, n, mut v) = br.skin([d[0], d[1], d[2].abs()], side, lobe); if !lobe && p[1] < -0.02 && (p[0] + 0.1).abs() < 0.45 { v *= 0.25 } if r.n() <= 0.03 + 0.97 * v * v { break (p, n, 0.08 + 0.92 * v) } } }
            else if q < 0.965 { let d = r.dir(); ([0.62 + d[0] * 0.31, -0.4 + d[1] * 0.2, d[2] * 0.42], d, 0.05 + 0.95 * (0.5 + 0.5 * ((d[1] * 0.8 + d[0] * 0.25) * 34.0).sin()).powi(2)) }
            else { let t = r.n(); let (s, c) = (r.n() * TAU).sin_cos(); let k = 0.115 - t * 0.035; ([0.26 + t * 0.13 + c * k, -0.36 - t * 0.5, s * k], [c, 0.0, s], 0.4 * (1.0 - t)) };
            let l = (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt().max(1e-6); let mut j = |k: f32| (r.n() + r.n() + r.n() - 1.5) * k; let o = [j(0.06), j(0.06), j(0.1)]; let m = r.n();
            let q = if m < 0.09 { [o[0] * 1.5, -0.62 + o[1] * 1.5, o[2]] } else { let mut k = (m - 0.09) / 0.91 * all; let mut i = 0; while i + 1 < long.len() && k > long[i] { k -= long[i]; i += 1 } let c = mixv(hook[i], hook[i + 1], (k / long[i].max(1e-6)).min(1.0)); [c[0] + o[0], c[1] + o[1], o[2]] };
            Dot { p, n: n.map(|v| v / l), w, a: r.n(), b: r.n(), q } }).collect();
        let at = PLACES.iter().enumerate().map(|(i, d)| br.skin(*d, 1.0, i == 1 || i == 6).0).collect();
        Core { dots, at, fire: vec![(3, 0.5)], next: 0.0, turnof: 0, steps: 0, shape: Shape::Halo, ask: 0.0, time: 3.0, light: vec![], soft: vec![] }
    }
    /// Another state. A thought starts at once in the place that has to do with it.
    pub fn show(&mut self, s: Shape, calm: bool) { if s != self.shape { self.shape = s; self.think(self.home(), if calm { 0.35 } else { 0.0 }) } if calm { self.ask = if s == Shape::Gem { 1.0 } else { 0.0 } } }
    /// The work got further: every new step lights a place of its own.
    pub fn step_no(&mut self, n: usize, calm: bool) { if n != self.steps { if n > self.steps { self.think([5, 0, 4, 6, 3][n % 5], if calm { 0.35 } else { 0.0 }) } self.steps = n } }
    fn home(&self) -> usize { match self.shape { Shape::Halo => 6, Shape::Iris => 1, Shape::Knot => 3, Shape::Voice => 2, Shape::Gem => 4 } }
    fn think(&mut self, place: usize, age: f32) { self.fire.insert(0, (place, age)); self.fire.truncate(FIRES); self.next = match self.shape { Shape::Halo => 2.6, Shape::Knot => 0.75, _ => 1.1 } }
    pub fn step(&mut self, dt: f32) {
        self.time += dt; for f in &mut self.fire { f.1 += dt } self.fire.retain(|f| f.1 < 4.0); self.ask = if self.shape == Shape::Gem { (self.ask + dt / 0.55).min(1.0) } else { (self.ask - dt / 0.55).max(0.0) };
        self.next -= dt; if self.next <= 0.0 { self.turnof += 1; let p = match self.shape { Shape::Knot => [3, 4, 5, 0, 6][self.turnof % 5], Shape::Halo => [6, 3, 0, 4][self.turnof % 4], _ => self.home() }; self.think(p, 0.0) }
    }
    /// Draws into a square of `n` pixels at (x, y) of `out`. What was there stays under it.
    pub fn draw(&mut self, out: &mut [u32], w: usize, at_x: usize, at_y: usize, n: usize, l: &Look) {
        self.light.clear(); self.light.resize(n * n, [0.0; 4]); let half = n as f32 / 2.0; let size = half * 0.86; let grow = n as f32 / 96.0; let big = grow.max(1.0); let t = self.time;
        let voice = matches!(self.shape, Shape::Iris | Shape::Voice).then(|| self.at[self.home()]); let level = 0.55 + 0.45 * (t * 1.7).sin() * (t * 0.9).cos();
        let (sy, cy) = (0.16 + (t * 0.33).sin() * 0.2).sin_cos(); let (sp, cp) = (0.12 + (t * 0.27 + 1.0).sin() * 0.05).sin_cos(); let turn = |p: V| { let z = cy * p[2] - sy * p[0]; [cy * p[0] + sy * p[2], cp * p[1] - sp * z, sp * p[1] + cp * z] };
        // One thought leads to the next: some of the points run from the last place to this one.
        let run = (self.fire.len() > 1 && self.fire[0].0 != self.fire[1].0 && self.fire[0].1 < 0.55 && self.ask == 0.0).then(|| (self.at[self.fire[1].0], self.at[self.fire[0].0], self.fire[0].1 / 0.55));
        let cool = if l.ink { l.mid } else { mix(l.deep, l.mid, 0.75) };
        for d in &self.dots {
            let s = ((self.ask * 1.55 - d.a * 0.55).clamp(0.0, 1.0)).powi(2) * (3.0 - 2.0 * (self.ask * 1.55 - d.a * 0.55).clamp(0.0, 1.0)); let mut p = d.p; let mut heat = 0.0;
            if s < 1.0 { for (i, a) in &self.fire { let q = self.at[*i]; let r = ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2) + (p[2] - q[2]).powi(2)).sqrt(); let e = (r - a * 0.95) / 0.075; heat += (-r * r * 13.0 - a * 1.15).exp() * (a * 9.0).min(1.0) + 0.8 * (-e * e - a * 2.0).exp() * smooth(0.0, 0.12, r) } }
            heat *= 0.35 + d.w;
            if let Some(q) = voice { let r = ((p[0] - q[0]).powi(2) + (p[1] - q[1]).powi(2) + (p[2] - q[2]).powi(2)).sqrt(); let v = (r * 13.0 - t * 8.0).sin() * level; for k in 0..3 { p[k] += d.n[k] * v * 0.07 } heat += v.max(0.0).powi(3) * 0.55 * (-r * 0.9).exp() }
            if l.broken { p = p.map(|v| ((v * 14.0).floor() + 0.5) / 14.0) }
            let mut own = false; if let Some((a, b, k)) = run { if d.b < 0.04 { let u = (k * 1.45 - d.a * 0.45).clamp(0.0, 1.0); let c = [(a[0] + b[0]) * 0.16, (a[1] + b[1]) * 0.16 + 0.12, (a[2] + b[2]) * 0.16 + 0.1]; let e = d.b * 600.0; let off = 0.05 * (u * PI).sin(); let g = mixv(mixv(a, c, u), mixv(c, b, u), u); p = [g[0] + e.sin() * off, g[1] + (e * 1.7).cos() * off, g[2]]; own = u > 0.0 && u < 1.0; } }
            if s > 0.0 { let g = (PI * s).sin() * 0.2; p = [p[0] + (d.a * 40.0 + t).sin() * g, p[1] + (d.b * 40.0 - t).cos() * g, p[2]]; let q = [d.q[0] * 1.15, d.q[1] * 1.15, d.q[2]]; p = mixv(p, q, s) }
            let v = turn(p); let m = turn(d.n); let z = 5.0 / (5.0 - v[2]); let (x, y) = (half + v[0] * z * size, half - (v[1] * z + 0.02) * size);
            let see = 0.03 + 0.97 * smooth(-0.12, 0.3, m[2]); let key = (m[0] * -0.55 + m[1] * 0.65 + m[2] * 0.55).max(0.0) / 1.013; let rim = (1.0 - m[2].abs()).max(0.0).powi(2); let body = d.w * d.w * (0.22 + 1.05 * key * key + 0.45 * rim) * see;
            let hot = (heat * (0.15 + 0.85 * see)).min(1.6); let blink = 0.88 + 0.24 * (t * (1.0 + d.b * 3.0) + d.a * 60.0).sin(); let (mut k, mut a) = (mix(mix(cool, l.calt, (hot * 1.8).min(1.0)), l.hot, (hot - 0.45).clamp(0.0, 0.8)), (body * 1.15 + hot * 1.0) * blink);
            if own { k = l.hot; a = 1.5 * (1.0 - d.a * 0.6) } if s > 0.0 { k = mix(k, l.cattn, s); a += (0.42 + 0.3 * d.b - a) * s }
            if a < 0.004 { continue } spot(&mut self.light, n, x, y, k, a * big * big, 0.55 * big);
        }
        // A little of the light runs out sideways.
        let r = (n / 26).max(1); self.soft.clone_from(&self.light); for _ in 0..2 { blur(&mut self.soft, n, r) }
        for y in 0..n { for x in 0..n { let (a, b) = (self.light[y * n + x], self.soft[y * n + x]); let e = 0.5; let sum = a[3] + b[3] * e; if sum < 0.002 { continue } let i = (at_y + y) * w + at_x + x; if i >= out.len() || at_x + x >= w { continue }
            let f = 1.0 - (-sum * if l.ink { 1.9 } else { 1.25 }).exp(); let k = [(a[0] + b[0] * e) / sum, (a[1] + b[1] * e) / sum, (a[2] + b[2] * e) / sum]; let k = if l.ink { k } else { mix(k, l.hot, (f * f * 0.3).min(1.0)) }; let was = out[i]; let room = (was >> 24) as f32 / 255.0; out[i] = over(px(k, f * room), was) } }
    }
}
/// One spot of light, round and soft, `a` in all.
fn spot(light: &mut [[f32; 4]], n: usize, x: f32, y: f32, k: Rgb, a: f32, r: f32) {
    let e = r + 0.75; let (x0, y0) = ((x - e).floor().max(0.0) as usize, (y - e).floor().max(0.0) as usize); let (x1, y1) = ((x + e).ceil().clamp(0.0, n as f32) as usize, (y + e).ceil().clamp(0.0, n as f32) as usize); let all = PI * e * e / 3.0;
    for j in y0..y1 { for i in x0..x1 { let d = (i as f32 + 0.5 - x).hypot(j as f32 + 0.5 - y) / e; if d >= 1.0 { continue } let q = (1.0 - d * d).powi(2) * a / all; let o = &mut light[j * n + i]; o[0] += k[0] * q; o[1] += k[1] * q; o[2] += k[2] * q; o[3] += q } }
}
/// Once along the rows, once along the columns.
fn blur(p: &mut [[f32; 4]], n: usize, r: usize) {
    let mut row = vec![[0.0f32; 4]; n]; let k = 1.0 / (2 * r + 1) as f32;
    for (step, jump) in [(1, n), (n, 1)] { for j in 0..n { let o = j * jump; let mut s = [0.0f32; 4]; for i in 0..=r.min(n - 1) { for c in 0..4 { s[c] += p[o + i * step][c] } }
        for i in 0..n { for c in 0..4 { row[i][c] = s[c] * k } if i + r + 1 < n { for c in 0..4 { s[c] += p[o + (i + r + 1) * step][c] } } if i >= r { for c in 0..4 { s[c] -= p[o + (i - r) * step][c] } } } for i in 0..n { p[o + i * step] = row[i] } } }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn pixels() { assert_eq!(px([1.0, 0.0, 0.0], 0.5), 0x80800000); assert_eq!(over(0, 0x12345678), 0x12345678); assert_eq!(over(0xff010203, 0x12345678), 0xff010203); let o = over(0x80400000, 0xff808080); assert_eq!(o >> 24, 255); }
    /// Every colour stays under its alpha: Windows shows garbage otherwise. And every state has a shape of its own.
    #[test] fn the_core_in_every_shape_and_theme() {
        let n = 96; let mut seen = vec![]; for theme in ["halcyon", "vigil", "crimson", "daylight"] { let l = look(theme); for s in [Shape::Halo, Shape::Iris, Shape::Knot, Shape::Voice, Shape::Gem] {
            let mut k = Core::new(); k.show(s, true); let mut p = vec![0u32; n * n]; pane(&mut p, n, n, [0.0, 0.0, n as f32, n as f32], 4.0, 1.0, &l, l.accent, [48.0, 48.0, 40.0]); let was = p.clone(); k.draw(&mut p, n, 0, 0, n, &l);
            assert!(p.iter().all(|x| { let a = x >> 24; (x & 255) <= a && (x >> 8 & 255) <= a && (x >> 16 & 255) <= a }), "{theme} {s:?}"); assert!(p.iter().zip(&was).filter(|(a, b)| a != b).count() > n * n / 12, "{theme} {s:?} is hardly there"); assert!(!seen.contains(&p)); seen.push(p) } }
    }
    /// JARVIS_LOOK=file.ppm shows all of them in one picture.
    #[test] fn picture() { let Ok(f) = std::env::var("JARVIS_LOOK") else { return }; let n = 180; let (w, h) = (n * 5, n * 4); let mut p = vec![0u32; w * h]; for (j, t) in ["halcyon", "vigil", "crimson", "daylight"].iter().enumerate() { let l = look(t); for (i, s) in [Shape::Halo, Shape::Iris, Shape::Knot, Shape::Voice, Shape::Gem].into_iter().enumerate() { let mut q = vec![0xff303030u32; n * n]; let lit = if s == Shape::Gem { l.attn } else { l.accent }; pane(&mut q, n, n, [14.0, 10.0, n as f32 - 14.0, n as f32 - 18.0], 16.0, 1.0, &l, lit, [90.0, 86.0, 90.0]); let mut k = Core::new(); k.show(s, true); let t0 = std::time::Instant::now(); let m = std::env::var("JARVIS_SIZE").ok().and_then(|x| x.parse().ok()).unwrap_or(128); k.draw(&mut q, n, 26, 22, m, &l); if i == 0 { eprintln!("{:?}", t0.elapsed()) } for y in 0..n { for x in 0..n { p[(j * n + y) * w + i * n + x] = over(q[y * n + x], 0xff556070) } } } }
        let mut o = format!("P6 {w} {h} 255\n").into_bytes(); for x in p { o.extend([(x >> 16) as u8, (x >> 8) as u8, x as u8]) } std::fs::write(f, o).unwrap() }
}
