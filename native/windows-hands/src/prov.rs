//! Accessibility provider for the practice window. Used with --uia under Wine, which does not expose plain controls itself, and with --web everywhere.
//! --web: two of its buttons act like a hostile web page: they call themselves a tab and a text field. --blind: text fields do not tell what is in them.
use windows::core::*; use windows::Win32::Foundation::*; use windows::Win32::System::Com::*; use windows::Win32::System::Ole::*; use windows::Win32::System::Variant::*; use windows::Win32::UI::Accessibility::*; use windows::Win32::UI::WindowsAndMessaging::*;
#[implement(IRawElementProviderSimple, IRawElementProviderFragment, IRawElementProviderFragmentRoot)]
pub struct Prov { pub top: isize, pub id: i32 } // id 0 = the window
unsafe fn kids(t: isize) -> Vec<i32> { let mut v = vec![]; let mut c = GetWindow(HWND(t as _), GW_CHILD).unwrap_or_default(); while !c.0.is_null() { v.push(GetDlgCtrlID(c)); c = GetWindow(c, GW_HWNDNEXT).unwrap_or_default() } v }
impl Prov { fn h(&self) -> HWND { unsafe { let t = HWND(self.top as _); if self.id == 0 { t } else { GetDlgItem(Some(t), self.id).unwrap_or_default() } } }
    fn go(&self, id: i32) -> IRawElementProviderFragment { Prov { top: self.top, id }.into() }
    fn kind(&self) -> (UIA_CONTROLTYPE_ID, bool) { if self.id == 6 { return (UIA_TabItemControlTypeId, false) } if self.id == 7 { return (UIA_EditControlTypeId, false) } unsafe { let mut c = [0u16; 32]; let n = GetClassNameW(self.h(), &mut c) as usize; let s = GetWindowLongW(self.h(), GWL_STYLE) as u32; match String::from_utf16_lossy(&c[..n]).to_lowercase().as_str() { "edit" => (UIA_EditControlTypeId, s & 0x20 != 0), "static" => (UIA_TextControlTypeId, false), "button" if s & 0xF == 3 => (UIA_CheckBoxControlTypeId, false), "button" => (UIA_ButtonControlTypeId, false), _ => (UIA_WindowControlTypeId, false) } } }
    fn text(&self) -> String { unsafe { let mut b = [0u16; 300]; let n = SendMessageW(self.h(), WM_GETTEXT, Some(WPARAM(300)), Some(LPARAM(b.as_mut_ptr() as _))).0 as usize; String::from_utf16_lossy(&b[..n]) } } }
fn arg(a: &str) -> bool { std::env::args().any(|x| x == a) }
/// Reading and filling a field through UI Automation, as real edit boxes allow.
#[implement(IValueProvider)] struct Val(isize);
impl IValueProvider_Impl for Val_Impl { fn SetValue(&self, v: &PCWSTR) -> Result<()> { unsafe { let h = HWND(self.0 as _); SendMessageW(h, WM_SETTEXT, None, Some(LPARAM(v.0 as _))); SendMessageW(GetParent(h)?, WM_COMMAND, Some(WPARAM(0x300 << 16 | GetDlgCtrlID(h) as usize)), Some(LPARAM(self.0))); Ok(()) } }
    fn Value(&self) -> Result<BSTR> { unsafe { let h = HWND(self.0 as _); Ok(BSTR::from(Prov { top: GetParent(h)?.0 as isize, id: GetDlgCtrlID(h) }.text().as_str())) } }
    fn IsReadOnly(&self) -> Result<BOOL> { Ok(false.into()) } }
#[implement(IToggleProvider)] struct Tick(isize);
impl IToggleProvider_Impl for Tick_Impl { fn Toggle(&self) -> Result<()> { unsafe { PostMessageW(Some(HWND(self.0 as _)), 0xF5, WPARAM(0), LPARAM(0)) } }
    fn ToggleState(&self) -> Result<ToggleState> { Ok(ToggleState(unsafe { SendMessageW(HWND(self.0 as _), 0xF0, None, None).0 as i32 })) } }
