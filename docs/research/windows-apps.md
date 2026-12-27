# How the real Windows 11 programs behave

Read on 27 December 2026, two days before the first try on the laptop. We have no Windows here, so all of this comes from other people's work: Microsoft's pages, the screen reader NVDA, PowerToys, and programs that were tried on a real Windows 11.

How sure:
- **sure**: Microsoft says it, or two projects that do not know each other saw it on a real Windows 11
- **likely**: one good source, or read from somebody's code
- **guess**: from memory, or worked out. No page found

"Id" means the AutomationId: a name inside the program that stays the same in every language. "The list" means the list of buttons and fields that our helper gives to Jarvis.

## What was changed because of these facts

| Fact | What Jarvis did before | Now |
|---|---|---|
| The sheet of the new Paint is a group with the id `image`. Our helper leaves such groups out of the list | "I cannot see the sheet of Paint." Nothing could be drawn | Jarvis asks what lies at a few places in the window, and knows the sheet by its id, in every language |
| The tools of Paint say "done" to a press by UI Automation and do nothing. Only a real click works | "Not finished: the tool was not chosen" | The tools are clicked with the mouse |
| The first click after Paint came to the front is often lost | Gave up | Clicks once more, then gives up |
| A small Paint folds its tools away | "I cannot find ... in Paint" | Makes Paint large first |
| The window for saving writes its own name into the field a moment after it opened | Could save as `my listUntitled.txt` | Reads the name back, writes it again up to three times, and never presses Save on a wrong name |
| Paint has Ctrl+Shift+S for "Save as" | Pressed F12 | Presses Ctrl+Shift+S. (Posters still use F12 there; they were partly tried on a real Paint) |
| F2 in a folder leaves the ending of the file out | "rename it to draft.txt" could make `draft.txt.txt` | The ending is not typed a second time |
| Windows asks when the new name is taken | Said "Done" | Says that Windows asks something, and does not answer it |

A colour in Paint is still pressed by its name first. If that does nothing, one real click follows, and that one **asks you**, because the safety rules let only the tools be clicked without a question. The rules were not changed.

Looked at and left as it was: the sizes of windows already leave out the invisible borders and count real pixels; a window is already brought forward in three ways, and tried twice; "Don’t save" is known with both kinds of apostrophe; Ctrl+N is already tried when Ctrl+T makes no tab in Notepad.

## Paint

