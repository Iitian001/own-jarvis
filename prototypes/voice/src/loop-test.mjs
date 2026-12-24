// End-to-end: real Chromium + real AEC in a virtual room. usage: node loop-test.mjs <aec on|off> <scenario>
import {createRequire} from 'node:module'; import {spawn,execFile} from 'node:child_process'; const {chromium}=createRequire('/opt/')('playwright');
const [,,aec='on',PORT='8791']=process.argv; const C=new URL('../corpus/',import.meta.url).pathname, U=new URL('../user/',import.meta.url).pathname;
const b=await chromium.launch({channel:'chromium',headless:true,ignoreDefaultArgs:['--mute-audio'],args:['--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--no-sandbox','--disable-features=AudioServiceSandbox']});
const p=await (await b.newContext()).newPage(); p.on('pageerror',e=>console.log('PAGEERR',e.message));
if(aec==='off')await p.addInitScript(()=>{const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=()=>g({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}})});
await p.goto(`http://localhost:${PORT}/`); await p.click('#go'); await p.waitForFunction('window.__ready',null,{timeout:60000});
const say=f=>new Promise(r=>execFile('paplay',['--device=room',U+f],e=>{if(e)console.log(e.message);r()})); const wait=ms=>new Promise(r=>setTimeout(r,ms)); const mark=async m=>p.evaluate(m=>(window.__log.push({t:performance.now(),a:['USER',m]}),0),m);
const has=(s,t=20000)=>p.waitForFunction(s=>JSON.stringify(window.__log).includes(s),s,{timeout:t}).catch(()=>console.log('TIMEOUT waiting',s));
await wait(4000);
await mark('plays: background talk, no wake word');await say('neg.wav');await wait(3500);
await mark('plays: "Jarvis, what is the weather..."');await say('weather.wav');await mark('user finished'); await has('"type":"done"',40000).catch(()=>{}); // let it speak a while: any self-interruption shows here
await wait(9000);
await mark('second question');await say('weather.wav');await mark('user finished 2'); await p.waitForFunction(()=>window.__log.filter(x=>x.a[0]==='play').length>=8||window.__log.at(-1).t>1e9,null,{timeout:25000}).catch(()=>{}); await wait(800);
await mark('BARGE: "Stop talking."');await say('stop.wav');await mark('barge finished'); await wait(6000);
const L=await p.evaluate(()=>window.__log); for(const x of L)console.log((x.t/1000).toFixed(2),x.a.map(y=>typeof y==='string'?y:JSON.stringify(y)).join(' ').slice(0,260)); console.log('settings',await p.evaluate(async()=>{const s=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:{ideal:'all'}}});return JSON.stringify(s.getAudioTracks()[0].getSettings())}),await b.version()); await b.close();
