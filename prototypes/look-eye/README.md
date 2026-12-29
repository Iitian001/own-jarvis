# The eye: a new look for Jarvis (preview, not in the app yet)

Branch `lab`, 29 Dec 2026. The owner found the look of the app dull and wants live camera, hand signs and a video studio next. First he wants to see the new look.

- Open `index.html` in a browser, or make one file of it: `node prototypes/look-eye/build.mjs <file>`. Buttons at the bottom show every state; `#film` hides them. `render(seconds)` draws any moment, so a film can be made picture by picture.
- `eye.js`: the eye, one program for the graphics chip. `art.js`: the sketch on the wall and the painting. `show.js`: the states and where things stand.
- What it says: blades shut in the pupil = camera off. Blades open = camera on, and the pupil shows what Jarvis sees. The crown of rays = a voice. Each part of the outer ring = one real job, filled as far as it is. Red and still = it waits for a yes.
- Everything in it is made up for the preview: Sam, Maya, the files, the painting. Nothing here uses a camera or a model.

Before it goes into the app: `CoreCanvas` keeps its rules (still picture on slow computers, nothing drawn while Jarvis uses the screen or the window is hidden, all four themes readable), the 14 pages move behind four words, and `jarvis.exe` gets the small eye over the desktop (`native/windows-app/src/glow.rs`). To measure on the laptop: time per picture without a graphics card of its own.
