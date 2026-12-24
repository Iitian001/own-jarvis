import {engine} from './tts-engines.mjs'; import {espeakPhonemes} from './phonemes.mjs';
const en=engine(process.argv[2],4); console.log('loaded',en.loadMs|0,en.sampleRate); console.log(await espeakPhonemes('Good evening, sir.'));
let n=0; for(const t of ['Good evening, sir.','Warm up.','All systems are online, and your first meeting is at half past nine.']){const s=performance.now();const a=await en.say(t);const d=a.samples.length/en.sampleRate;console.log(t.length,(performance.now()-s)|0,'ms',d.toFixed(2),'s')}
