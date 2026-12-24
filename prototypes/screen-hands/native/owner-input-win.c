// Prints one line per input event made by a person. Events injected by any program carry LLMHF_INJECTED / LLKHF_INJECTED and are skipped.
// Lines: "M" mouse move, "B" button or wheel, "D <vk>" key down, "U <vk>" key up. Never blocks or changes input.
#include <windows.h>
#include <stdio.h>
static HANDLE out; static DWORD lastMove;
static void put(const char *s) { DWORD n; WriteFile(out, s, (DWORD)strlen(s), &n, 0); }
static LRESULT CALLBACK mouse(int c, WPARAM w, LPARAM l) {
  if (c == HC_ACTION && !(((MSLLHOOKSTRUCT *)l)->flags & (LLMHF_INJECTED | LLMHF_LOWER_IL_INJECTED))) {
    DWORD t = GetTickCount();
    if (w != WM_MOUSEMOVE) put("B\n"); else if (t - lastMove > 20) { lastMove = t; put("M\n"); }
  } return CallNextHookEx(0, c, w, l); }
static LRESULT CALLBACK key(int c, WPARAM w, LPARAM l) { KBDLLHOOKSTRUCT *k = (KBDLLHOOKSTRUCT *)l;
  if (c == HC_ACTION && !(k->flags & (LLKHF_INJECTED | LLKHF_LOWER_IL_INJECTED))) { char b[32]; sprintf(b, "%c %lu\n", (k->flags & LLKHF_UP) ? 'U' : 'D', k->vkCode); put(b); }
  return CallNextHookEx(0, c, w, l); }
int main(void) { MSG m; out = GetStdHandle(STD_OUTPUT_HANDLE);
  HHOOK a = SetWindowsHookExW(WH_MOUSE_LL, mouse, GetModuleHandleW(0), 0), b = SetWindowsHookExW(WH_KEYBOARD_LL, key, GetModuleHandleW(0), 0);
  if (!a || !b) return 1; put("READY\n"); while (GetMessageW(&m, 0, 0, 0) > 0) {} return 0; }