impl IRawElementProviderSimple_Impl for Prov_Impl {
    fn ProviderOptions(&self) -> Result<ProviderOptions> { Ok(ProviderOptions_ServerSideProvider | ProviderOptions_UseComThreading) }
    fn GetPatternProvider(&self, p: UIA_PATTERN_ID) -> Result<IUnknown> { let (k, pw) = self.kind(); if p == UIA_ValuePatternId && k == UIA_EditControlTypeId && self.id != 7 && !pw && !arg("--blind") { return Ok(IValueProvider::from(Val(self.h().0 as isize)).into()) }
        if p == UIA_TogglePatternId && k == UIA_CheckBoxControlTypeId { return Ok(IToggleProvider::from(Tick(self.h().0 as isize)).into()) } Err(Error::from(E_NOTIMPL)) }
    fn GetPropertyValue(&self, p: UIA_PROPERTY_ID) -> Result<VARIANT> { let (k, pw) = self.kind(); let edit = k == UIA_EditControlTypeId && self.id != 7 && !pw && !arg("--blind"); let tick = k == UIA_CheckBoxControlTypeId;
        #[allow(non_upper_case_globals)] Ok(match p { UIA_ControlTypePropertyId => VARIANT::from(k.0), UIA_IsPasswordPropertyId => VARIANT::from(pw), UIA_IsControlElementPropertyId | UIA_IsEnabledPropertyId => VARIANT::from(true), UIA_IsOffscreenPropertyId => VARIANT::from(false),
            UIA_HasKeyboardFocusPropertyId => VARIANT::from(unsafe { windows::Win32::UI::Input::KeyboardAndMouse::GetFocus() } == self.h()),
            UIA_NamePropertyId => VARIANT::from(BSTR::from(match self.id { 10 => "Your name".into(), 11 => "Password".into(), _ => self.text() }.as_str())),
            UIA_FrameworkIdPropertyId => VARIANT::from(BSTR::from(if arg("--web") { "Chrome" } else { "Win32" })),
            UIA_ValueValuePropertyId if edit => VARIANT::from(BSTR::from(self.text().as_str())), UIA_IsValuePatternAvailablePropertyId => VARIANT::from(edit), UIA_ValueIsReadOnlyPropertyId if edit => VARIANT::from(false),
            UIA_IsTogglePatternAvailablePropertyId => VARIANT::from(tick), UIA_ToggleToggleStatePropertyId if tick => VARIANT::from(unsafe { SendMessageW(self.h(), 0xF0, None, None).0 as i32 }), _ => VARIANT::default() }) }
    fn HostRawElementProvider(&self) -> Result<IRawElementProviderSimple> { unsafe { UiaHostProviderFromHwnd(self.h()) } }
}
impl IRawElementProviderFragment_Impl for Prov_Impl {
    fn Navigate(&self, d: NavigateDirection) -> Result<IRawElementProviderFragment> { unsafe { let v = kids(self.top); let i = v.iter().position(|x| *x == self.id); #[allow(non_upper_case_globals)] let t = match (d, self.id) { (NavigateDirection_FirstChild, 0) => v.first().copied(), (NavigateDirection_LastChild, 0) => v.last().copied(), (NavigateDirection_Parent, x) if x != 0 => Some(0), (NavigateDirection_NextSibling, x) if x != 0 => i.and_then(|i| v.get(i + 1).copied()), (NavigateDirection_PreviousSibling, x) if x != 0 => i.and_then(|i| i.checked_sub(1)).map(|i| v[i]), _ => None }; t.map(|t| self.go(t)).ok_or(Error::from(E_NOTIMPL)) } }
    fn GetRuntimeId(&self) -> Result<*mut SAFEARRAY> { if self.id == 0 { return Err(Error::from(E_NOTIMPL)) } unsafe { let a = SafeArrayCreateVector(VT_I4, 0, 2); for (k, v) in [(0, 3i32), (1, self.id)] { SafeArrayPutElement(a, &k, &v as *const _ as _)? } Ok(a) } }
    fn BoundingRectangle(&self) -> Result<UiaRect> { let mut r = RECT::default(); unsafe { GetWindowRect(self.h(), &mut r)? } Ok(UiaRect { left: r.left as f64, top: r.top as f64, width: (r.right - r.left) as f64, height: (r.bottom - r.top) as f64 }) }
    fn GetEmbeddedFragmentRoots(&self) -> Result<*mut SAFEARRAY> { Ok(std::ptr::null_mut()) }
    fn SetFocus(&self) -> Result<()> { Ok(()) }
    fn FragmentRoot(&self) -> Result<IRawElementProviderFragmentRoot> { Ok(Prov { top: self.top, id: 0 }.into()) }
}
impl IRawElementProviderFragmentRoot_Impl for Prov_Impl { fn ElementProviderFromPoint(&self, _x: f64, _y: f64) -> Result<IRawElementProviderFragment> { Err(Error::from(E_NOTIMPL)) } fn GetFocus(&self) -> Result<IRawElementProviderFragment> { unsafe { let f = windows::Win32::UI::Input::KeyboardAndMouse::GetFocus(); let i = GetDlgCtrlID(f); if i > 0 { Ok(self.go(i)) } else { Err(Error::from(E_NOTIMPL)) } } } }
pub unsafe fn answer(h: HWND, w: WPARAM, l: LPARAM) -> Option<LRESULT> { let id = GetDlgCtrlID(h); let p: IRawElementProviderSimple = Prov { top: if id > 0 { GetParent(h).ok()?.0 as isize } else { h.0 as isize }, id }.into(); (l.0 as i32 == UiaRootObjectId).then(|| UiaReturnRawElementProvider(h, w, l, &p)) }
pub fn sta() { unsafe { let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED); } }
