//! Pictures for windows that are drawn by hand: a glass pane, the core of light and text (Direct2D), given to Windows as one picture with see-through parts.
//! Such a window has no background to erase and no flicker, and one that is hidden costs nothing.
use crate::glow::{self, Look, Rgb};
use windows::{core::*, Win32::{Foundation::*, Graphics::{Direct2D::{Common::*, *}, DirectWrite::*, Dxgi::Common::*, Gdi::*}, UI::WindowsAndMessaging::*}};
use windows_numerics::Vector2;

/// A 32-bit picture in memory.
struct Dib { dc: HDC, bmp: HBITMAP, was: HGDIOBJ, bits: *mut u32, w: i32, h: i32 }
impl Dib {
    unsafe fn new(w: i32, h: i32) -> Result<Dib> {
        let bi = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: 40, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() }; let dc = CreateCompatibleDC(None); let mut p = std::ptr::null_mut();
        let bmp = match CreateDIBSection(Some(dc), &bi, DIB_RGB_COLORS, &mut p, None, 0) { Ok(b) => b, Err(e) => { let _ = DeleteDC(dc); return Err(e) } }; let was = SelectObject(dc, bmp.into()); Ok(Dib { dc, bmp, was, bits: p as _, w, h })
    }
    fn px(&mut self) -> &mut [u32] { unsafe { std::slice::from_raw_parts_mut(self.bits, (self.w * self.h) as usize) } }
}
impl Drop for Dib { fn drop(&mut self) { unsafe { SelectObject(self.dc, self.was); let _ = DeleteObject(self.bmp.into()); let _ = DeleteDC(self.dc); } } }

pub struct Text { pub l: IDWriteTextLayout, pub w: f32, pub h: f32, /** never outside its own lines */ cut: bool }
/// What all pictures share.
pub struct Art { draw: ID2D1Factory, write: IDWriteFactory, font: HSTRING }
#[derive(Clone, Copy, PartialEq)]
pub enum Fit { /** as many lines as it needs */ Wrap, /** one line, the rest is "…" */ One, /** at most so many lines, then "…" */ Lines(u32) }
impl Art {
    pub fn new() -> Result<Art> { unsafe {
        let write: IDWriteFactory = DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)?; let mut all = None; write.GetSystemFontCollection(&mut all, false)?; let has = |n: PCWSTR| { let (mut i, mut b) = (0, BOOL(0)); all.as_ref().is_some_and(|c| c.FindFamilyName(n, &mut i, &mut b).is_ok() && b.as_bool()) };
        let font = [w!("Segoe UI Variable Text"), w!("Segoe UI"), w!("Tahoma"), w!("Arial"), w!("Liberation Sans"), w!("DejaVu Sans")].into_iter().find(|n| has(*n)).unwrap_or(w!("Tahoma")); Ok(Art { draw: D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, None)?, write, font: font.to_hstring() })
    } }
    /// Words in one place, measured. `size` and `width` count in points of 1/96 inch, whatever the screen.
    pub fn text(&self, t: &str, size: f32, bold: bool, width: f32, fit: Fit) -> Result<Text> { unsafe {
        let f = self.write.CreateTextFormat(&self.font, None, if bold { DWRITE_FONT_WEIGHT_SEMI_BOLD } else { DWRITE_FONT_WEIGHT_NORMAL }, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, size, w!("en"))?; f.SetLineSpacing(DWRITE_LINE_SPACING_METHOD_UNIFORM, (size * 1.42).round(), (size * 1.1).round())?;
        if fit != Fit::Wrap { let s = self.write.CreateEllipsisTrimmingSign(&f)?; f.SetTrimming(&DWRITE_TRIMMING { granularity: DWRITE_TRIMMING_GRANULARITY_CHARACTER, ..Default::default() }, &s)?; } if fit == Fit::One { f.SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP)? }
        let u: Vec<u16> = t.encode_utf16().collect(); let max = if let Fit::Lines(n) = fit { (size * 1.42).round() * n as f32 } else { 1e6 }; let mut l = self.write.CreateTextLayout(&u, &f, width.max(1.0), max)?;
        // Counted by hand: what does not fit is cut at the end of the last line, and that is shown.
        if let Fit::Lines(n) = fit { let mut q = [DWRITE_LINE_METRICS::default(); 64]; let mut c = 0; let all = l.GetLineMetrics(Some(&mut q), &mut c); if c > n || all.is_err() { let end: usize = q[..(n as usize).min(64)].iter().map(|x| x.length as usize).sum(); let mut v = u[..end.min(u.len())].to_vec(); while v.last().is_some_and(|c| *c <= 32) { v.pop(); } v.truncate(v.len().saturating_sub(2)); if v.last().is_some_and(|c| (0xD800..0xDC00).contains(c)) { v.pop(); } v.push(0x2026); l = self.write.CreateTextLayout(&v, &f, width.max(1.0), max)?; } }
        let mut m = DWRITE_TEXT_METRICS::default(); l.GetMetrics(&mut m)?; Ok(Text { l, w: m.widthIncludingTrailingWhitespace.min(width), h: m.height.min(max), cut: matches!(fit, Fit::Lines(_)) })
    } }
}