- **sure** Window class `MSPaintApp`. The sheet is a group, id `image`, called "Using Rectangle tool on Canvas" in English and something else in other languages. Its box is a few pixels larger than the sheet. [ms-paint-mcp](https://github.com/wahaibi0/ms-paint-mcp) (Paint 11.2605), [Microsoft-Paint-MCP-Server](https://github.com/miguelcespedes/Microsoft-Paint-MCP-Server/blob/main/docs/windows-automation-uia.md) (Paint 11.2605.71, Spanish)
- **sure** Tools are switches that ignore UI Automation; a real click works. Same two sources.
- **likely** Ids: `PencilTool`, `EraserTool`, `BrushesSplitButton`, `SizeComboBox`, `CanvasSizeTextBlock`, `ZoomSliderControl`. "Fill" has a name, no id is known.
- **likely** While the window "Edit colors" is open, a question about the controls can hang Paint.
- **likely** Paint takes no input in the background, and loses input in the first 0.8 seconds in front.
- **likely** Ctrl+N new, Ctrl+Shift+S save as, Ctrl+E size of the picture. [PowerToys](https://github.com/microsoft/PowerToys), Shortcut Guide, `Microsoft.Paint.en-US.yml`
- **guess** The names of the colours: Black, Red, Orange, Yellow, Green, Turquoise, Indigo, Purple, Brown, Rose. So blue is looked for as "Blue" or "Indigo", pink as "Pink" or "Rose".

## Notepad

- **sure** Ctrl+N makes a new tab, Ctrl+Shift+N a new window, Ctrl+Shift+S saves under a new name, Ctrl+W closes the tab. Ctrl+T is not in the list. PowerToys, `+WindowsNT.Notepad.en-US.yml`
- **sure** It brings back the tabs of last time, so an old text can be in front after it started. PowerToys has to work around that in its own tests.
- **likely** The text field has the class `RichEditD2DPT`, is called "Text editor", and is a document or an edit field. Older ones have the id `RichEditBox`. [Microsoft, winapp CLI](https://learn.microsoft.com/en-us/windows/apps/dev-tools/winapp-cli/ui-automation), [Flawright](https://jerrettdavis.github.io/Flawright/guides/win11-notepad.html)
- **likely** The first start can show a page of its own, and the window can be replaced by another one while it starts. PowerToys, tests of ZoomIt.
- **likely** The entries of an open menu are not always in the list. [desktop-automation-lab](https://github.com/sergiiiavt/desktop-automation-lab)
- **likely** The button is called "Don’t save" with a curly apostrophe, id `SecondaryButton` in windows of this new kind.

## The window for saving and opening

- **likely** The field for the name has the id `1001`, Save has `1`, Cancel has `2`. Class `#32770`. There are two things called "File name:", a list and a field in it.
- **likely** It fills in its own name a moment after it opened. ms-paint-mcp got `x.pngx.png` that way.
- **likely** "Confirm Save As": Yes has the id `CommandButton_6`, No has `CommandButton_7`. [mano-studio](https://github.com/mohammadrezamie/mano-studio/pull/665)
- **sure** Word and Excel open a page of their own on Ctrl+S; F12 opens the window for saving. [Microsoft](https://support.microsoft.com/topic/786200a7-f5f2-4d26-a3ae-b78c60dd5d3b)

## File Explorer

- **likely** Window class `CabinetWClass`; each tab is a `ShellTabWindowClass` inside it. NVDA, [windhawk-mods](https://github.com/ramensoftware/windhawk-mods/pull/5762)
- **sure** Only the files that can be seen are in the list; the others are not there until you scroll. [Microsoft](https://learn.microsoft.com/windows/win32/winauto/uiauto-howto-query-a-virtualized-item-in-itemsview)
- **likely** New files come into view late, and a redraw can drop what was chosen. PowerToys, `explorer-shell-tests.md`
- **sure** Ctrl+Shift+N new folder, F2 new name, Alt+D or Ctrl+L address, Ctrl+T tab. PowerToys.
- **guess** With hidden endings the list shows "letter" and not "letter.txt". Microsoft's pages say that the shown name depends on this setting, but none speaks about UI Automation.
- **guess** The title is "Documents and 2 more tabs - File Explorer". No page found for the exact words.

## Bringing a window to the front

- **sure** Windows allows it only when, among other things, the program that asks got the last key or click, or the program in front started it. It is refused **while a menu is open**, and it can be refused even when all rules are met. Then the button in the taskbar only flashes. [Microsoft](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-setforegroundwindow)

## Windows side by side

- **sure** The size that Windows gives for a window can include borders that nobody sees. The visible size comes from `DWMWA_EXTENDED_FRAME_BOUNDS`, which counts real pixels at 125 and 150 percent too. [Microsoft](https://learn.microsoft.com/windows/win32/api/winuser/nf-winuser-getwindowrect). Our helper uses it.
- **guess** After a window snapped by hand, Windows can show small pictures of the other windows on the free half (Snap Assist). Jarvis sets the sizes itself, so this should not come.

## Language

- **sure** There is no Windows in "English (India)". Such a laptop shows American or British English. British English can write "Colour". [Microsoft](https://learn.microsoft.com/windows-hardware/manufacture/desktop/available-language-packs-for-windows)
- **sure** Hindi exists, on top of American or British English. Same page. In a Hindi Windows most names we look for ("Save", "File name:") are different. Paint's sheet is found by its id; most other things are not.
- Effect here: "Colour 1" is not on the list of free buttons in Paint, so it asks. That is the safe side.

## Edge and Chrome

- **sure** Since version 138 they answer UI Automation by themselves. [Chrome](https://developer.chrome.com/blog/windows-uia-support-update)
- **guess** The first look at a page can still be empty, because the browser starts this work only when somebody asks.

## Excel, Word and PowerPoint

This work belongs to another branch; the facts were handed over.
- **sure** The ids of the ribbon buttons are in [Microsoft's list](https://github.com/OfficeDev/office-fluent-ui-command-identifiers): Excel `SortAscendingExcel`, `SortDescendingExcel`, `AutoSumMenu`, `TabData`; Word `Bold`, `UnderlineGallery`; PowerPoint `SlideNewGallery`, `DuplicateSelectedSlides`. **likely** that UI Automation shows the same ids.
- **likely** A cell being edited is a field with the id `CellEdit`, and the sheet gets new numbers each time it scrolls. NVDA, `excel.py`
- **likely** After a chart is made, a tab "Chart Design" appears. How the chart itself shows is **not found**.
- **not found** How a slide of PowerPoint shows itself. NVDA does not use UI Automation there.

## What will most likely fail on 29 December, and what you would see

The most likely first. This order is a judgement, nothing was measured.

1. **A colour in Paint.** You hear "I cannot find the colour red in Paint", or you are asked "Press Red". The names of the colours are a guess.
2. **The paint pot.** "I cannot find the paint pot in Paint", or it fills the whole sheet because a line of the house is not closed.
3. **Another window stays in front.** Jarvis says "Windows kept another window in front.", and the button in the taskbar flashes. Close open menus and say it again.
4. **Notepad starts with old tabs or a welcome page.** Jarvis makes a new tab. If a page covers the text, it says it cannot find the text field.
5. **Saving in Word or Excel.** Office shows its own page with OneDrive. "The window for saving did not open."
6. **A menu entry in Notepad.** The menu opens, then "I cannot find the menu entry".
7. **A file further down in a long folder.** "I cannot find ... on the screen", although it is there. Scroll to it first.
8. **A figure or chart in Excel.** The chart is there, and Jarvis says it sees none.
9. **The first page in Edge or Chrome.** The first try finds nothing, the second one works.
10. **Windows is not in English.** Many things are not found at all. Set the display language to English for the first test.

## What only the laptop can show

- The real names of the colours and of the paint pot in Paint, and whether one click chooses them
- Whether the box of the sheet fits exactly at 125 and 150 percent
- Whether "Confirm Save As" gives its buttons as "Yes" and "No"
- Whether the ids of Microsoft's list are the ids that UI Automation shows
- Whether hidden endings are missing in the list of files
- Everything about slides in PowerPoint

## Wishes for the Rust helper

It cannot be built here, so nothing was changed in `native/`.
- `useful()` in `eyes.rs` should keep a group that has an id. Then the sheet of Paint is in the list
- A press on a switch should look whether it really switched, and click it with the mouse if not. Now this is done for Paint only, in `works.ts`
- `front()` in `win.rs` should close an open menu of the program in front, as it does for the Start menu. Windows refuses while a menu is open
- No questions about controls while "Edit colors" is open in Paint

## Safety rules that stand in the way (not changed)

- `painting()` in `server/screen/review.ts` lets the tools be clicked at their place, but not the colours. If the colours need a real click on the laptop, each one asks. A way out for later: free a click at a place in Paint when what lies there is one of the known colour names
- The same list knows "color 1" and not "colour 1", so British English asks once more
