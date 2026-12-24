# Real Windows test machine (VERIFIED 24 Dec 2026)
GitHub Actions `windows-latest` on the owner's private repo Iitian001/own-jarvis, run 51541080743: success.
- Windows Server 2025 (build 26100), Node 22.24, interactive session, screen 1024x768, built-in csc.exe (.NET Framework 4) present.
- Whole-screen GDI capture 73 ms on the first call (not a benchmark). UI Automation, SetCursorPos/mouse_event clicks and SendKeys typing all reach a real window; the window itself confirmed text and click.
- Quirks: managed UIA in PowerShell showed WinForms controls by window class with AutomationId = window handle, and controls appear a moment after the window. Notepad's window refused SetFocus and showed 2 controls: click into it instead. A process started with a hidden window style also hides its first form.
- It is Windows SERVER, without a GPU, touchpad, second monitor or Store apps: it does not replace a test on the owner's laptop.
- Only the main session pushes. To use it, leave a script that runs from the repo root and exits non-zero on failure.
