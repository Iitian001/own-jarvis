/** The Jarvis program for Windows (native/windows-app) shows this page in its own window. In a normal browser none of this is there. */
const shell = (globalThis as { chrome?: { webview?: { postMessage(m: string): void } } }).chrome?.webview;
export const inApp = !!shell;
/** "Sign this window in again." The program gets a new link and opens it. */
export const askLink = (): void => shell?.postMessage('link');
/** A Windows message next to the clock. A click on it opens the window. */
export const notice = (title: string, text: string): void => shell?.postMessage(JSON.stringify({ notice: { title, text } }));
