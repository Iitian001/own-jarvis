//! Screen pictures. Desktop Duplication hands us the list of changed rectangles, so a quiet screen costs nothing. Plain GDI copy plus a tile compare is the fallback.
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct3D::*;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::Win32::Graphics::Dxgi::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::UI::WindowsAndMessaging::*;

struct Out { dup: IDXGIOutputDuplication, ctx: ID3D11DeviceContext, stage: ID3D11Texture2D, r: RECT, fresh: bool }
pub struct Cap { outs: Vec<Out>, pub mode: &'static str, pub why: String, v: RECT, buf: Vec<u8>, seen: bool, pending: Vec<RECT>, gdi: Option<(HDC, HBITMAP, *mut u8)>, used: Instant }
fn virt() -> RECT { unsafe { let (x, y) = (GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN)); RECT { left: x, top: y, right: x + GetSystemMetrics(SM_CXVIRTUALSCREEN), bottom: y + GetSystemMetrics(SM_CYVIRTUALSCREEN) } } }
fn w(r: &RECT) -> i32 { r.right - r.left } fn h(r: &RECT) -> i32 { r.bottom - r.top }
fn cut(a: &RECT, b: &RECT) -> Option<RECT> { let r = RECT { left: a.left.max(b.left), top: a.top.max(b.top), right: a.right.min(b.right), bottom: a.bottom.min(b.bottom) }; (w(&r) > 0 && h(&r) > 0).then_some(r) }
fn join(v: &[RECT]) -> Option<RECT> { v.iter().copied().reduce(|a, b| RECT { left: a.left.min(b.left), top: a.top.min(b.top), right: a.right.max(b.right), bottom: a.bottom.max(b.bottom) }) }

