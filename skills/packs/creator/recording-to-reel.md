---
name: recording-to-reel
title: Recording to reel
description: Turns a screen recording or a long video into a short upright reel: which moments to keep, crop, words, sounds, and the check at the end. Use for reels, shorts and stories from a recording.
gives: An upright video of 25 to 40 seconds in Videos/Jarvis, and a short list of what was left out.
words: make a reel, make a short reel, reel from this, reel from my, reel out of, turn this recording into, turn my recording into, instagram reel, youtube short from, edit this for instagram, edit that for instagram, reel banao, reel bana do, highlights of my video, highlights from my recording
example: Make a 25 second reel from my latest recording
tools: look_at_video, make_video
source: own text
licence: own text
changed: Nothing is copied. Written for Jarvis from what its owner likes in reels and from making one with these tools.
---

# Recording to reel

A reel shows one thing that happened. Somebody who does not know it must understand it without sound.

## 1. Look

1. `look_at_video` on the whole file. Write down what is finished at the end, and each step on the way.
2. Look again at every step with `from` and `to`, a few seconds wide. Find the second in which the thing changes. Guessing times from the first sheet gives cuts that miss the action.

Ask only when the recording holds two different stories. Otherwise choose, and say what you chose.

## 2. Choose

- **First two seconds: the finished result.** If an intro is wanted, it stands before that and takes at most 2 seconds. No other decoration.
- Then the steps in their true order, 1 to 3 seconds each. Begin just before the change, end just after it. Waiting, loading and mouse wandering go.
- Last: the result again, longer, with a slow camera.
- 8 to 14 clips, 25 to 40 seconds together. Fewer steps shown well beat all steps shown briefly.
- Real speed. If something is faster, or time was cut out, a small line says so: "Real speed, shortened. Full build: 43 seconds." Only numbers you have seen.

## 3. Crop

`"shape": "tall"`. For a screen recording use `"fit": "window"`: the picture gets most of the screen, and the words stand above it instead of over it.

Set `view` for each clip on its sheet. Close on what changes, wider for the overview. **No panel, menu, button, face or word may be cut in half**: move the middle, change the zoom, or take another moment. Two or three camera positions for the whole reel are enough.

## 4. Words and sound

- One title at a time, at most about six words. First the promise ("I said 3 words."), then the spoken order in quotes for as long as it is worked on, at the end the result.
- `steps` with short names when there are three or more parts.
- The owner's own music if there is any, else `"own": "beat"` with `"onBeat": true`. With speech in it: `calm`, and no `onBeat`.
- A quiet `pop` when a part appears, one `whoosh` at the start. No sound at every cut.
- Speech stays at its real speed. `"silence": "cut"` takes the pauses out.

## 5. Draft, judge, correct

Make it with `"draft": true` and look at each small picture:

| Ask | If not |
|---|---|
| Is the result to be seen in the first two seconds of the recording? | move that clip to the front |
| Is what changes in the middle and large? | other `view` |
| Is something cut in half, or hidden by a window or a menu? | other crop or other moment |
| Can each title be read in the time it stands? | fewer words, or over more clips |
| Is a clip there in which nothing happens? | take it out |

Two rounds at most. Then once without `draft`, and look at that sheet too.

## 6. Tell

First sentence: the name of the file and its length. Then what was left out, and what you could not judge: you saw single pictures, not the movement, and you did not hear it. Never call it posted; nothing was uploaded.
