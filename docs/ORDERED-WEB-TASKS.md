# Ordered web commands

The web command handler separates explicit YouTube, GitHub and website requests before the normal search and screen planner. It keeps the screen lock through the queue, uses a fresh job for each task and returns results, numbered when there are several. A page failure can leave independent tasks runnable. Stop, cancellation, a denied approval or losing control of the screen ends the queue.

For example, “Open YouTube play jazz and open GitHub read sample repo and check my portfolio example.org” requests three actions in order.

1. Search YouTube for “jazz” and use the existing player checks.
2. Look for a unique link to the sample repository on the signed-in GitHub dashboard. Read an excerpt of visible page text. If the repository is missing or ambiguous, report that instead of guessing its owner.
3. Confirm a spoken domain before opening it. Check the destination and return a short excerpt. This is a page check, not a full website audit.

After opening YouTube, “search for …” or “play …” can use the same site for up to 90 seconds in the same conversation. Jarvis checks the foreground address first. It does not persist this context across restarts. Every step that works, such as a scroll or a pause, starts the 90 seconds again. A step that fails, or that no rule knows, does not end them.

“Search for …” does the same on every other service that has a search page in `server/fastlane/sites.ts` (Wikipedia, GitHub, Amazon and so on): after Jarvis opened it, and only while it is in front. “Play …” stays with YouTube.

With YouTube in front, “play the first video”, “open the second one”, “play video number 4” and “doosra wala chalao” start that video of the page. Videos are counted as a person sees them: from the top of what is visible, without advertisements, and without the box at the right of the results. If the one that was asked for is further down, Jarvis moves the page down, at most twice, and counts on. If there are fewer, it says how many it sees and plays nothing; if the page jumped by more than a screen, it says that it lost count and plays nothing. “Close the tab” closes the tab in front when it shows a service Jarvis knows, or nothing at all (a new tab). It never closes the last tab of a window. When YouTube wants a sign-in before it plays, Jarvis says so, and the next sentence works as usual.

In the same sentence, a search can be followed by “play the second one”, and a video by words for its player: “open YouTube, search for lofi and play the second one”, “play storm sounds on YouTube and make it full screen”, “play the second one and mute it”. The player's words are full screen and back, mute and unmute, ten seconds ahead and back, and the beginning (`server/fastlane/player.ts`). Its keys are pressed only on a YouTube video page and outside a text field, and a key that switches something only when the player's own buttons tell how it stands. A part that needs the part before it (the second result of a search that did not open, the player of a video that did not start) is not tried: the answer says “Not done, because the step before it did not work.”

A sentence that mixes a web job with something else (“play lofi on YouTube and open Notepad”) goes to the rules for several tasks and then to the planner, as before. Only when neither can do it does Jarvis ask for one thing at a time.

Explicit web queues skip installed-program discovery. When a final confirmation or a player check already verifies the destination, the job skips the intermediate page wait. The parser has no model round trip. Website load time and the speech engine still affect latency.

## Verification

Run `npm test web-tasks.test chain.test grammar.test voice/parts.test`, `npm run typecheck` and `npm run build`. The Linux integration run used the real speech engine with synthetic speech, Git to fetch the private repository, and Chromium to scroll the live portfolio. The names in the spoken compound request were misheard, so the live checks used the original written request. The Git fetch does not exercise the signed-in dashboard.

On Windows, verify the spoken example with a repository visible on the dashboard and a domain you control. Check the YouTube query, playback, GitHub match and portfolio excerpt separately. Repeat with a rejected address confirmation and a stop during playback setup. Then open YouTube, request a search in a separate turn, and repeat after switching to a different site. The cloud run could not verify native Windows control or live YouTube.
