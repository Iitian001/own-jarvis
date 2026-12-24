# Jarvis screen control: one design (DRAFT, tests still running)
24 Dec 2026. Re-run results so far (VERIFIED): screen-hands safety test 18/18; screen-brain desktop test 18/18, rules 7/7.
Refuted: the word-list review check. `lab/screen-challenge/ch/attack-policy.ts` shows Senden, Bezahlen, Cancel subscription, Restart now, Checkout, links named Send, Ctrl+V and most terminals pass without asking. Must be default-ask, not a word blocklist.
Hole closed (VERIFIED, lab/screen-challenge/cc/attack.ts, 3 runs all pass): review by default-ask at one door, for pixel clicks, Enter, Space, shortcuts, browser and GTK.
cua-driver vs own: cua events all come from XTEST so our guard ignores them; background press 58 ms no pointer; tree 97 ms vs ours 47; unicode typing 3.2 s/48 chars vs 6 ms; it presses Send/Delete without asking; per-control rects only with full_output:true. Decision: cua-driver for Mac/Windows native behind our door+guard; own CDP for browser.
