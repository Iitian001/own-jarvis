//! Runs one program so that it can be ended completely: jarvis-box.exe [options] -- program args...
//! It sits in a Windows job: a limit on memory and on the number of programs, and everything it started ends with it, also when Jarvis or this file is ended.
//! --closed      also a Windows app container without any rights: no internet, no local network, and only the folders named here.
//! --read DIR    the closed program may read this folder      --write DIR   it may also change it
//! --memory MB   for all its programs together                --programs N  at the same time
//! --parent PID  end everything when this process is gone     --report FILE one line at the end: "exit code, most memory in MB, programs started"
use std::ffi::{c_void, OsStr, OsString};
use std::os::windows::ffi::OsStrExt;
use windows::core::{Result, PCWSTR, PWSTR};
use windows::Win32::Foundation::*;
use windows::Win32::Security::Authorization::*;
use windows::Win32::Security::Isolation::*;
use windows::Win32::Security::*;
use windows::Win32::Storage::FileSystem::*;
use windows::Win32::System::Console::*;
use windows::Win32::System::JobObjects::*;
use windows::Win32::System::Threading::*;

fn wide(s: &OsStr) -> Vec<u16> { s.encode_wide().chain(Some(0)).collect() }
/// One argument the way C programs read it back.
fn quote(out: &mut Vec<u16>, a: &OsStr) {
    let w: Vec<u16> = a.encode_wide().collect(); let (q, b) = (b'"' as u16, b'\\' as u16);
    if !out.is_empty() { out.push(b' ' as u16); } out.push(q); let mut n = 0;
    for c in w { if c == b { n += 1; } else { if c == q { out.extend(std::iter::repeat(b).take(n + 1)); } n = 0; } out.push(c); }
    out.extend(std::iter::repeat(b).take(n)); out.push(q);
}

unsafe fn container() -> Result<PSID> {
    let name = wide(OsStr::new("Jarvis.Workshop")); let n = PCWSTR(name.as_ptr());
    match CreateAppContainerProfile(n, n, n, None) { Ok(s) => Ok(s), Err(_) => DeriveAppContainerSidFromAppContainerName(n) }
}
unsafe fn allow(dir: &OsStr, sid: PSID, rights: u32) -> Result<()> {
    let d = wide(dir); let (mut old, mut sd, mut new) = (std::ptr::null_mut::<ACL>(), PSECURITY_DESCRIPTOR::default(), std::ptr::null_mut::<ACL>());
    GetNamedSecurityInfoW(PCWSTR(d.as_ptr()), SE_FILE_OBJECT, DACL_SECURITY_INFORMATION, None, None, Some(&mut old), None, &mut sd).ok()?;
    let e = EXPLICIT_ACCESS_W { grfAccessPermissions: rights, grfAccessMode: SET_ACCESS, grfInheritance: SUB_CONTAINERS_AND_OBJECTS_INHERIT, Trustee: TRUSTEE_W { TrusteeForm: TRUSTEE_IS_SID, TrusteeType: TRUSTEE_IS_WELL_KNOWN_GROUP, ptstrName: PWSTR(sid.0 as *mut u16), ..Default::default() } };
    SetEntriesInAclW(Some(&[e]), Some(old), &mut new).ok()?;
    SetNamedSecurityInfoW(PCWSTR(d.as_ptr()), SE_FILE_OBJECT, DACL_SECURITY_INFORMATION, None, None, Some(new), None).ok()
}

#[derive(Default)]
struct Asked { closed: bool, read: Vec<OsString>, write: Vec<OsString>, memory: usize, programs: u32, parent: u32, report: Option<OsString>, run: Vec<OsString> }
fn asked() -> Option<Asked> {
    let mut o = Asked { memory: 512, programs: 8, ..Default::default() }; let mut a = std::env::args_os().skip(1);
    while let Some(k) = a.next() {
        let num = |v: Option<OsString>| v.and_then(|v| v.to_str().and_then(|s| s.parse::<u32>().ok()));
        match k.to_str()? { "--closed" => o.closed = true, "--read" => o.read.push(a.next()?), "--write" => o.write.push(a.next()?), "--memory" => o.memory = num(a.next())? as usize, "--programs" => o.programs = num(a.next())?, "--parent" => o.parent = num(a.next())?, "--report" => o.report = Some(a.next()?), "--" => { o.run = a.collect(); break; } _ => return None }
    }
    if o.run.is_empty() { None } else { Some(o) }
}

