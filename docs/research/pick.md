# A small helper that picks a command or a button

27 Dec 2026. Jarvis works without any of this. **Word matching of commands is ON by itself** (no download, no model, no time). The two models and all picks among buttons are OFF until you turn them on.

## What it does
Most sentences are known by rules and are done at once. When no rule knows a sentence, Jarvis asks ChatGPT. The helper sits between the two: it may pick ONE command or ONE button that really exists. If it is unsure, slow or missing, ChatGPT is asked, as always.

It never sends, buys, deletes, closes, types a password or runs a command. A button it picked asks you first where a button picked by ChatGPT would ask. Jarvis says what it understood ("I took this as: sound louder."), so you can correct it.

## The four choices
Settings, Screen control, "When no rule knows a sentence":

| Choice | What it is | You must download |
|---|---|---|
| Off | every unknown sentence goes to ChatGPT | nothing |
| Word matching | your words in any order, and usual names of pictures (gear, microphone, thumbs up). No model | nothing |
| Model like Jev | a small model that can only choose | 1.08 GB |
| Small chat model | an ordinary small chat model (qwen3.5-4b) | 2.74 GB |

With both models, word matching goes first, because it takes no time. The switch "Also for buttons" lets the helper pick a button too; it is off at first.

Word matching alone never goes back a page (typed text could be lost) and never sets the full volume (it could hurt your ears), unless a rule knows your sentence.

**Is it the real Jev?** No. The real Jev is made by the company TypeSafe and runs only on their computers. It can not be downloaded, and your words would leave the laptop. What we use:
- `vllm-d3-lite` (0.8B): made by others, the same kind of model with the same way of asking. Not Jev. It is the one to try first, because it is the fastest usable one.
- `Kev-4B`: also only like Jev. More careful, but 4 times slower. Only sensible with a graphics card.
- `JEV-9B`: made by others who copied the answers of the real Jev. The nearest to it, but 5.6 GB and too slow without a graphics card. Not measured.

## Try it on Windows
**1. The program (llama.cpp).** Page: https://github.com/ggml-org/llama.cpp/releases/tag/b13368 . Open "Assets" and take one:

| Your laptop | File | Size |
|---|---|---|
| no graphics card, or not sure | `llama-b13368-bin-win-cpu-x64.zip` | 26 MB |
| any graphics card (Intel, AMD, NVIDIA) | `llama-b13368-bin-win-vulkan-x64.zip` | 29 MB |
| NVIDIA, a little faster | `llama-b13368-bin-win-cuda-12.4-x64.zip` and `cudart-llama-bin-win-cuda-12.4-x64.zip` | 371 + 373 MB |

Unzip it into the folder `C:\llama`, so that `C:\llama\llama-server.exe` is there. (Two NVIDIA files: both into the same folder.) An older llama.cpp does not know models like Jev.

**2. The models.** Save them into `C:\llama` too:
- Jev: `vllm-d3-lite-Q8_0.gguf`, 1.08 GB, from https://huggingface.co/ggml-org/vllm-d3-lite-GGUF (tab "Files")
- Local model: `Qwen3.5-4B-Q4_K_M.gguf`, 2.74 GB, from https://huggingface.co/unsloth/Qwen3.5-4B-GGUF

**3. Start one.** Open PowerShell and paste one line. Leave the window open.

Jev:
```
C:\llama\llama-server.exe -m C:\llama\vllm-d3-lite-Q8_0.gguf --host 127.0.0.1 --port 9931 -c 8192 -np 1 -b 2048 -ub 2048 --no-webui
```
Local model:
```
C:\llama\llama-server.exe -m C:\llama\Qwen3.5-4B-Q4_K_M.gguf --host 127.0.0.1 --port 9932 -c 8192 -np 1 -b 2048 -ub 2048 --no-webui
```
With a graphics card (Vulkan or NVIDIA file) add ` -ngl 99` at the end. `127.0.0.1` means that only this laptop can reach it.

**4. Turn it on.** In Settings choose "Model like Jev" or "Small chat model". The line below says "The local server answers", and after some sentences how long the picks took. No sentence is kept.

**5. Stop it.** Click the PowerShell window and press Ctrl+C. Jarvis goes on without it.

**6. Compare.** With one or both servers running, in the folder of Jarvis:
```
npm run pick:compare
```
It gives the same sentences to a pretend desk without a helper, with word matching, with Jev and with the local model, and prints one table: right, wrong, or "to the brain", with seconds. It touches nothing on your real screen. A server that does not run is left out. It takes some minutes.

A pick may take 0.9 seconds. Then Jarvis stops waiting and asks ChatGPT. After three slow ones in a row it leaves the helper alone for five minutes.

## What was measured
On our test computer: 4 shared processor cores, no graphics card, 2 of them for the model, always busy with other work. **So the seconds are too long; the right and wrong counts are not touched by that.** Your laptop decides about the seconds.

The sentences are in `tests/pick`. No rule knows them. They were written before any model saw them. A part of them asks for things that do not exist: there "none" is right. "Sure" is how sure a model must be; it was set so that nearly nothing is wrong, because a wrong pick is worse than an unsure one.

**Buttons on real pages** (91 sentences, 72 with a right answer; the pages are YouTube, Google Maps and Wikipedia as Jarvis saw them):

