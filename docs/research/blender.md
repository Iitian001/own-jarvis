# Blender by voice

What Jarvis can do in the owner's normal Blender (4.x and 5.x), how it knows that a step worked, and what it cannot do. Tried with Blender 4.0.2 and 5.2.6 on Linux with software drawing. **Nothing here has run on Windows yet.**

## Building by hand (27 Dec 2026, unfinished)
The owner wants to see things built as a person builds them. So this is now the normal way: Shift+A, the numbers in the panel beside the view (N), Shift+D for copies, the colour in the Properties editor. The lines of section 2 below are the second way: when the owner says "quickly", or when a step by hand failed twice, and then Jarvis says so.

| Tried on the real stage (Linux, Blender 4.0.2, software drawing) | Result |
|---|---|
| "Open Blender", "Delete the cube", "Build a rocket" (7 parts), spoken | 4 runs in a row right: every part checked by Blender's own data, no console while building. Rocket: 51, 41, 39 and 43 s |
| The four runs before them | all wrong; each showed a fault that is now fixed |

- Choosing a thing by name ("delete the cube", "select the light") still shows the console for about half a second. Choosing in Blender's list by hand was tried and given up: letters went into the view as commands.
- Glass and glowing have no way by hand: Jarvis uses a line. The house also uses lines (its roof has no way by hand).
- Read back: Ctrl+C over each field. Ctrl+Alt+C would copy three at once, but the helper keeps Ctrl+Alt shut for Windows, and that stays so.
- Not reached: 1.2 s for a part and 15 s for a rocket.
- Not proven: the whole rocket by hand in Blender 5.2 in one go without help from a line; anything on Windows; things from a plan ("build a castle") are not built yet.

## How it works
1. **By hand** (visible, fast): Blender's own keys (G, S, R, Shift+D) and its search (F3). Enter is pressed only when the marked entry says exactly the name that was typed. A number goes out only when the tool has begun. A step counts only when the picture shows it.
2. **By a line in Blender's own console** for what has no sure key: colour, surface, smooth, light, background, camera, modifiers, whole things, and the picture. The strip at the bottom (timeline) becomes the console with Shift+F4, and the timeline again afterwards. No preference is changed and no add-on is installed.
   - The same line puts Blender's own answer on the clipboard: what is in the scene now. Jarvis compares it with what was asked. No answer means "I do not know whether it worked", never "done".
   - "The picture is finished" is said only when Blender itself says that no render is running and that a picture exists.
   - The owner's copied text comes back afterwards, also when it fails in the middle. Only the text: bold, colours and other formatting are lost.
   - With a picture or files on the clipboard the hand is used where there is a way; otherwise Jarvis says so and does nothing.

### How it knows that the console is open
Nothing is pasted before one of these two:
- The first time in a Blender window: the search is opened with the pointer over the strip and must show "Console ▸ Clear Line". That entry exists only there. Pressing it also empties the line.
- After that: the words in the head of the console look exactly as they did then, **and** they came with this very Shift+F4.
Otherwise it stops, pastes nothing and says that it did not work.

## The rule for these lines (decided 27 Dec 2026, `server/blender/rule.ts`)
They run without a question only when all of this holds: the owner gave the order; "ask only for deleting and email" is on; it is the real blender.exe; and `render()` in `server/blender/lines.ts` accepts the values of every line. Otherwise the step is "shell" and asks. Delete, overwrite, quit and load always ask, each on its own.

**This is an exception to "shell commands need the owner's OK" in CLAUDE.md and in `challenge.md`. The owner should know it.** Reasons for it: the text comes only from templates in our code, and the values are numbers within limits or words from our own lists.

What could still go wrong:
| Risk | What stands against it |
|---|---|
| Code gets in through a value | No free words, no names, nothing from a model or the screen. `tests/blender/lines.test.ts` tries it through every value |
| Another program changes the clipboard between the check and Ctrl+V | The text is read back right before. A gap of a few milliseconds stays: a program that watches the clipboard could use it |
| Clipboard history (Win+V) or a cloud clipboard keeps the lines | Not prevented. They hold no secrets, but the answer holds the names of things in the scene and the path of the file |
| The console is not really open | See above; without it nothing is pasted |
| A line changes something for good | Each changing line is one step of undo: 24 of 24 were taken back by one Ctrl+Z in both versions. After "save" or closing Blender there is no undo |
| Someone adds a bad template later | A test keeps a list of the allowed Blender commands, and forbids import, files, network, system, preferences, delete, save, open, quit |