impl Cap {
    pub fn new() -> Cap { let v = virt(); Cap { outs: vec![], mode: "none", why: String::new(), v, buf: vec![], seen: false, pending: vec![], gdi: None, used: Instant::now() } }
    fn open(&mut self) {
        self.close(); self.v = virt(); self.buf = vec![0; (w(&self.v) * h(&self.v) * 4).max(0) as usize]; self.seen = false;
        match unsafe { Self::dxgi() } { Ok(o) if !o.is_empty() => { self.outs = o; self.mode = "dxgi" } r => { self.why = r.err().map(|e| e.to_string()).unwrap_or("no outputs".into()); self.mode = "gdi"; unsafe { self.gdi_open() } } }
    }
    pub fn close(&mut self) { self.outs.clear(); if let Some((d, b, _)) = self.gdi.take() { unsafe { let _ = DeleteDC(d); let _ = DeleteObject(b.into()); } } self.mode = "none"; self.pending.clear() }
    pub fn idle(&mut self) { if self.mode != "none" && self.used.elapsed() > Duration::from_secs(30) { self.close(); self.buf = vec![] } }
    unsafe fn dxgi() -> Result<Vec<Out>> {
        let f: IDXGIFactory1 = CreateDXGIFactory1()?; let mut v = vec![]; let mut i = 0;
        while let Ok(ad) = f.EnumAdapters1(i) { i += 1; let mut j = 0; let mut dev: Option<(ID3D11Device, ID3D11DeviceContext)> = None;
            while let Ok(o) = ad.EnumOutputs(j) { j += 1; let d = o.GetDesc()?; if !d.AttachedToDesktop.as_bool() { continue }
                if d.Rotation.0 > 1 { return Err(Error::new(E_NOTIMPL, "rotated screen")) }
                if dev.is_none() { let (mut a, mut c) = (None, None); D3D11CreateDevice(&ad, D3D_DRIVER_TYPE_UNKNOWN, HMODULE::default(), D3D11_CREATE_DEVICE_BGRA_SUPPORT, None, D3D11_SDK_VERSION, Some(&mut a), None, Some(&mut c))?; dev = a.zip(c) }
                let (dv, ctx) = dev.clone().unwrap(); let dup = o.cast::<IDXGIOutput1>()?.DuplicateOutput(&dv)?; let r = d.DesktopCoordinates; let mut st = None;
                dv.CreateTexture2D(&D3D11_TEXTURE2D_DESC { Width: w(&r) as u32, Height: h(&r) as u32, MipLevels: 1, ArraySize: 1, Format: DXGI_FORMAT_B8G8R8A8_UNORM, SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, Usage: D3D11_USAGE_STAGING, CPUAccessFlags: D3D11_CPU_ACCESS_READ.0 as u32, ..Default::default() }, None, Some(&mut st))?;
                v.push(Out { dup, ctx, stage: st.unwrap(), r, fresh: true }) } }
        Ok(v)
    }
    unsafe fn gdi_open(&mut self) {
        let s = GetDC(None); let d = CreateCompatibleDC(Some(s)); ReleaseDC(None, s); let mut p = std::ptr::null_mut();
        let bi = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: 40, biWidth: w(&self.v), biHeight: -h(&self.v), biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() };
        if let Ok(b) = CreateDIBSection(Some(d), &bi, DIB_RGB_COLORS, &mut p, None, 0) { SelectObject(d, b.into()); self.gdi = Some((d, b, p as _)) }
    }
    /// Collects what changed since the last call. Waits at most ms for a first change.
    fn poll(&mut self, ms: u32) -> Vec<RECT> {
        self.used = Instant::now(); if self.mode == "none" || { let v = virt(); v != self.v } { self.open() }
        if self.mode == "gdi" { let t = Instant::now(); loop { let r = unsafe { self.gdi_poll() }; if !r.is_empty() || t.elapsed().as_millis() as u32 >= ms { return r } std::thread::sleep(Duration::from_millis(8)) } }
        let mut all = vec![]; let n = self.outs.len() as u32;
        for k in 0..self.outs.len() { match unsafe { self.grab(k, ms / n) } { Ok(mut v) => all.append(&mut v), Err(e) => { // resolution change, full-screen game, lock screen: start over
            self.why = e.to_string(); self.open(); if self.mode == "gdi" { return self.poll(0) } break } } }
        all
    }
    unsafe fn grab(&mut self, k: usize, ms: u32) -> Result<Vec<RECT>> {
        let o = &mut self.outs[k]; let mut fi = DXGI_OUTDUPL_FRAME_INFO::default(); let mut res = None;
        match o.dup.AcquireNextFrame(ms, &mut fi, &mut res) { Err(e) if e.code() == DXGI_ERROR_WAIT_TIMEOUT => return Ok(vec![]), r => r? }
        let done = (|| -> Result<Vec<RECT>> {
            let mut rs = vec![]; let size = RECT { left: 0, top: 0, right: w(&o.r), bottom: h(&o.r) };
            if o.fresh { rs.push(size); o.fresh = false } else if fi.TotalMetadataBufferSize > 0 {
                let mut need = 0; let mut mv = vec![DXGI_OUTDUPL_MOVE_RECT::default(); fi.TotalMetadataBufferSize as usize / 24 + 1];
                o.dup.GetFrameMoveRects((mv.len() * 24) as u32, mv.as_mut_ptr(), &mut need)?; rs.extend(mv.iter().take(need as usize / 24).map(|m| m.DestinationRect));
                let mut d = vec![RECT::default(); fi.TotalMetadataBufferSize as usize / 16 + 1]; o.dup.GetFrameDirtyRects((d.len() * 16) as u32, d.as_mut_ptr(), &mut need)?; rs.extend(d.iter().take(need as usize / 16)) }
            if rs.is_empty() { return Ok(rs) }
            let tex: ID3D11Texture2D = res.as_ref().ok_or(Error::from(E_FAIL))?.cast()?;
            for r in &rs { o.ctx.CopySubresourceRegion(&o.stage, 0, r.left as u32, r.top as u32, 0, &tex, 0, Some(&D3D11_BOX { left: r.left as u32, top: r.top as u32, front: 0, right: r.right as u32, bottom: r.bottom as u32, back: 1 })) }
            let mut m = D3D11_MAPPED_SUBRESOURCE::default(); o.ctx.Map(&o.stage, 0, D3D11_MAP_READ, 0, Some(&mut m))?;
            let (dx, dy) = (o.r.left - self.v.left, o.r.top - self.v.top); let st = w(&self.v) as usize * 4;
            for r in rs.iter().filter_map(|r| cut(r, &size)) { for y in r.top..r.bottom { let n = w(&r) as usize * 4; let a = (m.pData as *const u8).add(y as usize * m.RowPitch as usize + r.left as usize * 4); let b = (y + dy) as usize * st + (r.left + dx) as usize * 4; std::ptr::copy_nonoverlapping(a, self.buf.as_mut_ptr().add(b), n) } }
            o.ctx.Unmap(&o.stage, 0); Ok(rs.into_iter().map(|r| RECT { left: r.left + o.r.left, right: r.right + o.r.left, top: r.top + o.r.top, bottom: r.bottom + o.r.top }).collect())
        })(); let _ = o.dup.ReleaseFrame(); done
    }
    unsafe fn gdi_poll(&mut self) -> Vec<RECT> {
        let Some((d, _, p)) = self.gdi else { return vec![] }; let (ww, hh) = (w(&self.v), h(&self.v)); let s = GetDC(None); let _ = BitBlt(d, 0, 0, ww, hh, Some(s), self.v.left, self.v.top, SRCCOPY); ReleaseDC(None, s); let _ = GdiFlush();
        let new = std::slice::from_raw_parts(p, (ww * hh * 4) as usize); if !self.seen { self.seen = true; self.buf.copy_from_slice(new); return vec![self.v] }
        const T: i32 = 64; let st = ww as usize * 4; let mut v: Vec<RECT> = vec![];
        for ty in (0..hh).step_by(T as usize) { let y1 = (ty + T).min(hh); let (a, b) = (ty as usize * st, y1 as usize * st); if new[a..b] == self.buf[a..b] { continue }
            for tx in (0..ww).step_by(T as usize) { let x1 = (tx + T).min(ww); let (l, r) = (tx as usize * 4, x1 as usize * 4);
                if (ty..y1).any(|y| { let o = y as usize * st; new[o + l..o + r] != self.buf[o + l..o + r] }) { let q = RECT { left: tx + self.v.left, top: ty + self.v.top, right: x1 + self.v.left, bottom: y1 + self.v.top }; match v.last_mut() { Some(p) if p.top == q.top && p.right == q.left => p.right = q.right, _ => v.push(q) } } }
            self.buf[a..b].copy_from_slice(&new[a..b]) }
        v
    }
    /// {"full":true} or {"rect":[x,y,w,h]} or, by default, only the area that changed since the last picture.
    pub fn shot(&mut self, m: &Value) -> Value {
        let t = Instant::now(); let mut d = self.poll(m["wait"].as_u64().unwrap_or(0) as u32); self.pending.append(&mut d); let grab = t.elapsed();
        let n = |k: usize| m["rect"][k].as_i64().unwrap_or(0) as i32;
        let want = if m["full"] == true { Some(self.v) } else if m["rect"].is_array() { cut(&RECT { left: n(0), top: n(1), right: n(0) + n(2), bottom: n(1) + n(3) }, &self.v) } else { join(&self.pending).and_then(|r| cut(&r, &self.v)) };
        let dirty: Vec<[i32; 4]> = self.pending.iter().map(|r| [r.left, r.top, w(r), h(r)]).collect(); if m["peek"] != true { self.pending.clear() }
        let Some(r) = want else { return json!({"changed":false,"mode":self.mode,"grab_ms":grab.as_secs_f64()*1e3}) };
        if m["image"] == false { return json!({"changed":!dirty.is_empty(),"dirty":dirty,"mode":self.mode,"grab_ms":grab.as_secs_f64()*1e3}) }
        let t = Instant::now(); let st = w(&self.v) as usize * 4; let sc = if m["half"] == true { 2usize } else { 1 }; let (ow, oh) = (w(&r) as usize / sc, h(&r) as usize / sc); if ow == 0 || oh == 0 || ow > 65000 || oh > 65000 { return json!({"changed":false}) }
        let mut px = Vec::with_capacity(ow * oh * 4); let (x0, y0) = ((r.left - self.v.left) as usize * 4, (r.top - self.v.top) as usize);
        for y in 0..oh { let a = (y0 + y * sc) * st + x0; if sc == 1 { px.extend_from_slice(&self.buf[a..a + ow * 4]) } else { for x in 0..ow { let i = a + x * 8; for c in 0..4 { px.push(((self.buf[i + c] as u16 + self.buf[i + 4 + c] as u16 + self.buf[i + st + c] as u16 + self.buf[i + st + 4 + c] as u16) / 4) as u8) } } } }
        let mut j = Vec::with_capacity(ow * oh / 6); let r2 = jpeg_encoder::Encoder::new(&mut j, m["q"].as_u64().unwrap_or(70) as u8).encode(&px, ow as u16, oh as u16, jpeg_encoder::ColorType::Bgra);
        if let Err(e) = r2 { return json!({"err":e.to_string()}) }
        json!({"changed":!dirty.is_empty(),"dirty":dirty.iter().take(32).collect::<Vec<_>>(),"rect":[r.left,r.top,w(&r),h(&r)],"w":ow,"h":oh,"bytes":j.len(),"mode":self.mode,"why":self.why,"grab_ms":grab.as_secs_f64()*1e3,"enc_ms":t.elapsed().as_secs_f64()*1e3,"jpeg":b64(&j)})
    }
    /// Returns once nothing bigger than a blinking caret has changed for `quiet` ms.
    pub fn settle(&mut self, quiet: u64, max: u64) -> Value {
        let t = Instant::now(); let mut last = Instant::now(); let mut first = None;
        loop { let mut d = self.poll(4); d.retain(|r| w(r) * h(r) > if self.mode == "gdi" { 64 * 64 } else { 900 }); if !d.is_empty() { last = Instant::now(); first.get_or_insert(t.elapsed().as_millis() as u64); self.pending.append(&mut d) }
            let done = last.elapsed().as_millis() as u64 >= quiet; if done || t.elapsed().as_millis() as u64 >= max || crate::state::halted() { return json!({"settled":done,"ms":t.elapsed().as_millis() as u64,"first_change_ms":first,"mode":self.mode}) } }
    }
}
fn b64(d: &[u8]) -> String { const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; let mut o = Vec::with_capacity(d.len() * 4 / 3 + 4);
    for c in d.chunks(3) { let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32; o.push(A[(n >> 18) as usize & 63]); o.push(A[(n >> 12) as usize & 63]); o.push(if c.len() > 1 { A[(n >> 6) as usize & 63] } else { b'=' }); o.push(if c.len() > 2 { A[n as usize & 63] } else { b'=' }) } String::from_utf8(o).unwrap() }