| Way | Sure | Right | Wrong | Seconds for one pick |
|---|---|---|---|---|
| Word matching | - | 21 | 0 | 0.00 |
| Jev-like, d3-lite 0.8B | 0.95 | 13 | 0 | 2.1 |
| Local model, qwen3.5-4b | 0.8 | 5 | 0 | 1.4, longest 16 |

The local model is quick when the same window is asked about again, and slow for a new window (5 to 16 seconds), because it has to read all the names first.

**Commands** (125 sentences, 85 with a right answer):

| Way | Sure | Right | Wrong | Seconds for one pick |
|---|---|---|---|---|
| Word matching | - | 24 | 0 | 0.00 |
| Jev-like, d3-lite 0.8B | 0.9 | 43 | 2 | 0.9 |
| Jev-like, Kev 0.8B | 0.6 | 23 | 1 | 1.6 |
| Jev-like, Kev-4B | 0.7 | 39 | 0 | 4.0 |
| Local model, qwen3.5-4b | 0.8 | 17 of 80 | 0 | 3.9 |

The local model was stopped after 80 of the 125 sentences. The 40 sentences where nothing is right are not among them, so its "wrong" is not complete.

**Buttons in made-up windows** (92 sentences, 65 with a right answer):

| Way | Sure | Right | Wrong | Seconds for one pick |
|---|---|---|---|---|
| Word matching | - | 14 | 0 | 0.00 |
| Jev-like, d3-lite 0.8B | 0.95 | 15 | 1 | 1.2 |
| Jev-like, Kev 0.8B | 0.8 | 7 | 0 | 1.6 |
| Jev-like, Kev-4B | 0.8 | 8 | 0 | 6.0 |

**The same sentences three ways**, from the sentence to done, through the real Jarvis on a pretend desk (`npm run pick:compare`; commands of the second set, buttons of the real pages; processor load 2 to 7):

| | Without a helper | Word matching | Jev-like, d3-lite | Local model, qwen3.5-4b |
|---|---|---|---|---|
| 19 known sentences: right / asked a model | 19 / 0 | 19 / 0 | 19 / 0 | 19 / 0 |
| 37 commands: right | 0, all go to ChatGPT | 11 | 20 | 14 |
| 56 commands: wrong | 0 | 0 | 0 | 0 |
| commands: seconds until done | not known here | 0.004 | 0.69 | 0.005 (11 of the 14 by words) |
| commands: seconds lost before ChatGPT is asked | 0.001 | 0.003 | 0.89 | 1.7 |
| 72 buttons: right | 0, all go to ChatGPT | 21 | 28 | 23 |
| 91 buttons: wrong | 0 | 0 | 0 | 0 |
| buttons: seconds until done | not known here | 1.6 | 1.6 | 1.6 |
| buttons: seconds lost before ChatGPT is asked | 1.2 | 1.2 | 2.9 | 2.4 |

The seconds are the middle one. In this test the model could think as long as it wanted; with the usual limit of 0.9 seconds a part of the Jev picks would come too late on that computer. There is no ChatGPT on the test computer, so its seconds are not known and none were made up. The two model columns have word matching in them. What the models add to it: d3-lite 9 commands and 7 buttons, the local model 3 commands and 2 buttons. The 1.2 seconds for buttons are there without a helper too: Jarvis first waits for a button with exactly that name.

Sentences that a rule knows never reach a helper: 19 of 19 were the same with all ways, 0 calls to a model, 0 ms more.

Be careful with the word matching numbers. The same person wrote its word lists and the sentences. On a second set, written after the lists were done, it found 11 of 37 commands and 1 of 15 buttons, none wrong. The list of picture names was written after the real pages were read, so 21 is too good.

**Word matching was made wider** after these numbers (the tables above show it before). It was tuned on the two old sets and on 163 sentences of our own, two thirds of them traps like "keep it down" or "put it on the desktop". The third set of 90 spoken sentences was written first and not used for tuning:

| Set | Right before | Right after | Wrong before | Wrong after |
|---|---|---|---|---|
| First, 125 sentences, 85 with a right answer (tuned on) | 22 | 63 | 0 | 0 |
| Second, 56 sentences, 37 with a right answer (tuned on) | 11 | 27 | 0 | 0 |
| **Third, spoken, 90 sentences, 62 with a right answer** | 24 | 39 | 1 | 0 |

Be careful with the third set too: the same person wrote it and the words. One wrong pick of it was seen by accident before the change ("video shuru se chala"), and its total was seen once in the middle. About 8000 other sentences from our tests and texts, which no rule knows, were tried as well; the few wrong picks among them were repaired. Try it yourself: `npx tsx tests/pick/words-count.ts count-spoken`.

## What we think
- For buttons, which count most, the small Jev-like model is weak: when it must be sure, it finds fewer than one in five. When it need not be sure, it presses wrong things.
- For commands it finds about half. That can save a trip to ChatGPT, if your laptop is fast enough.
- The local model is slower than the Jev-like one and finds less. There is no reason to take it for this work.
- When it is unsure, its time is lost, because ChatGPT is asked after that.
- Word matching costs nothing and picked one wrong command in all sets, before it was made wider. So word matching was made wider, and it is on for commands. It can grow further with sentences that you really said and that no rule knew.
