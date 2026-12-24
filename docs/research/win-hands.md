# Fast Windows eyes and hands (track win-hands)
24 Dec 2026. Code: `/tmp/claude-0/s/764899734250/scratchpad/lab/win-hands`

## The answer
Use **one small Rust helper**, `jarvis-hands.exe` (0.8 MB, no installer, no runtime). Node starts it once and talks to it in JSON lines. It is written and it compiles.

**It has never run on real Windows.** It ran under Wine 12 rc3 on Linux. The self-test gave 33 passed, 0 failed, 3 skipped, three times in a row. Some main parts could not run there at all (list below), so the first job is one command on the owner's laptop:

    node selftest.ts --all

It clicks only inside its own practice window, checks and times each function, and saves `selftest-result.json`. `ci/windows.yml` does the same on GitHub's Windows machines (not run yet).

## What was tested and what was not
| Part | Wine test | Still unknown on Windows |
|---|---|---|
| Messages, list in memory, "only what changed" | passed | - |
| Read a window through UI Automation, one bulk call | passed, against a provider I wrote for the practice window | **real speed**, and how real apps answer |
| Press or fill through UI Automation patterns (no pointer) | **not run**: fell back to mouse and typing every time | everything |
| UI Automation event subscriptions | **not run**: Wine ignores them. Lists refreshed through window events (SetWinEventHook) and after our own steps | everything |
| Click, type (accents), scroll, drag, exact pointer position | passed, 1 screen at 100% | high-DPI, several monitors |
| Owner pause, Esc twice, killed helper lets go of the button | passed, using input from another program | a real hand, touchpad, touch screen, Remote Desktop |
| Desktop Duplication (changed areas from Windows) | **not run**: Wine lacks it, so the plain-copy fallback was tested | everything, including laptops with two graphics chips |
| Overlay: clicks pass through | passed | that it stays out of our own screenshots |
| Bring a window to front | passed | Windows' own focus-stealing rules |
| Administrator windows, lock screen, admin prompt | code only | everything |
| Start menu index, volume, media keys, Settings pages | skipped or not run | everything |
| COM (automation of other programs) | passed with a harmless system object | Excel, Word, classic Outlook |

## Numbers
**All from Wine on a shared 4-core Linux machine. None is a Windows number.** Time seen from Node, middle / slow (p50 / p95) ms, from the last run or as a range over three.

| | ms |
|---|---|
| Message there and back | 0.13 / 0.2 |
| Read the control list already in memory | 0.15 / 0.3 |
| List windows | 1.0 / 1.3 |
| Scroll until the app reacts | 0.8 to 1.3 |
| Other mouse input until paused | 0.4 to 0.7 (worst p95 2.8) |
| Whole screen 1920x1080, copy + JPEG, about 50 KB | 21 to 27 |
| Only the changed area, about 2 KB | 8 to 12 |
| Read 9 controls from scratch | 740 to 1180. This is Wine's slow accessibility layer and says nothing about Windows |
| Click by name | 63 to 116, mostly the same Wine layer |

The first two and the JPEG step are our own code, so they should carry over roughly. The rest must be measured on the laptop.

## Why it should be fast
1. **The control list is ready before it is needed.** The front window is read in one bulk call, then again after a change (15 ms of quiet, 60 ms at most). Turn it on with `watch` when the owner presses the talk key, so the reading happens while they speak.
2. **Many steps in one message.** A step can name something that is not on screen yet (`{"do":"press","name":"Next","ms":3000}`); the helper wakes when it appears. This is what the "one reply plans it all" method needs.
3. **Act and look in one trip.** `observe` returns only the lines that changed, so the model reads less.
4. **No pointer when possible.** Press and fill talk to the control directly.
5. **Separate threads** for hands, reading, pictures and routes. A stuck app does not delay pause or volume.
6. **Quiet means free.** Duplication has no background loop and is released after 30 s unused.

## Safety is inside the helper
- **Default is to ask.** Without approval it will only scroll, move, focus, bring a window forward, click into ordinary text boxes, tabs and drop-downs, open submenus, type plain text in ordinary boxes, and use a short list of keys. Every other press, click, drag or key returns `needs_approval` with the exact target. No word list is involved.
- **An approval fits one target only**: action, name, role, app and window title, plus the exact text for typing. An approval for "Save" was refused on "Send" (tested).
- **Checked at the last moment**: it asks Windows what is under the point right before clicking. If something covers it, it stops.
- **Ask early**: `dry` returns every approval a plan needs without touching anything (tested). That lets Jarvis group approvals and ask while it is still preparing.
- Passwords are never read. A field that will not say whether it is a password counts as one. **Testing found and fixed this:** the first version treated "unknown" as "not a password".
- Typing stops if another window comes to the front.
- Windows can drop our input hook silently and says a program cannot know. We can: our own tagged events must come back through it. If they do not, hands stop and the hook is reinstalled.
- It opens no port, writes no file, and does not record keys.

**Limit:** the helper trusts Node. If Node's policy sends an approval the owner never gave, the helper obeys.

## Which language
Same echo program, Wine, 8 starts. All answer a message in under 0.1 ms, so language does not decide speed.

