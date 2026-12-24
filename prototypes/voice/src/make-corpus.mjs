// synthetic test audio: 12 commands x voices, plus wake/no-wake phrases and a noisy copy (10 dB SNR pinkish noise)
import {engine,so} from './tts-engines.mjs'; import {SENT} from './util.mjs'; import {mkdirSync,writeFileSync} from 'node:fs'; import {fileURLToPath} from 'node:url';
const D=fileURLToPath(new URL('../corpus/',import.meta.url)); mkdirSync(D,{recursive:true}); const list=[];
const WAKE=['Jarvis.','Hey Jarvis.','Jarvis, turn the lights off.','Hey Jarvis, what time is it?','Okay Jarvis, stop.'];
const NEG=['I went to the harvest festival yesterday.','She told Travis about the car service.','The jar of olives is on the shelf.','Good service is hard to find these days.','Can you pass me the charger please?','We watched a film about superheroes last night.'];
const add=(e,name,text,a,kind)=>{const f=`${D}${name}.wav`;so.writeWave(f,{samples:a.samples,sampleRate:e.sampleRate});list.push({f:name+'.wav',text,kind})};
const sets=[['supertonic3',{sid:0}],['supertonic3',{sid:3}],['supertonic3',{sid:7}],['kokoro-fp32',{voice:'bm_george'}],['kokoro-fp32',{voice:'bf_emma'}],['kokoro-fp32',{voice:'am_michael'}],['piper-nem',{}],['piper-cori',{}]];
for(const [n,o] of sets){const e=engine(n,3,{...o,steps:8});const id=n+'-'+(o.sid??o.voice??0); let i=0;
 for(const t of SENT) add(e,`${id}-c${i++}`,t,await e.say(t),'cmd'); i=0; for(const t of WAKE) add(e,`${id}-w${i++}`,t,await e.say(t),'wake'); i=0; for(const t of NEG) add(e,`${id}-n${i++}`,t,await e.say(t),'neg'); console.log(id)}
writeFileSync(D+'list.json',JSON.stringify(list)); process.exit(0)
