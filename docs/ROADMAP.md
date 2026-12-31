# Roadmap

What is open, from small to big. Take a point, say so in an issue, and change this page in the same pull request. What already works, and how sure that is, stands in [TESTED.md](TESTED.md).

## Small, good for a first change
- [ ] "Save it as a pdf", "as my template", "as the same file": understood without the AI (`server/fastlane`)
- [ ] More websites and programs by name, also from other countries (`server/fastlane/sites.ts`)
- [ ] More presets for AI providers (`PRESETS` in `web/src/parts/accounts.tsx`)
- [ ] Simple spoken orders in more languages. Hinglish shows how: `server/fastlane/loose.ts`
- [ ] Skill guides find their moment by sayings: of 20 new sentences, 13 found their guide. More sayings, each with a test (`skills/packs`, `tests/skills`)
- [ ] `tests/mail/page.e2e.ts` fails where `localhost` means IPv6

## Needs a real Windows computer
- [ ] **Paint from close up:** for faces Jarvis zooms in and finds the place by looking. Only tried in the practice Paint: zoom steps, wheel, and the free grey beside the sheet need the real one
- [ ] The new Notepad of Windows 11 lost keys while Jarvis typed. There is a repair, it needs proof (`tests/windows/programs-live.ts`)
- [ ] **Several hands in Paint:** can the Paint of Windows 11 be painted in by several fingers at once? `tests/windows/fingers.ps1` tells. The older Paint (Windows Server, 31 Dec 2026) cannot: one finger draws, two or more draw nothing, while the mouse drew all of the same lines
- [ ] A logo with very many forms, painted from near with the exact place of the sheet: once more on a real Paint
- [ ] Slow pages like Canva: a press that shows nothing for a while
- [ ] Voice with a real microphone in a real room, and "Hey Jarvis" from across it
- [ ] A whole day with sleep, wake and a restart of Windows
- [ ] Several screens, and other sizes than 100, 125 and 150 %
- [ ] Windows in another language than English: names of buttons in Paint, Notepad, Office and Settings
- [ ] Real chats, real mail accounts and real shops, always with the question before sending

## Bigger
- [ ] **A small model on the computer that finds buttons and orders by itself** ([research/pick.md](research/pick.md)), to need the big one less often
- [ ] Screen control for Linux and Mac: a second pair of hands behind the same messages as `native/windows-hands`
- [ ] A closed box around code that Jarvis wrote for itself. Today it runs with the owner's normal rights after the yes
- [ ] Microsoft sign-in for Outlook mail
- [ ] A signed installer, so that Windows does not warn
- [ ] Another voice engine without eSpeak NG, so that Jarvis can be passed on as one finished download. The GPL of eSpeak NG does not allow that together with our licence
- [ ] Using Jarvis from a phone, without opening the computer to the internet
- [ ] A fair race against other screen agents on the same tasks. Until then nobody writes "faster than"

## Known faults
- [ ] Two practice tests fail now and then: "its own ctrl+t first" (`tests/fastlane/own-paper.test.ts`) and "another display language" (`tests/fastlane/notepad-real.test.ts`). The cause is not found
- [ ] Task Manager cannot be closed, because it runs with higher rights. Jarvis says so
- [ ] A calculator whose buttons have no names is refused, and nothing is pressed

## Not planned
A hosted Jarvis for many people, telemetry, sharing one AI plan between people, getting around sign-ins, limits or bot checks of other services, and anything that acts without its owner knowing.
