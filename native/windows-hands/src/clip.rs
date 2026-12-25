//! The clipboard as the last way to put text into a field. What the owner had in it is kept and given back.
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::System::DataExchange::*;
use windows::Win32::System::Memory::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub struct Kept { list: Vec<(u32, Vec<u8>)>, ours: u32, /** what we put there */ text: Vec<u8> }
const MOST: usize = 64 << 20;
/// Another program may hold it for a moment.
unsafe fn open(h: Option<HWND>) -> bool { for _ in 0..25 { if OpenClipboard(h).is_ok() { return true } std::thread::sleep(std::time::Duration::from_millis(12)) } false }
unsafe fn bytes(f: u32) -> Option<Vec<u8>> { let g = HGLOBAL(GetClipboardData(f).ok()?.0); let n = GlobalSize(g); let p = GlobalLock(g); if p.is_null() { return None } let v = std::slice::from_raw_parts(p as *const u8, n).to_vec(); let _ = GlobalUnlock(g); Some(v) }
unsafe fn set(f: u32, b: &[u8]) -> bool { let Ok(g) = GlobalAlloc(GMEM_MOVEABLE, b.len().max(1)) else { return false }; let p = GlobalLock(g) as *mut u8; if p.is_null() { let _ = GlobalFree(Some(g)); return false } std::ptr::copy_nonoverlapping(b.as_ptr(), p, b.len()); let _ = GlobalUnlock(g); if SetClipboardData(f, Some(HANDLE(g.0))).is_ok() { true } else { let _ = GlobalFree(Some(g)); false } }
/// Neither the clipboard history of Windows nor other devices need to see what only passes through.
unsafe fn quiet(have: &[(u32, Vec<u8>)]) { for (n, v) in [(w!("ExcludeClipboardContentFromMonitorProcessing"), 1u32), (w!("CanIncludeInClipboardHistory"), 0), (w!("CanUploadToCloudClipboard"), 0)] { let f = RegisterClipboardFormatW(n); if f != 0 && !have.iter().any(|x| x.0 == f) { set(f, &v.to_le_bytes()); } } }
/// A window of our own is needed to own the clipboard. It goes at once: nobody here would answer the messages sent to it.
unsafe fn with(f: impl FnOnce() -> bool) -> bool { let Ok(h) = CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), w!(""), WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, None, None) else { return false }; let ok = open(Some(h)) && { let r = f(); let _ = CloseClipboard(); r }; let _ = DestroyWindow(h); ok }
/// Puts the text there. None: what the owner has in it cannot be kept, so it is left alone.
pub fn lend(text: &str) -> Option<Kept> { unsafe {
    if !open(None) { return None } let (mut list, mut f, mut all, mut any, mut cut) = (vec![], 0, 0, false, false); let mut names = vec![];
    // Pictures come as plain bytes too (8, 17), and OLE makes its own two again. Handles that are not memory cannot be copied like this.
    loop { f = EnumClipboardFormats(f); if f == 0 { break } any = true; let mut b = [0u16; 64]; let n = GetClipboardFormatNameW(f, &mut b); let name = String::from_utf16_lossy(&b[..n.max(0) as usize]); if matches!(f, 2 | 3 | 9 | 14 | 0x80..=0x8E | 0x200..=0x3FF) || matches!(name.as_str(), "DataObject" | "Ole Private Data") { names.push(f); continue }
        if let Some(b) = bytes(f) { all += b.len(); if all > MOST { cut = true; break } list.push((f, b)) } }
    let _ = CloseClipboard(); if cut || (any && list.is_empty()) || (names.contains(&14) && !list.iter().any(|x| matches!(x.0, 1 | 8 | 13 | 17))) { return None }
    let w: Vec<u8> = text.replace("\r\n", "\n").replace('\n', "\r\n").encode_utf16().chain([0]).flat_map(|u| u.to_le_bytes()).collect();
    if !with(|| { if EmptyClipboard().is_err() { return false } let ok = set(13, &w); quiet(&[]); ok }) { give(Kept { list, ours: 0, text: w }); return None }
    Some(Kept { list, ours: GetClipboardSequenceNumber(), text: w })
} }
/// Windows counts a change also when it makes another form of the same text for a program that asked. So the text itself decides.
unsafe fn still(w: &[u8]) -> bool { if !open(None) { return false } let r = bytes(13).is_some_and(|b| b.starts_with(w)); let _ = CloseClipboard(); r }
/// Gives back what was there, unless somebody copied something new in between.
pub fn give(k: Kept) { unsafe { if k.ours != 0 && GetClipboardSequenceNumber() != k.ours && !still(&k.text) { return } for _ in 0..3 { if with(|| { if EmptyClipboard().is_err() { return false } let mut ok = true; for (f, b) in &k.list { ok &= set(*f, b) } if !k.list.is_empty() { quiet(&k.list) } ok }) { return } } } }
