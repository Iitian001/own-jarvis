//! Start with Windows (for this user only, no administrator) and the Start menu entry.
use crate::conf::{conf, exe, log};
use windows::{core::*, Win32::{Foundation::*, System::{Com::*, Registry::*}, UI::Shell::*}};

const RUN: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
/// Where Windows notes that the owner switched an entry off in Task Manager or in Settings.
const ASKED: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run");
const NAME: PCWSTR = w!("Jarvis");

fn line() -> String { format!("\"{}\" --hidden", exe().display()) }
/// On = our own line is there, and Windows was not told to skip it.
pub fn autostart() -> bool { unsafe {
    let mut b = [0u16; 1024]; let mut n = 2048u32; if RegGetValueW(HKEY_CURRENT_USER, RUN, NAME, RRF_RT_REG_SZ, None, Some(b.as_mut_ptr() as _), Some(&mut n)) != ERROR_SUCCESS { return false }
    let mut a = [0u8; 64]; let mut k = 64u32; let off = RegGetValueW(HKEY_CURRENT_USER, ASKED, NAME, RRF_RT_REG_BINARY, None, Some(a.as_mut_ptr() as _), Some(&mut k)) == ERROR_SUCCESS && a[0] & 1 == 1;
    !off && String::from_utf16_lossy(&b[..(n as usize / 2).saturating_sub(1)]).eq_ignore_ascii_case(&line())
} }
pub fn set_autostart(on: bool) -> bool { unsafe {
    let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, ASKED, NAME);
    if on { let v = HSTRING::from(line()); let r = RegSetKeyValueW(HKEY_CURRENT_USER, RUN, NAME, REG_SZ.0, Some(v.as_ptr() as _), (v.len() as u32 + 1) * 2); if r != ERROR_SUCCESS { log(&format!("start with Windows: {r:?}")) } } else { let _ = RegDeleteKeyValueW(HKEY_CURRENT_USER, RUN, NAME); }
    log(if on { "start with Windows: on" } else { "start with Windows: off" }); autostart() == on
} }

fn link_file() -> Result<std::path::PathBuf> { unsafe { let p = SHGetKnownFolderPath(&FOLDERID_Programs, KNOWN_FOLDER_FLAG(0), None)?; let s = p.to_string().unwrap_or_default(); CoTaskMemFree(Some(p.0 as _)); Ok(std::path::PathBuf::from(s).join("Jarvis.lnk")) } }
pub fn start_menu() -> Result<()> { unsafe {
    let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?; let me = HSTRING::from(exe().as_path());
    l.SetPath(&me)?; l.SetWorkingDirectory(&HSTRING::from(conf().root.as_path()))?; l.SetDescription(w!("Your own assistant on this laptop"))?; l.SetIconLocation(&me, 0)?;
    l.cast::<IPersistFile>()?.Save(&HSTRING::from(link_file()?.as_path()), true)
} }
/// Takes away what this program put into Windows. Its folder is removed by "npm run app:remove".
pub fn remove() { set_autostart(false); if let Ok(f) = link_file() { let _ = std::fs::remove_file(f); } }