/// One window's picture. Pixels are pixels; everything about text and lines counts in points and is scaled.
pub struct Pic { out: Dib, ink: Dib, rt: ID2D1DCRenderTarget, pub w: i32, pub h: i32, pub s: f32, /** the pane without the core */ under: Vec<u32>, core: [i32; 3] }
/// The pen, between `Pic::pane` and `Pic::done`.
pub struct Pen<'a> { rt: &'a ID2D1DCRenderTarget }
fn color(c: Rgb, a: f32) -> D2D1_COLOR_F { D2D1_COLOR_F { r: c[0], g: c[1], b: c[2], a } }
pub fn rect(r: [f32; 4]) -> D2D_RECT_F { D2D_RECT_F { left: r[0], top: r[1], right: r[2], bottom: r[3] } }
impl Pen<'_> {
    fn brush(&self, c: Rgb, a: f32) -> Option<ID2D1SolidColorBrush> { unsafe { self.rt.CreateSolidColorBrush(&color(c, a), None).ok() } }
    pub fn text(&self, t: &Text, x: f32, y: f32, c: Rgb) { if let Some(b) = self.brush(c, 1.0) { unsafe { self.rt.DrawTextLayout(Vector2 { X: x, Y: y }, &t.l, &b, if t.cut { D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT | D2D1_DRAW_TEXT_OPTIONS_CLIP } else { D2D1_DRAW_TEXT_OPTIONS_ENABLE_COLOR_FONT }) } } }
    pub fn fill(&self, r: [f32; 4], k: f32, c: Rgb, a: f32) { if let Some(b) = self.brush(c, a) { unsafe { self.rt.FillRoundedRectangle(&D2D1_ROUNDED_RECT { rect: rect(r), radiusX: k, radiusY: k }, &b) } } }
    pub fn frame(&self, r: [f32; 4], k: f32, c: Rgb, a: f32, thick: f32) { if let Some(b) = self.brush(c, a) { unsafe { self.rt.DrawRoundedRectangle(&D2D1_ROUNDED_RECT { rect: rect(r), radiusX: k, radiusY: k }, &b, thick, None) } } }
    pub fn line(&self, x0: f32, y0: f32, x1: f32, y1: f32, c: Rgb, a: f32, thick: f32) { if let Some(b) = self.brush(c, a) { unsafe { self.rt.DrawLine(Vector2 { X: x0, Y: y0 }, Vector2 { X: x1, Y: y1 }, &b, thick, None) } } }
    pub fn dot(&self, x: f32, y: f32, r: f32, c: Rgb, a: f32) { if let Some(b) = self.brush(c, a) { unsafe { self.rt.FillEllipse(&D2D1_ELLIPSE { point: Vector2 { X: x, Y: y }, radiusX: r, radiusY: r }, &b) } } }
    /// Only inside this place, until `free`.
    pub fn only(&self, r: [f32; 4]) { unsafe { self.rt.PushAxisAlignedClip(&rect(r), D2D1_ANTIALIAS_MODE_PER_PRIMITIVE) } }
    pub fn free(&self) { unsafe { self.rt.PopAxisAlignedClip() } }
}
impl Pic {
    pub fn new(a: &Art, w: i32, h: i32, s: f32) -> Result<Pic> { unsafe {
        let p = D2D1_RENDER_TARGET_PROPERTIES { r#type: D2D1_RENDER_TARGET_TYPE_SOFTWARE, pixelFormat: D2D1_PIXEL_FORMAT { format: DXGI_FORMAT_B8G8R8A8_UNORM, alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED }, dpiX: 96.0 * s, dpiY: 96.0 * s, usage: D2D1_RENDER_TARGET_USAGE_NONE, minLevel: D2D1_FEATURE_LEVEL_DEFAULT }; let rt = a.draw.CreateDCRenderTarget(&p)?; rt.SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
        Ok(Pic { out: Dib::new(w.max(1), h.max(1))?, ink: Dib::new(w.max(1), h.max(1))?, rt, w: w.max(1), h: h.max(1), s, under: vec![], core: [0; 3] })
    } }
    pub fn fits(&self, w: i32, h: i32, s: f32) -> bool { self.w == w && self.h == h && self.s == s }
    /// Glass under it (`r`, `k`, `lamp` in points), then whatever `f` draws.
    pub fn paint(&mut self, r: [f32; 4], k: f32, look: &Look, lit: Rgb, lamp: [f32; 3], f: impl FnOnce(&Pen)) -> Result<()> { let s = self.s; let (w, h) = (self.w as usize, self.h as usize); glow::pane(self.out.px(), w, h, r.map(|x| x * s), k * s, s, look, lit, lamp.map(|x| x * s)); self.ink(f) }
    /// The same without glass: everything that is not drawn is see-through.
    pub fn clear(&mut self, f: impl FnOnce(&Pen)) -> Result<()> { self.out.px().fill(0); self.ink(f) }
    fn ink(&mut self, f: impl FnOnce(&Pen)) -> Result<()> { unsafe {
        self.rt.BindDC(self.ink.dc, &RECT { left: 0, top: 0, right: self.w, bottom: self.h })?; self.rt.BeginDraw(); self.rt.Clear(Some(&D2D1_COLOR_F::default())); f(&Pen { rt: &self.rt }); self.rt.EndDraw(None, None)?; let _ = GdiFlush();
        for (o, i) in self.out.px().iter_mut().zip(self.ink.px().iter()) { if *i >> 24 != 0 { *o = glow::over(*i, *o) } } self.under.clear(); Ok(())
    } }
    /// The core of light at (x, y), `n` points wide. Only this part of the picture changes.
    pub fn core(&mut self, c: &mut glow::Core, x: f32, y: f32, n: f32, look: &Look) {
        if n <= 0.0 { return }
        let at = [(x * self.s) as i32, (y * self.s) as i32, (n * self.s) as i32]; let w = self.w as usize; if at[0] < 0 || at[1] < 0 || at[0] + at[2] > self.w || at[1] + at[2] > self.h { return } let rows = |i: i32| { let o = (at[1] + i) as usize * w + at[0] as usize; o..o + at[2] as usize };
        if self.under.is_empty() || self.core != at { self.core = at; self.under = (0..at[2]).flat_map(|i| rows(i)).map(|i| self.out.px()[i]).collect() } else { let u = std::mem::take(&mut self.under); for i in 0..at[2] { self.out.px()[rows(i)].copy_from_slice(&u[(i * at[2]) as usize..((i + 1) * at[2]) as usize]) } self.under = u }
        c.draw(self.out.px(), w, at[0] as usize, at[1] as usize, at[2] as usize, look);
    }
    pub fn px(&mut self) -> &mut [u32] { self.out.px() }
    /// Gives the picture to the window. `at`: where on the screen. `part`: only the core changed. `alpha`: 0 to 255 for the whole.
    pub fn put(&self, h: HWND, at: (i32, i32), alpha: u8, part: bool) { unsafe {
        let b = BLENDFUNCTION { BlendOp: AC_SRC_OVER as u8, BlendFlags: 0, SourceConstantAlpha: alpha, AlphaFormat: AC_SRC_ALPHA as u8 }; let c = self.core; let d = RECT { left: c[0], top: c[1], right: c[0] + c[2], bottom: c[1] + c[2] }; let (p, z, o) = (POINT { x: at.0, y: at.1 }, SIZE { cx: self.w, cy: self.h }, POINT::default());
        let i = UPDATELAYEREDWINDOWINFO { cbSize: size_of::<UPDATELAYEREDWINDOWINFO>() as u32, hdcDst: HDC::default(), pptDst: &p, psize: &z, hdcSrc: self.out.dc, pptSrc: &o, crKey: COLORREF(0), pblend: &b, dwFlags: ULW_ALPHA, prcDirty: if part { &d } else { std::ptr::null() } }; let _ = UpdateLayeredWindowIndirect(h, &i);
    } }
}