| | Size | Start (ms) | Verdict |
|---|---|---|---|
| **Rust** | 0.26 MB | 12 to 20 | **Chosen.** Direct access to all needed Windows features, memory-safe, one file |
| C++ | 0.16 MB | 21 to 39 | Equal speed, easier to get crashes wrong |
| .NET 10 self-contained | 16 MB | 90 | Works, larger, slower start |
| C# with the compiler already in Windows | 4 KB | 142 to 146 | No download, but stuck at C# 5, and still unsigned |

**`@trycua/cua-driver`**: keep as a fallback and a reference, not the main hands. The earlier report found no owner-takeover and no live picture feed, and measured 55 ms per pixel click and 464 ms per click by name on Linux. I did not test it on Windows.

## Windows obstacles
- **Smart App Control (Windows 11) is the biggest risk.** It blocks unknown unsigned programs, and Microsoft offers no exception for one app. Compiling on the laptop is unlikely to help, because the result is unsigned too. Check first: Windows Security > App & browser control > Smart App Control. If it is on, the helper must be signed. Do not ask the owner to switch protection off as the default route.
- **Signing**: Microsoft Artifact Signing accepts individual developers only in the USA and Canada. Elsewhere, buy an ordinary certificate or use the Microsoft Store. The expensive EV type no longer skips SmartScreen.
- **SmartScreen** looks at files marked as downloaded. Files unpacked by npm should not carry that mark (UNVERIFIED).
- **Antivirus** may dislike an unsigned program that has input hooks and sends input (UNVERIFIED, my judgement).
- **Administrator windows**: normal programs cannot control them. The helper reports `admin_window`; the owner does that step. Do not run Jarvis as administrator.
- **No permission prompt** should appear for normal apps (UNVERIFIED on a laptop).
- **Pictures**: Desktop Duplication is first choice. The newer Windows.Graphics.Capture draws a border unless a packaged app gets consent. Rotated screens use the plain copy.

## Skip clicking altogether
Try these before any screen work.

| Goal | Route | State |
|---|---|---|
| Open an app | `apps` finds it in the Start menu index, `open` starts it | in helper, untested |
| Windows settings | `ms-settings:display`, `:bluetooth`, `:network-wifi`, `:sound` ... | in helper; `--all` tests it |
| Web page, search, map, compose mail | https address in the default browser | in helper, untested |
| Volume, mute | `volume` | in helper, untested |
| Play, pause, next, what is playing | `media` | in helper, untested |
| Excel, Word, classic Outlook | `com`, always with approval | in helper; Office untested |
| New Outlook | has no COM. Use the web or Microsoft Graph | not built |
| Install a program | `winget install --id <id> -e`, from Node, with approval | not built |
| Files, Wi-Fi, brightness | one PowerShell kept open by Node, fixed commands only | not built |
| Web pages in detail | browser debugging connection from the screen-hands track, not UI Automation | exists there |

`https:` opens without asking inside the helper, so Node must still check addresses that a web page or document suggested: an address can carry data out.

## Next
1. Owner checks Smart App Control, then runs `node selftest.ts --all` and shares the result file.
2. Fix what fails, then measure real apps: Explorer, Settings, Word, Chrome, an Electron app, and a very long list. Long windows are capped at 3,000 controls, but only after the bulk read, so they may be slow.
3. Decide on signing.
4. Connect Node's policy: `dry` first, grouped approval, then `do`.

## Files
- `helper/src/`: `main.rs` protocol, `eyes.rs` control list, `hands.rs` steps and approvals, `input.rs`, `hooks.rs`, `cap.rs` pictures, `overlay.rs`, `routes.rs`, `win.rs`
- `client.ts` Node side; `selftest.ts`; `bin/` built files (unsigned, x64); `ci/windows.yml`; `cmp/` language comparison
- The code also passes the compiler's check for the normal Windows toolchain on x64 and ARM64. No ARM64 file has been built.

## Sources
Vendor pages read today: [hook removal and 1 s limit](https://learn.microsoft.com/en-us/windows/win32/winmsg/lowlevelmouseproc), [SendInput and administrator windows](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput), [bulk reading](https://learn.microsoft.com/en-us/windows/win32/winauto/uiauto-cachingforclients), [Desktop Duplication](https://learn.microsoft.com/en-us/windows/win32/direct3ddxgi/desktop-dup-api), [hiding from capture, Windows 10 2004+](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowdisplayaffinity), [capture border](https://learn.microsoft.com/en-us/uwp/api/windows.graphics.capture.graphicscapturesession.isborderrequired), [Smart App Control](https://support.microsoft.com/en-us/topic/what-is-smart-app-control-285ea03d-fa88-4d56-882e-6698afdb7003), [its rules](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/overview), [SmartScreen and EV](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation), [Artifact Signing countries](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart), [new Outlook has no COM](https://support.microsoft.com/en-us/office/feature-comparison-between-new-outlook-and-classic-outlook-de453583-1e76-48bf-975a-2e9cd2ee16dd), [Chrome 138+ supports UI Automation by default](https://developer.chrome.com/blog/windows-uia-support-update). The C# 5 limit comes from a search result quoting the compiler, not a page I opened.
