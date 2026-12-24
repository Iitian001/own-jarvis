# Track "fast-brain": cutting the thinking time
24 Dec 2026. Lab: `/tmp/claude-0/s/764899734250/scratchpad/lab/fast-brain` (657 lines of TypeScript, 23 of 23 tests pass).

**How to read the numbers.** Our own code, the local sockets and the streaming really ran. The model was a fake server replaying published delays, so every time containing a model is SIMULATED. The desktop was a stand-in: its hand delays are the Linux medians from the screen-hands track. Nothing ran on Windows. No real model, microphone, app or website was used. App and page loading is excluded unless stated.

## Answer
Most everyday commands should never reach the model. Send the rest as ONE streamed plan, remember it afterwards, and start thinking at the first silence instead of waiting for the end of speech.

| Lane | Commands of 45 | Median | Worst | Model calls |
|---|---|---|---|---|
| Instant (local rules) | 24 | 4.6 ms | 28.6 ms | 0 |
| Recipe (direct link) | 12 | 5.8 ms | 30.5 ms | 0 |
| Whole plan, Luna no reasoning (SIMULATED) | 9 | 1,392 ms | 1,690 ms | 1 |
| Learned macro (5 of those 9, second time) | 5 | 30.3 ms | 62.8 ms | 0 |
| **All 45 through our router** | 45 | **6.0 ms** | 1,690 ms | |
| Baseline: whole plan for everything (SIMULATED) | 45 | 1,197 ms | 1,688 ms | 1 |
| Baseline: page by page (SIMULATED) | 45 | 2,315 ms | 8,062 ms | 2+ |

- Time runs from final transcript to last action sent. 5 runs each; all 45 ended in the right state. Source: `out/lanes.log`.
- Owner approvals were answered instantly here, so waiting for a yes is not included.
- **80% without a model is flattering: the rules were tuned on this set.** On phrasings written afterwards: 38 of 60 (63%) at first, then 26 of 36 (72%) on a second fresh set after fixes. No wrong actions; misses go to the model. All 18 commands that needed the model were passed on. I wrote these phrasings too; the owner's real wording may score lower.

