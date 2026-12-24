import clip from 'clipboardy'; import shot from 'screenshot-desktop'; import fs from 'node:fs'; import {execFileSync} from 'node:child_process';
try{await clip.write('arc reactor ✓');console.log('clipboard',await clip.read())}catch(e){console.log('clipboard ERR',e.message.slice(0,150))}
for(const lib of ['imagemagick','scrot'])try{const b=await shot({linuxLibrary:lib});console.log('shot',lib,b.length)}catch(e){console.log('shot',lib,'ERR',e.message.slice(0,120).replace(/\n/g,' '))}
