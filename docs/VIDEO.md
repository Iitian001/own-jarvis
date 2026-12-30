# Videos

Jarvis edits videos and makes new ones: `server/video`, tests in `tests/video`. Everything goes through one plan. A model (or a guide by anybody) writes only this plan; Jarvis's own code checks it and turns it into work for ffmpeg and for a locked browser. There is no field for ffmpeg arguments, filters or commands.

| Tool | What it does |
|---|---|
| `look_at_video` | Length, size, where somebody speaks, and a contact sheet: small pictures, each with its time in the file. Changes nothing |
| `make_video` | Makes the plan below into a new file in `Videos/Jarvis` and gives a contact sheet of the result back. With `"draft": true` small and quick, and no file is kept |

The way to a good result: look at the whole file, look again closer (`from`, `to`) at the moments that count, write the plan, draft, correct it once or twice, then make it. With four clips or more the draft also names what is dull about it (`dull` in `plan.ts`): shots that stand still, long ones, hard cuts, no opening, no ending. They are hints; what the owner said wins.

Simple orders need no model: "cut the first 5 seconds of my latest video", "make it upright for Instagram", "take the pauses out of the rocket video", "join my last three videos", "add the text Hello at the start of it", "make it smaller for WhatsApp" (`words.ts`).

## The plan

It describes the **whole** result. `clips` come one after the other; `titles`, `steps`, `music` and `sounds` lie over them. All times are seconds. A key that is not listed here is refused, with a sentence that says why.

| Key | Values | Without it |
|---|---|---|
| `name` | name of the new file. When there is one already, the next free number is added | made from the first file |
| `shape` | `same`, `wide` 16:9, `tall` 9:16, `square`, `portrait` 4:5 | `same` as the first video |
| `quality` | `small` (720 lines), `normal` (1080), `high` | `normal` |
| `maxMb` | the file must not be larger | |
| `fps` | 24, 25, 30, 50, 60 | that of the first video |
| `background`, `accent` | colours such as `#ff5c40` | nearly black, coral |
| `clips` | 1 to 80, see below | needed |
| `titles` | up to 60, see below | |
| `steps` | 2 to 7 of `{ "name", "clip" }`: a row of small names; each lights up when its clip begins | |
| `music` | `file` or `own` (`beat`: 120 beats a minute, `calm`), `from`, `volume` (1 is right under a video), `fadeIn`, `fadeOut`, `duck` (quieter while somebody speaks; on), `onBeat` (own beat only: the cuts fall on the beat) | no music |
| `sounds` | `sound` (`pop`, `ding`, `whoosh`, `boom`, `click`) or `file`; `at` (time in the result) or `clip` (when it begins); `volume` | |
| `loudness` | `even`: as loud as other reels (-14 LUFS). `keep`: untouched. `auto`: even when music, sounds or several videos are in it | `auto` |
| `draft` | `true`: only to look at | `false` |

A file is named by a path (`Videos/x.mp4`), by words of its name, or `latest`. Only folders that Jarvis may use count.

### Clips

Every clip may have `fade`: seconds of cross-fade from the clip before.

| `type` | Keys |
|---|---|
| `video` | `file`, `from`, `to` (times in the file), `speed` (0.25 to 16; the sound is then left out unless `keepSound`), `volume`, `silence` (`cut` takes the pauses out), `fit`, `window`, `view` |
| `picture` | `file`, `seconds`, `move` (`in`, `out`, `left`, `right`: a slow camera), `fit`, `window`, `view` |
| `scene` | drawn by Jarvis. `scene`: `intro`, `title`, `list` (`items`), `number` (`number`, `unit`; counts up), `end`. `text`, `second`, `seconds`, `colour` |
| `drawing` | drawn by the plan's own `html`, `css`, `js`; `pictures`, `seconds`. See below |
| `colour` | `colour`, `seconds` |

`fit`: `fill` cuts off what does not fit the shape; `whole` shows all, with a blurred copy around it; `window` (only `tall` and `portrait`) shows a large part and puts titles and steps above it. `window` is the shape of that part: `4:5`, `1:1`, `4:3`, `16:9`.

`view` is the camera: a list of `{ "at", "x", "y", "zoom", "over" }` in order of time. `x` and `y` are the middle of what is seen, 0 to 1 of the whole picture; `at` is the time **in the file** for a video; `over` is how long the camera takes to get there. Choose it on the contact sheet, so that no panel, menu, face or word is cut in half.

### Titles

