/** The desktop a film shows: a wallpaper of our own, a real taskbar (tint2) with the open programs and the clock, dark frames. Not Windows, and it does not claim to be. TESTS ONLY. */
import fs from 'node:fs';
import path from 'node:path';

export const BAR = 46, NEEDS = ['tint2', 'hsetroot'];
/** Frames for openbox, found through XDG_DATA_HOME. */
export function frames(dir: string): string {
  const at = path.join(dir, 'themes', 'Stage', 'openbox-3'); fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'themerc'), `border.width: 1\nborder.color: #22303c\npadding.width: 8\npadding.height: 7\nwindow.handle.width: 0\nwindow.client.padding.width: 0\nwindow.label.text.justify: left\nwindow.active.title.bg: Flat Solid\nwindow.active.title.bg.color: #14202b\nwindow.inactive.title.bg: Flat Solid\nwindow.inactive.title.bg.color: #101820\nwindow.active.label.bg: Parentrelative\nwindow.inactive.label.bg: Parentrelative\nwindow.active.label.text.color: #eaf2f7\nwindow.inactive.label.text.color: #7f909c\nwindow.active.button.*.bg: Parentrelative\nwindow.inactive.button.*.bg: Parentrelative\nwindow.active.button.*.image.color: #cfdbe3\nwindow.inactive.button.*.image.color: #60707c\nmenu.items.bg: Flat Solid\nmenu.items.bg.color: #14202b\nmenu.items.text.color: #eaf2f7\n`); return dir;
}
export function bar(dir: string, width: number): string {
  const file = path.join(dir, 'tint2rc'); fs.writeFileSync(file, `rounded = 0
border_width = 0
background_color = #0c1620 88
border_color = #ffffff 0

rounded = 7
border_width = 0
background_color = #ffffff 14
border_color = #ffffff 0

rounded = 7
border_width = 0
background_color = #ffffff 5
border_color = #ffffff 0

panel_items = TC
panel_size = ${width} ${BAR}
panel_margin = 0 0
panel_padding = 14 6 8
panel_background_id = 1
panel_position = bottom left horizontal
panel_layer = top
panel_monitor = all
strut_policy = follow_size
wm_menu = 0
taskbar_mode = single_desktop
taskbar_padding = 0 0 8
taskbar_background_id = 0
task_text = 1
task_icon = 1
task_centered = 0
task_maximum_size = 210 34
task_padding = 10 4 8
task_font = Inter Medium 10
task_font_color = #b9c7d1 100
task_active_font_color = #ffffff 100
task_background_id = 3
task_active_background_id = 2
time1_format = %H:%M
time1_font = Inter SemiBold 11
time2_format = %a %d %b
time2_font = Inter 8
clock_font_color = #eaf2f7 100
clock_padding = 12 0
clock_background_id = 0
`); return file;
}
