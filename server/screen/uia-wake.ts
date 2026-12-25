/** Rules for waking Chrome, Edge and Electron so the Windows helper can read their controls.
 * The helper does the real work in native/windows-hands/src/wake.rs. These same rules are tested on Linux.
 * Never set a global screen-reader flag. Never start Chrome with a debug port. */

export const RENDER_WIDGET = 'Chrome_RenderWidgetHostHWND';
/** WebView2 host windows. WhatsApp Desktop (WinUI) and new Teams put the page in these. */
export const WEBVIEW_HOST = /^Chrome_WidgetWin_[01]$/;
export const WM_GETOBJECT = 0x003d;
/** OBJID_CLIENT as LPARAM. Chromium answers this on the render widget and builds the page tree. */
export const OBJID_CLIENT = -4;
/** UiaRootObjectId. What UI Automation asks for. */
export const UIA_ROOT_OBJECT_ID = -25;
export const WAIT_MS = 2000;

export function isRenderWidget(className: string): boolean {
  return className === RENDER_WIDGET;
}

export function isWebViewHost(className: string): boolean {
  return WEBVIEW_HOST.test(className);
}

/** True when this window has a Chromium render widget or a WebView2 host, so it is Chrome, Edge, Electron, WhatsApp Desktop or Teams. */
export function needsWake(childClasses: readonly string[]): boolean {
  return childClasses.some((c) => isRenderWidget(c) || isWebViewHost(c));
}

export function hasDocument(roles: readonly string[]): boolean {
  return roles.includes('document');
}

/** What the helper sends to one render widget: WM_GETOBJECT with OBJID_CLIENT, then UiaRootObjectId. */
export function wakeMessages(): { msg: number; lParam: number }[] {
  return [
    { msg: WM_GETOBJECT, lParam: OBJID_CLIENT },
    { msg: WM_GETOBJECT, lParam: UIA_ROOT_OBJECT_ID },
  ];
}

export type LazyPage = {
  childClasses: readonly string[];
  /** Roles UI Automation can see right now. */
  roles: () => readonly string[];
  /** Chromium stays asleep until WM_GETOBJECT reaches the render widget. */
  onGetObject: (msg: number, lParam: number) => void;
};

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wake if needed, wait until a Document exists, then read. Same order as the helper. */
export async function readAfterWake<T>(page: LazyPage, read: () => T, waitMs = WAIT_MS): Promise<T> {
  if (needsWake(page.childClasses) && !hasDocument(page.roles())) {
    for (const m of wakeMessages()) page.onGetObject(m.msg, m.lParam);
    const end = Date.now() + waitMs;
    while (!hasDocument(page.roles()) && Date.now() < end) await nap(10);
  }
  return read();
}