## What helped, in order
1. **Local rules + direct links.** A rule must explain every word, or the sentence goes to the model. Exact names win; two close names ask "which one?". Rule time median 0.05 ms.
2. **One plan, short format.** The same leave mail is 42 tokens as a recipe line, 61 as click lines, 156 as JSON (counted with o200k_base; GPT-6's tokenizer may differ). At Luna's published speed that is 1.44, 1.60 and 2.40 s (COMPUTED).
3. **Ask early.** The approval card appears when the plan arrives, while the page loads. With a 2.5 s page load and a 2 s owner reply (both ASSUMED): one mail 6.2 -> 4.2 s, two WhatsApp messages 10.3 -> 6.3 s.
4. **Think at the first silence.** With the final transcript accepted 600 ms after the last word (ASSUMED), last action after speech ends (SIMULATED):

| Start thinking | Median | Calls thrown away per command |
|---|---|---|
| after final transcript | 2,002 ms | 0 |
| 100 ms of silence at the microphone | 1,501 ms | 0; 1 if the owner pauses mid-sentence |
| 200 ms of silence | 1,598 ms | same |
| on every changed word | 1,397 ms | **8.25, too wasteful** |

   Use microphone silence, not "text stopped changing". Nothing acts on a guess. Exceptions: stop, and a few harmless closed commands (mute, scroll).
5. **Warm connection.** Opening one costs about three round trips: +122 ms at 40 ms, +693 ms at 230 ms (round trips ASSUMED).
6. **Macros.** Parts are replaceable ("Amma" -> "Priya", everywhere in the text). They learn only after a run where every check passed. Four of the nine were not learned on purpose, because words like "latest", "first", "Monday" or a date go stale.

## What did not help
- **Racing a stronger model every time.** When Luna is right, it doubles calls and saves nothing. When Luna is wrong once (SIMULATED medians):

| Strategy | Give up on a missing control after 1.5 s | after 0.3 s |
|---|---|---|
| Luna repairs itself | 4.1 s | **2.9 s** |
| Terra only after the failure | 7.0 s | 5.8 s |
| Both from the start | 4.3 s | 4.3 s |

   This assumes Luna's repair works first time. Recommendation (combination not measured): Luna alone; on the first failure start Luna's repair and Terra together. Detecting "page is still, target absent" quickly matters more than racing.
- **A small local router model (REAL measurement).** Qwen3 0.6B on this shared 4-core CPU: 0.44-0.52 s median and only 1/20 and 4/20 right in two setups; 9 and 6 of 9 risky or unclear commands were treated as simple. Quick try, no tuning, but not worth shipping now.
- **"Very fast" key providers.** Published first answer: gpt-oss-120b low 1.52 s, Llama 4 Scout 1.05 s, against Luna's 1.09 s. They win on long text, not short plans. Keep as an optional setting.

## What the ChatGPT-plan route supports
| Feature | Finding |
|---|---|
| WebSocket | VERIFIED in docs: continuation can reference "only responses from the same authenticated connection". 60-minute limit, 16 active replies per connection. OpenAI cites up to about 40% faster runs with 20+ tool calls |
| Warm-up (`generate:false`) | VERIFIED for the API; not confirmed for the plan route |
| Luna with no reasoning | VERIFIED: effort `none` exists |
| Fast tier | Not on the unsupported list, not confirmed either. Listed plan cost for Luna Fast is 2.5x allowance |
| Ultrafast | Only Astra/Sol models; 6-8x allowance |
| Prompt caching | Works on identical prefixes from 1,024 tokens. `prompt_cache_retention` is refused on the plan route. `prompt_cache_options` not confirmed |
| Predicted Outputs | Not usable: Chat Completions and old GPT-4 models only |
| Cancel | I found no WebSocket cancel message, so a discarded guess closes its socket. Whether OpenAI still counts it is UNKNOWN |

Also: put fixed rules in a `developer` message at the start of `input`. OpenAI says top-level `instructions` sit outside the cache on GPT-6.2 and later.

## Safety results
- The gate has no word list. Known controls (site + id + role) run; everything else asks. A web page's claimed role is never trusted.
- 20,000 randomly damaged commands on 9 screens, most with harmful buttons, owner never saying yes: 0 harmful actions. 4 opened the wrong app or site. 4,000 random hostile plans: 0 harmful actions.
- An early yes covers only the exact recipient and text shown. Changed text, a changed number or an added Cc was refused.
- "Message Rahul" with two Rahuls asks which. Passwords and PINs are never typed. Approvals are never saved in macros.
- Limit: I wrote the gate, the judge and the attacks, and the screens are invented. An independent attack is still needed.

Bugs found and fixed by testing:
- A macro would have reused an old calendar date. Dates now stay symbolic ("tomorrow 17:00"), and other time-dependent commands are not learned.
- Cancelling a finished guess killed a shared connection and hung the next command.
- "Click buy now" lost its last word to politeness trimming.

## Build it like this
1. Order: stop -> instant -> recipe -> macro -> one Luna plan. Take `text`, `grammar`, `gate`, `recipes`, `macros`, `engine`, `brain` from `src/`. Replace `desk.ts` with real Windows hands.
2. Keep two warm sockets and replace them before 60 minutes. Add a reply timeout; the lab has none.
3. The model writes `@Priya`; the phone number is looked up locally.
4. Unknown safe buttons: offer "always allow here". The trusted-list hook exists; the screen for it does not.
5. Warm-up: usage counting is off until consent, and can be erased (tested). Actually pre-opening apps is not built.
6. First day after sign-in, measure: Luna's real first-token time from India, plan accuracy on these 45 commands, whether Fast is accepted, and allowance per command.

## Links
- `ms-settings:` pages for Bluetooth, Wi-Fi, display, sound, update, printers, battery saver, apps: VERIFIED at Microsoft. Google Maps `dir/?api=1`: VERIFIED at Google.
- WhatsApp's `wa.me/<number>?text=` prefills without sending (search summary of WhatsApp's FAQ; page text not confirmed). The lab uses `web.whatsapp.com/send`: UNVERIFIED.
- Gmail `view=cm`, Google Calendar `action=TEMPLATE`, YouTube and Amazon search addresses: UNVERIFIED, try on the laptop.
- YouTube play still needs "Top result" to be found on the real page.
- Hinglish works as text. The voice track's default recogniser may not hear it: UNVERIFIED.

## Sources
https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations | https://developers.openai.com/api/docs/guides/websocket-mode | https://developers.openai.com/api/docs/guides/prompt-caching | https://developers.openai.com/api/docs/guides/predicted-outputs | https://developers.openai.com/api/docs/guides/fast-mode | https://developers.openai.com/api/docs/guides/ultrafast-mode | https://learn.chatgpt.com/docs/pricing | https://developers.openai.com/api/docs/models/gpt-6-luna | https://artificialanalysis.ai/models/gpt-6-luna-non-reasoning | https://artificialanalysis.ai/leaderboards/models | https://learn.microsoft.com/en-us/windows/apps/develop/launch/launch-settings-app | https://developers.google.com/maps/documentation/urls/get-started
Terra's 3.71 s and 59 tokens/s, and Luna's tokens/s, come from the screen-brain track and were not re-checked.