`text` (`*stars*` give the accent colour), `second` (a smaller line), when: `clips` (`[first, last]`) or `at` and `for`; `place` (`top`, `middle`, `bottom`, `foot`), `size` (`huge`, `big`, `medium`, `small`), `colour`, `back` (`box`), `appear` (`rise`, `fade`, `none`). In an upright video they stay clear of the edges the apps cover. A text that does not fit is refused, not cut.

### Drawings

`html`, `css` and `js` are put on an empty page of the size of the video. `W`, `H` are its size, `pictures.name` the pictures of the plan as data. CSS animations, `requestAnimationFrame`, timers and `Date` run on the clock of the video. Best is a function `frame(t, seconds)` that draws the picture at second `t`. There is no internet, no file, no other window, no worker and no storage; a picture that takes longer than 5 seconds ends the work.

## Two examples

A reel from a recording:

```json
{
  "name": "Rocket reel", "shape": "tall",
  "clips": [
    { "type": "video", "file": "Videos/rocket.mp4", "from": 61.4, "to": 63.4, "fit": "window", "view": [{ "at": 61.4, "x": 0.41, "y": 0.45, "zoom": 2.1 }, { "at": 61.4, "x": 0.41, "y": 0.45, "zoom": 1.5, "over": 0.7 }] },
    { "type": "video", "file": "Videos/rocket.mp4", "from": 16.6, "to": 19, "fit": "window", "view": [{ "at": 16.6, "x": 0.4, "y": 0.43, "zoom": 1.7 }] },
    { "type": "video", "file": "Videos/rocket.mp4", "from": 31.4, "to": 34, "fit": "window", "view": [{ "at": 31.4, "x": 0.41, "y": 0.37, "zoom": 2.5 }] }
  ],
  "titles": [
    { "text": "I said 3 words.", "second": "*Jarvis built this.*", "clips": [1, 1] },
    { "text": "\"Build a rocket.\"", "clips": [2, 3] },
    { "text": "Real speed, shortened.", "place": "foot", "clips": [1, 3], "appear": "fade" }
  ],
  "steps": [{ "name": "Body", "clip": 2 }, { "name": "Tip", "clip": 3 }],
  "music": { "own": "beat", "onBeat": true },
  "sounds": [{ "sound": "whoosh", "clip": 1 }, { "sound": "pop", "clip": 3, "volume": 0.7 }]
}
```

An intro from nothing:

```json
{
  "name": "Intro", "shape": "wide", "fps": 30, "accent": "#ffb020",
  "clips": [
    { "type": "scene", "scene": "intro", "text": "ASHA", "second": "builds things", "seconds": 3 },
    { "type": "drawing", "seconds": 4, "html": "<canvas></canvas>", "js": "const c = document.querySelector('canvas'), g = c.getContext('2d'); c.width = W; c.height = H; function frame(t, seconds) { g.fillStyle = '#0a0c11'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffb020'; const k = Math.min(1, t / 1.5); g.beginPath(); g.arc(W / 2, H / 2, H * 0.3 * (1 - (1 - k) ** 3), 0, 7); g.fill(); }" },
    { "type": "scene", "scene": "end", "text": "See you soon", "seconds": 3, "fade": 0.4 }
  ],
  "music": { "own": "calm", "fadeOut": 2 }
}
```

`tests/video/docs.test.ts` checks both examples and that no key is missing here.

## Not yet

Captions word by word: the format has room for them (a clip could get `captions`), nothing is built. No colour correction, no green screen, no stabilising, no picture inside a picture, no music from the internet.

## ffmpeg

Jarvis looks for ffmpeg 6 or newer: `JARVIS_FFMPEG` (a folder), its own folder, PATH, the places of winget, scoop and Chocolatey. When there is none on Windows, it asks once and then gets one exact version from gyan.dev, the publisher that the ffmpeg project names for Windows. The address, size and SHA-256 stand in `fetch.ts`, read from the publisher's page on 27 December 2026. When the publisher takes that file away, Jarvis says so and tries no other place. Jarvis does not ship ffmpeg; see `THIRD_PARTY_NOTICES.md`.

Faster encoders of the graphics chip are tried with one picture first; when none works, `libx264` does it.

## How it is kept safe

- ffmpeg gets a list of arguments, never a shell line. Texts reach it as pictures, not as filter text. The container is decided by the first bytes of a file and then fixed; playlists are refused; only plain files may be opened, nothing from the network.
- A file in a plan goes through the same check as every other file of Jarvis. The original is only read. A result never takes the name of a file that exists. Undo puts it into the bin.
- A drawing is code that a model wrote, so it is treated as hostile: a browser of its own with an empty throw-away profile, no network at all, a strict content policy, a limit for each picture, the whole work and memory. `tests/video/draw.test.ts` tries the ways out.
- When text from outside was in the conversation, the answer about a drawing says so.