unsafe fn go(o: &Asked) -> Result<u32> {
    let job = CreateJobObjectW(None, PCWSTR::null())?; let mut lim = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
    lim.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_JOB_MEMORY | JOB_OBJECT_LIMIT_ACTIVE_PROCESS | JOB_OBJECT_LIMIT_PRIORITY_CLASS | JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION;
    lim.BasicLimitInformation.ActiveProcessLimit = o.programs; lim.BasicLimitInformation.PriorityClass = BELOW_NORMAL_PRIORITY_CLASS.0; lim.JobMemoryLimit = o.memory << 20;
    let size = std::mem::size_of_val(&lim) as u32; SetInformationJobObject(job, JobObjectExtendedLimitInformation, &lim as *const _ as *const c_void, size)?;

    let sid = if o.closed { let s = container()?; for d in &o.read { allow(d, s, (FILE_GENERIC_READ | FILE_GENERIC_EXECUTE).0)?; } for d in &o.write { allow(d, s, (FILE_GENERIC_READ | FILE_GENERIC_WRITE | FILE_GENERIC_EXECUTE | DELETE).0)?; } Some(s) } else { None };
    let mut handles: Vec<HANDLE> = Vec::new(); let mut std3 = [HANDLE::default(); 3];
    for (i, h) in [STD_INPUT_HANDLE, STD_OUTPUT_HANDLE, STD_ERROR_HANDLE].into_iter().enumerate() { let x = GetStdHandle(h).unwrap_or_default(); if !x.is_invalid() { SetHandleInformation(x, HANDLE_FLAG_INHERIT.0, HANDLE_FLAG_INHERIT)?; std3[i] = x; if !handles.contains(&x) { handles.push(x); } } }

    let mut len = 0usize; let _ = InitializeProcThreadAttributeList(None, 3, None, &mut len); let mut room = vec![0usize; len / 8 + 1]; let list = LPPROC_THREAD_ATTRIBUTE_LIST(room.as_mut_ptr() as *mut c_void); InitializeProcThreadAttributeList(Some(list), 3, None, &mut len)?;
    // In the job from its first moment: there is no gap in which it could start something outside.
    UpdateProcThreadAttribute(list, 0, PROC_THREAD_ATTRIBUTE_JOB_LIST as usize, Some(&job as *const _ as *const c_void), std::mem::size_of::<HANDLE>(), None, None)?;
    if !handles.is_empty() { UpdateProcThreadAttribute(list, 0, PROC_THREAD_ATTRIBUTE_HANDLE_LIST as usize, Some(handles.as_ptr() as *const c_void), std::mem::size_of_val(&handles[..]), None, None)?; }
    let caps = SECURITY_CAPABILITIES { AppContainerSid: sid.unwrap_or_default(), Capabilities: std::ptr::null_mut(), CapabilityCount: 0, Reserved: 0 };
    if sid.is_some() { UpdateProcThreadAttribute(list, 0, PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES as usize, Some(&caps as *const _ as *const c_void), std::mem::size_of_val(&caps), None, None)?; }

    let mut line = Vec::new(); for a in &o.run { quote(&mut line, a); } line.push(0);
    let si = STARTUPINFOEXW { StartupInfo: STARTUPINFOW { cb: std::mem::size_of::<STARTUPINFOEXW>() as u32, dwFlags: STARTF_USESTDHANDLES, hStdInput: std3[0], hStdOutput: std3[1], hStdError: std3[2], ..Default::default() }, lpAttributeList: list }; let mut pi = PROCESS_INFORMATION::default(); let exe = wide(&o.run[0]);
    CreateProcessW(PCWSTR(exe.as_ptr()), Some(PWSTR(line.as_mut_ptr())), None, None, true, EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW, None, PCWSTR::null(), &si.StartupInfo, &mut pi)?;
    let _ = CloseHandle(pi.hThread); let mut wait = vec![pi.hProcess]; if o.parent != 0 { match OpenProcess(PROCESS_SYNCHRONIZE, false, o.parent) { Ok(h) => wait.push(h), Err(_) => { let _ = TerminateJobObject(job, 1); return Ok(1); } } }
    WaitForMultipleObjects(&wait, false, INFINITE); let mut code = 1u32; let _ = GetExitCodeProcess(pi.hProcess, &mut code);
    // What it left running ends now, and this file goes only when nothing is left.
    let _ = TerminateJobObject(job, 1); let mut acc = JOBOBJECT_BASIC_ACCOUNTING_INFORMATION::default();
    for _ in 0..500 { let n = std::mem::size_of_val(&acc) as u32; if QueryInformationJobObject(Some(job), JobObjectBasicAccountingInformation, &mut acc as *mut _ as *mut c_void, n, None).is_err() || acc.ActiveProcesses == 0 { break; } Sleep(10); }
    if let Some(f) = &o.report { let _ = QueryInformationJobObject(Some(job), JobObjectExtendedLimitInformation, &mut lim as *mut _ as *mut c_void, size, None); let _ = std::fs::write(f, format!("{} {} {}", code as i32, lim.PeakJobMemoryUsed >> 20, acc.TotalProcesses)); }
    Ok(code)
}

fn main() {
    let Some(o) = asked() else { eprintln!("jarvis-box: wrong arguments"); std::process::exit(120) };
    match unsafe { go(&o) } { Ok(c) => std::process::exit(c as i32), Err(e) => { eprintln!("jarvis-box: {} ({:#x})", e.message(), e.code().0); std::process::exit(121) } }
}
