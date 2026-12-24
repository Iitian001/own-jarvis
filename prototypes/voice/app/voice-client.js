// Browser half: mic -> Silero VAD -> utterance to server; server PCM -> gapless playback; two-stage barge-in (duck, then stop).
const log=(...a)=>{const s=`${(performance.now()/1000).toFixed(2)} ${a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' ')}`;document.querySelector('#log').textContent+=s+'\n';(window.__log??=[]).push({t:performance.now(),a})};
import {createWake} from '/src/oww-core.mjs';
export class Player{constructor(){this.ctx=new AudioContext();this.gain=this.ctx.createGain();this.gain.connect(this.ctx.destination);this.next=0;this.src=new Set()}
  get speaking(){return this.src.size>0}
  play(i16,rate){const b=this.ctx.createBuffer(1,i16.length,rate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=i16[i]/32768;const s=this.ctx.createBufferSource();s.buffer=b;s.connect(this.gain);const at=Math.max(this.ctx.currentTime+0.03,this.next);s.start(at);this.next=at+b.duration;this.src.add(s);s.onended=()=>this.src.delete(s);return at-this.ctx.currentTime}
  duck(on){const g=this.gain.gain,t=this.ctx.currentTime;g.cancelScheduledValues(t);g.setTargetAtTime(on?0.18:1,t,0.03)}
  stop(){const g=this.gain.gain,t=this.ctx.currentTime;g.cancelScheduledValues(t);g.setTargetAtTime(0,t,0.015);const old=[...this.src];this.src.clear();this.next=0;setTimeout(()=>{old.forEach(s=>{try{s.stop()}catch{}});g.setTargetAtTime(1,this.ctx.currentTime,0.005)},70)}}
async function start(){const state=s=>document.querySelector('#state').textContent=s;const player=new Player();await player.ctx.resume();
  const ws=new WebSocket(`ws://${location.host}/voice`);ws.binaryType='arraybuffer';let head=null,dead=0;await new Promise(r=>ws.onopen=r);
  ws.onmessage=e=>{if(typeof e.data==='string'){const m=JSON.parse(e.data);if(m.type==='say')head=m;else if(m.type==='cancelled'){dead=m.turn;player.stop()}if(m.type!=='token')log('srv',m);return}
    if(head&&head.turn>dead){const wait=player.play(new Int16Array(e.data),head.rate);state('speaking');log('play',{turn:head.turn,inMs:Math.round(wait*1000)})}};
  // Chrome 141+: "all" also removes our own Web Audio speech and other system sound; older/other browsers fall back to true
  const audio={channelCount:1,echoCancellation:{ideal:'all'},noiseSuppression:true,autoGainControl:true};
  const getStream=async()=>{try{return await navigator.mediaDevices.getUserMedia({audio})}catch{return navigator.mediaDevices.getUserMedia({audio:{...audio,echoCancellation:true}})}};
  // acoustic "Hey Jarvis" detector on the same 16k frames the VAD uses
  const kwLoad=async f=>new Uint8Array(await (await fetch('/oww/'+f)).arrayBuffer());kwLoad.eps=['wasm'];ort.env.wasm.wasmPaths='/ort/';const kw=await createWake(ort,kwLoad);
  let kb=new Float32Array(1280),kn=0,kq=Promise.resolve(),cool=0,cost=0,cn=0;window.__kw=()=>cost/cn;
  const kwPush=f=>{for(const x of f){kb[kn++]=x;if(kn===1280){const c=kb;kb=new Float32Array(1280);kn=0;kq=kq.then(async()=>{const t=performance.now();const s=await kw.push(c);cost+=performance.now()-t;cn++;if(s>0.5&&performance.now()>cool){cool=performance.now()+1500;log('WAKE acoustic',{score:+s.toFixed(2)});ws.send('{"type":"wake"}');if(player.speaking){player.stop();ws.send('{"type":"bargein"}')}}})}}};
  const v=await vad.MicVAD.new({model:'v5',onFrameProcessed:(_,f)=>kwPush(f),baseAssetPath:'/vad/',onnxWASMBasePath:'/ort/',getStream,resumeStream:getStream,positiveSpeechThreshold:0.5,negativeSpeechThreshold:0.35,redemptionMs:640,preSpeechPadMs:480,minSpeechMs:200,
    onSpeechStart(){log('vad start',player.speaking);state('listening');if(player.speaking)player.duck(true)},          // stage 1: instant, reversible
    onSpeechRealStart(){log('vad real',player.speaking);if(player.speaking){const t=performance.now();player.stop();ws.send(JSON.stringify({type:'bargein'}));log('BARGE-IN',{ms:performance.now()-t})}}, // stage 2: confirmed speech
    onVADMisfire(){log('vad misfire');player.duck(false)},
    onSpeechEnd(a){player.duck(false);log('vad end',{sec:+(a.length/16000).toFixed(2)});state('thinking');const p=new Int16Array(a.length);for(let i=0;i<p.length;i++)p[i]=Math.max(-1,Math.min(1,a[i]))*32767;ws.send(p.buffer)}});
  await v.start();state('listening');log('listening',{ec:'on'});window.__ready=true}
document.querySelector('#go').onclick=()=>start().catch(e=>log('ERR',String(e)));
