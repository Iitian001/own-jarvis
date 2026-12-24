// Local voice server: HTTP static + WebSocket. Mic audio in (16k PCM16 per utterance), JSON events + PCM16 speech out. Everything on this machine.
import http from 'node:http'; import {readFile} from 'node:fs/promises'; import {extname,join,normalize} from 'node:path'; import {fileURLToPath} from 'node:url'; import {WebSocketServer} from 'ws';
import {asr} from './asr-engines.mjs'; import {engine} from './tts-engines.mjs'; import {Chunker} from './chunker.mjs'; import {wake,isEcho,STOP} from './wake-text.mjs';
const PORT=+(process.env.PORT||8791), ROOT=fileURLToPath(new URL('../',import.meta.url));
const STT=process.env.STT||'moonshine-base',TTS=process.env.TTS||'kokoro-fp32',VOICE=process.env.VOICE||'bm_george';
const t0=performance.now(); const stt=asr(STT,3), tts=engine(TTS,4,{voice:VOICE}); await stt.run(new Float32Array(16000)); await tts.say('Ready.'); console.log(`ready in ${(performance.now()-t0)|0}ms stt=${STT} tts=${TTS}/${VOICE}`);
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.onnx':'application/octet-stream','.json':'application/json','.wav':'audio/wav'};
const MAP=[['/vad/','node_modules/@ricky0123/vad-web/dist/'],['/ort/','node_modules/onnxruntime-web/dist/'],['/tfm/','node_modules/@huggingface/transformers/dist/'],['/kokoro/','node_modules/kokoro-js/dist/'],['/oww/','oww/openwakeword-wasm-browser-0.1.1/package/models/'],['/src/','src/'],['/corpus/','corpus/'],['/','app/']];
const srv=http.createServer(async(q,r)=>{let p=decodeURIComponent(new URL(q.url,'http://x').pathname);if(p==='/')p='/index.html';const [a,b]=MAP.find(([k])=>p.startsWith(k));const f=normalize(join(ROOT,b,p.slice(a.length)));if(!f.startsWith(join(ROOT,b)))return r.writeHead(403).end();
  try{const d=await readFile(f);r.writeHead(200,{'content-type':types[extname(f)]||'application/octet-stream','cross-origin-opener-policy':'same-origin','cross-origin-embedder-policy':'credentialless','cache-control':'no-cache'});r.end(d)}catch{r.writeHead(404).end()}});
// Only our own page may connect (stops other websites talking to the local mic/agent socket)
const wss=new WebSocketServer({server:srv,path:'/voice',maxPayload:8<<20,verifyClient:({origin,req})=>[`http://localhost:${PORT}`,`http://127.0.0.1:${PORT}`].includes(origin)&&/^(localhost|127\.0\.0\.1):/.test(req.headers.host||'')});
// stand-in for the ChatGPT/Codex text stream: async generator of tokens
async function* llm(text,signal){const reply=/weather/i.test(text)?'Of course. It is eleven degrees and overcast in Edinburgh, with a light wind from the west. I would take a coat, sir. Rain is likely after four, and it should clear by the evening. Shall I move your walk to the morning?':/time/i.test(text)?'It is a quarter past three.':`Certainly. You said: ${text}`;
  await new Promise(r=>setTimeout(r,250)); for(const w of reply.match(/\S+\s*/g)){if(signal.aborted)return; yield w; await new Promise(r=>setTimeout(r,25))}}
wss.on('connection',ws=>{let turn=0,ctl=null,spoken='',awakeUntil=0,speakingUntil=0,echoGuard=0,acoustic=0; const send=o=>ws.readyState===1&&ws.send(JSON.stringify(o));
  const cancel=why=>{if(ctl&&!ctl.signal.aborted){ctl.abort();send({type:'cancelled',turn,why})}};
  async function respond(text,tEnd){cancel('new turn');const id=++turn;const c=ctl=new AbortController();spoken='';let chain=Promise.resolve(),first=true;
    const say=s=>{chain=chain.then(async()=>{if(c.signal.aborted)return;const t=performance.now();const a=await tts.say(s);if(c.signal.aborted)return;spoken+=' '+s;
      const pcm=new Int16Array(a.samples.length);for(let i=0;i<pcm.length;i++)pcm[i]=Math.max(-1,Math.min(1,a.samples[i]))*32767;
      speakingUntil=Math.max(Date.now(),speakingUntil)+pcm.length/tts.sampleRate*1000; awakeUntil=speakingUntil+8000;
      send({type:'say',turn:id,text:s,rate:tts.sampleRate,samples:pcm.length,synthMs:(performance.now()-t)|0,...(first?{ttfaMs:(performance.now()-tEnd)|0}:{})});first=false;ws.send(Buffer.from(pcm.buffer))}).catch(e=>send({type:'error',message:String(e)}))};
    const ch=new Chunker(say);let full='';for await(const tok of llm(text,c.signal)){full+=tok;send({type:'token',turn:id,tok});ch.push(tok)} if(!c.signal.aborted)ch.end();await chain;if(!c.signal.aborted)send({type:'done',turn:id,full})}
  let q=Promise.resolve();
  ws.on('message',(d,bin)=>{if(!bin){const m=JSON.parse(d);if(m.type==='wake'){acoustic=Date.now();awakeUntil=Math.max(awakeUntil,Date.now()+8000);return}if(m.type==='bargein'){cancel('barge-in');speakingUntil=0;echoGuard=Date.now()+10000;awakeUntil=Date.now()+8000}return}
    const tEnd=performance.now();const i16=new Int16Array(d.buffer.slice(d.byteOffset,d.byteOffset+d.length));const f=Float32Array.from(i16,v=>v/32768);
    q=q.then(async()=>{const guard=Date.now()<Math.max(speakingUntil+1500,echoGuard);const text=(await stt.run(f)).trim();const sttMs=(performance.now()-tEnd)|0;const w=wake(text,'jarvis',Date.now()-acoustic<sttMs+f.length/16+1500);acoustic=0;const awake=Date.now()<awakeUntil;
      if(guard&&isEcho(text,spoken))return send({type:'heard',text,sttMs,action:'ignored-echo'}); const cmd=w.hit?w.command:text;
      if(STOP.test(cmd)&&(w.hit||awake)){cancel('stop word');return send({type:'heard',text,sttMs,action:'stop'})}
      if(!w.hit&&!awake)return send({type:'heard',text,sttMs,action:'ignored-no-wake'});
      if(w.hit&&!cmd){awakeUntil=Date.now()+8000;return send({type:'heard',text,sttMs,action:'awake'})}
      send({type:'heard',text,sttMs,action:'command',cmd});respond(cmd,tEnd)}).catch(e=>send({type:'error',message:String(e)}))});
  ws.on('close',()=>ctl?.abort()); send({type:'ready',stt:STT,tts:TTS,voice:VOICE})});
srv.listen(PORT,'127.0.0.1',()=>console.log('http://localhost:'+PORT));
