import { createRequire } from 'node:module'; import { pointer, releaseAll } from '../screen-hands/src/x11.ts';
const r = createRequire('/tmp/claude-0/s/764899734250/scratchpad/lab/screen-hands/x.js')('robotjs'); r.setKeyboardDelay(0);
r.mouseToggle('down'); r.keyToggle('shift','down'); console.log('robotjs shift down, mask', pointer().mask.toString(16)); console.log('released', releaseAll(), 'mask now', pointer().mask.toString(16));
import { execSync } from 'node:child_process'; execSync('xdotool mousedown 1 keydown shift keydown a'); console.log('xdotool shift+a down, mask', pointer().mask.toString(16)); console.log('released', releaseAll(), 'mask now', pointer().mask.toString(16)); process.exit(0);
