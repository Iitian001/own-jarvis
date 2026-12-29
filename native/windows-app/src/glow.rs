//! The core of light and the glass it stands on, as plain numbers: the same shapes and colours as the page (web/src/core, web/src/tokens.css), small and cheap enough to draw on a processor.
//! Nothing of Windows is in here. A picture is premultiplied BGRA, one u32 per pixel.
use crate::work::Shape;

pub type Rgb = [f32; 3];
const fn c(x: u32) -> Rgb { [(x >> 16 & 255) as f32 / 255.0, (x >> 8 & 255) as f32 / 255.0, (x & 255) as f32 / 255.0] }
#[derive(Clone, Copy, PartialEq)]
pub struct Look { pub bg: Rgb, pub raised: Rgb, pub line: Rgb, pub text: Rgb, pub dim: Rgb, pub faint: Rgb, pub accent: Rgb, pub on: Rgb, pub alt: Rgb, pub attn: Rgb, pub on_attn: Rgb, pub ok: Rgb, /** the core */ pub deep: Rgb, pub mid: Rgb, pub hot: Rgb, pub calt: Rgb, pub cattn: Rgb, /** dark lines on light glass */ pub ink: bool, /** auto mode: straight pieces instead of soft threads */ pub broken: bool }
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

/* ---------- the core ---------- */
type V = [f32; 3];
const PI: f32 = std::f32::consts::PI; const TAU: f32 = PI * 2.0;
fn rx(a: f32, p: V) -> V { let (s, c) = a.sin_cos(); [p[0], c * p[1] - s * p[2], s * p[1] + c * p[2]] }
fn rz(a: f32, p: V) -> V { let (s, c) = a.sin_cos(); [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]] }
fn lerp(a: V, b: V, t: f32) -> V { [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] }
#[derive(Clone, Copy)]
struct Seed { x: f32, y: f32, z: f32, w: f32, phi: f32 }
fn knot(u: f32) -> V { let r = 0.8 + 0.31 * (3.0 * u).cos(); [r * (2.0 * u).cos(), r * (2.0 * u).sin(), 0.42 * (3.0 * u).sin()] }
/// Where point `t` of one thread is. Taken over from web/src/core/shaders.ts.
fn at(k: Shape, s: &Seed, t: f32, time: f32, level: f32) -> V { match k {
    Shape::Halo => { let th = PI * (0.025 + 0.95 * t); let sh = s.x.powf(0.65); let l = 0.42 + 0.94 * sh; let l = l * (1.0 + 0.045 * (time * 0.7 - sh * 2.4).sin()); let r = l * th.sin().powf(1.28); let ph = s.phi + time * 0.12 * (1.35 - sh * 0.5) + (t - 0.5) * (0.4 + sh * 1.1); rz(-0.24, rx(0.52, [r * th.sin() * ph.cos(), r * th.cos() * 1.02, r * th.sin() * ph.sin()])) }
    Shape::Iris => { let sh = s.x; let a = 0.1 + 0.16 * sh; let mut rho = a + (0.86 + 0.5 * sh * sh - a) * t.powf(0.9); let ph = s.phi + time * 0.28 + (1.0 - t) * 2.4 + sh * 0.12; let wave = (t * 9.0 + time * 3.6).sin() * (-1.6 * (t - 0.62).abs()).exp(); let z = -1.05 * (1.0 - t).powf(1.7) + 0.28 * sh + wave * level * 0.2; rho *= 1.0 + wave * level * 0.06; rz(0.1, rx(0.2, [rho * ph.cos(), rho * ph.sin(), z])) }
    Shape::Knot => { let u = s.phi + time * 0.2 + t * (1.1 + 1.5 * s.y); let c = knot(u); let d = knot(u + 0.02); let n = { let n = [(3.0 * u).cos() * (2.0 * u).cos(), (3.0 * u).cos() * (2.0 * u).sin(), (3.0 * u).sin()]; let l = (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]).sqrt().max(1e-4); [n[0] / l, n[1] / l, n[2] / l] }; let q = [d[0] - c[0], d[1] - c[1], d[2] - c[2]]; let l = (q[0] * q[0] + q[1] * q[1] + q[2] * q[2]).sqrt().max(1e-5); let q = [q[0] / l, q[1] / l, q[2] / l]; let b = [q[1] * n[2] - q[2] * n[1], q[2] * n[0] - q[0] * n[2], q[0] * n[1] - q[1] * n[0]];
        let a = s.z * TAU + u * 3.9 + time * 0.4; let w = (0.03 + 0.205 * s.x.powf(0.7)) * (1.0 + 0.35 * (u * 4.0 - time * 1.3).sin()) * (PI * t * 0.94 + 0.09).sin(); let (sa, ca) = a.sin_cos(); rz(time * 0.05, rx(-0.38, [c[0] + w * (ca * n[0] + sa * b[0]), c[1] + w * (ca * n[1] + sa * b[1]), c[2] + w * (ca * n[2] + sa * b[2])])) }
    Shape::Voice => { let th = PI * (0.05 + 0.88 * t); let sh = s.x.powf(0.42); let m = (s.phi - PI * 0.5).rem_euclid(TAU) - PI; let a = m.abs() / PI; let ph = s.phi + m.signum() * (t - 0.5) * 0.5; let e = level * (0.35 + 0.65 * (a * 7.0 + time * 2.2).sin().abs()) * (1.0 - 0.4 * a); let l = 0.3 + 0.54 * sh + e * (0.05 + 0.9 * sh * sh * sh); let o = (t * 7.0 - time * 5.0 - sh * 2.0).sin() * level; let r = l * th.sin().powf(1.12) * (1.0 + 0.045 * o); rx(-0.16, [r * th.sin() * ph.cos() * 1.02, r * th.sin() * ph.sin() * 1.02, r * th.cos() * 0.75 + 0.3 * r * r * th.sin()]) }
    Shape::Gem => { let lay = (s.x * 3.0).floor() / 3.0; let sc = 0.46 + 0.70 * lay * 1.5; let seg = TAU / 4.0; let f = s.phi.rem_euclid(seg) - seg * 0.5; let poly = (seg * 0.5).cos() / f.cos(); let y = 1.0 - 2.0 * t; let r = (1.0 - y.abs()) * 0.78 * poly * sc; let ph = s.phi + 0.785; rx(0.2, [r * ph.cos(), y * 1.24 * sc, r * ph.sin()]) }
} }
const THREADS: usize = 110; const POINTS: usize = 44;
pub struct Core { seeds: Vec<Seed>, pub shape: Shape, from: Shape, /** 1 = all of it is the new shape */ turn: f32, time: f32, light: Vec<[f32; 4]>, soft: Vec<[f32; 4]> }
impl Core {
    pub fn new() -> Core { let mut n = 0x9e3779b97f4a7c15u64; let mut r = || { n ^= n << 13; n ^= n >> 7; n ^= n << 17; (n >> 40) as f32 / 16777216.0 }; Core { seeds: (0..THREADS).map(|i| Seed { x: r(), y: r(), z: r(), w: r(), phi: (i as f32 + r() * 0.8) / THREADS as f32 * TAU }).collect(), shape: Shape::Halo, from: Shape::Halo, turn: 1.0, time: 3.0, light: vec![], soft: vec![] } }
    /// Another shape. The threads go over one by one, unless nothing may move.
    pub fn show(&mut self, s: Shape, calm: bool) { if s != self.shape { self.from = self.shape; self.shape = s; self.turn = 0.0 } if calm { self.turn = 1.0 } }
    pub fn step(&mut self, dt: f32) { self.time += dt * if self.shape == Shape::Gem { 0.15 } else { 1.0 }; self.turn = (self.turn + dt / 0.6).min(1.0) }
    /// Draws into a square of `n` pixels at (x, y) of `out`. What was there stays under it.
    pub fn draw(&mut self, out: &mut [u32], w: usize, at_x: usize, at_y: usize, n: usize, l: &Look) {
        self.light.clear(); self.light.resize(n * n, [0.0; 4]); let half = n as f32 / 2.0; let size = half * 0.62; let level = 0.55 + 0.45 * (self.time * 1.7).sin() * (self.time * 0.9).cos(); let gem = self.shape == Shape::Gem;
        for s in &self.seeds {
            let m = ((self.turn * 1.6 - s.y * 0.6).clamp(0.0, 1.0)).powi(2) * (3.0 - 2.0 * (self.turn * 1.6 - s.y * 0.6).clamp(0.0, 1.0)); let run = (self.time * 0.5 * (0.55 + 0.9 * s.w) + s.z).fract(); let lit = s.w < 0.7 && !gem;
            let own = if gem { mix(l.cattn, l.hot, 0.12) } else if s.w < 0.24 { l.calt } else { mix(l.mid, l.hot, 0.35 * s.z) }; let mut last: Option<(f32, f32)> = None;
            for i in 0..=POINTS { let t = i as f32 / POINTS as f32;
                let mut p = if m >= 1.0 { at(self.shape, s, t, self.time, level) } else if m <= 0.0 { at(self.from, s, t, self.time, level) } else { lerp(at(self.from, s, t, self.time, level), at(self.shape, s, t, self.time, level), m) };
                if l.broken && !gem { let g = 9.0; p = [((p[0] * g).floor() + 0.5) / g, ((p[1] * g).floor() + 0.5) / g, p[2]] }
                let z = 6.0 / (6.0 - p[2]); let (x, y) = (half + p[0] * z * size, half - p[1] * z * size); let d = run - t; let ray = if lit && (0.0..0.22).contains(&d) { (1.0 - d / 0.22).powi(2) } else { 0.0 };
                let a = (PI * t).sin().max(0.0).sqrt() * (0.5 + 0.5 * z.min(1.4)) * 0.17 * (1.0 + 5.0 * ray); let k = mix(own, l.hot, ray * 0.8);
                if let Some((lx, ly)) = last { let (dx, dy) = (x - lx, y - ly); let steps = (dx.hypot(dy) / 0.9).ceil().clamp(1.0, 60.0); for j in 1..=steps as usize { let f = j as f32 / steps; dot(&mut self.light, n, lx + dx * f, ly + dy * f, k, a) } } last = Some((x, y)) } }
        // A little of the light runs out sideways.
        let r = (n / 26).max(1); self.soft.clone_from(&self.light); for _ in 0..2 { blur(&mut self.soft, n, r) }
        for y in 0..n { for x in 0..n { let (a, b) = (self.light[y * n + x], self.soft[y * n + x]); let e = 0.85; let sum = a[3] + b[3] * e; if sum < 0.002 { continue } let i = (at_y + y) * w + at_x + x; if i >= out.len() || at_x + x >= w { continue }
            let f = 1.0 - (-sum * if l.ink { 1.9 } else { 1.35 }).exp(); let k = [(a[0] + b[0] * e) / sum, (a[1] + b[1] * e) / sum, (a[2] + b[2] * e) / sum]; let k = if l.ink { k } else { mix(k, l.hot, (f * f * 0.55).min(1.0)) }; let was = out[i]; let room = (was >> 24) as f32 / 255.0; out[i] = over(px(k, f * room), was) } }
    }
}
/// One spot of light, spread over four pixels.
fn dot(light: &mut [[f32; 4]], n: usize, x: f32, y: f32, k: Rgb, a: f32) { let (fx, fy) = (x - 0.5, y - 0.5); if fx < 0.0 || fy < 0.0 { return } let (ix, iy) = (fx as usize, fy as usize); if ix + 1 >= n || iy + 1 >= n { return } let (u, v) = (fx - ix as f32, fy - iy as f32); for (i, q) in [(iy * n + ix, (1.0 - u) * (1.0 - v)), (iy * n + ix + 1, u * (1.0 - v)), ((iy + 1) * n + ix, (1.0 - u) * v), ((iy + 1) * n + ix + 1, u * v)] { let o = &mut light[i]; let q = q * a; o[0] += k[0] * q; o[1] += k[1] * q; o[2] += k[2] * q; o[3] += q } }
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
    #[test] fn picture() { let Ok(f) = std::env::var("JARVIS_LOOK") else { return }; let n = 180; let (w, h) = (n * 5, n * 4); let mut p = vec![0u32; w * h]; for (j, t) in ["halcyon", "vigil", "crimson", "daylight"].iter().enumerate() { let l = look(t); for (i, s) in [Shape::Halo, Shape::Iris, Shape::Knot, Shape::Voice, Shape::Gem].into_iter().enumerate() { let mut q = vec![0xff303030u32; n * n]; let lit = if s == Shape::Gem { l.attn } else { l.accent }; pane(&mut q, n, n, [14.0, 10.0, n as f32 - 14.0, n as f32 - 18.0], 16.0, 1.0, &l, lit, [90.0, 86.0, 90.0]); let mut k = Core::new(); k.show(s, true); let t0 = std::time::Instant::now(); k.draw(&mut q, n, 26, 22, 128, &l); if i == 0 { eprintln!("{:?}", t0.elapsed()) } for y in 0..n { for x in 0..n { p[(j * n + y) * w + i * n + x] = over(q[y * n + x], 0xff556070) } } } }
        let mut o = format!("P6 {w} {h} 255\n").into_bytes(); for x in p { o.extend([(x >> 16) as u8, (x >> 8) as u8, x as u8]) } std::fs::write(f, o).unwrap() }
}
