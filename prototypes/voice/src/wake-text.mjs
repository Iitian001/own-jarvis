// Wake word by local transcript: works for any name, no extra model, no licence issue.
const lev=(a,b)=>{const d=[...Array(b.length+1).keys()];for(let i=1;i<=a.length;i++){let p=d[0];d[0]=i;for(let j=1;j<=b.length;j++){const t=d[j];d[j]=Math.min(d[j]+1,d[j-1]+1,p+(a[i-1]!==b[j-1]));p=t}}return d[b.length]};
const ALIAS={jarvis:['jarvis','jarvus','jervis','jarves','jarviss','javis','jarvi','jarvish','charvis','garvis','jarvas']};
const MISHEARD={jarvis:/^\s*(?:hey|hi|ok|okay)[\s,]+(?:job is|java'?s?|javis|shelvis|shurvis|charles is|travis)\b/i};
export function wake(text,name='jarvis',acoustic=false){ // -> {hit, command}
  const mis=MISHEARD[name]?.exec(text)||(acoustic&&/^\s*(?:hey|hi|ok|okay)?[\s,]*[\p{L}']+/iu.exec(text)); // small models mangle "Hey Jarvis"; with an acoustic hit we know the name was there
  const ws=[...text.matchAll(/[\p{L}\p{N}']+/gu)]; const al=ALIAS[name]||[name];
  for(let i=0;i<Math.min(ws.length,4);i++){const w=ws[i][0].toLowerCase().replace(/'s$/,''); // name must be in the first words: "hey / ok / good morning Jarvis ..."
    if(al.includes(w)||(!ALIAS[name]&&w.length>4&&lev(w,name)<=1)) return {hit:true,command:text.slice(ws[i].index+ws[i][0].length).replace(/^[\s,.!?:;-]+/,'').trim()}}
  const last=ws.at(-1)?.[0].toLowerCase(); if(ws.length>2&&al.includes(last)) return {hit:true,command:text.slice(0,ws.at(-1).index).replace(/[\s,]+$/,'').trim()}; // "what time is it, Jarvis?"
  if(mis||acoustic) return {hit:true,command:text.slice(mis?mis[0].length:0).replace(/^[\s,.!?:;-]+/,'').trim()};
  return {hit:false,command:''}}
const toks=t=>t.toLowerCase().match(/[\p{L}\p{N}']+/gu)||[];
// Residual echo guard: is what we heard just our own recent speech leaking back through the speakers?
export function isEcho(heard,spoken){const h=toks(heard);if(!h.length)return true;const s=' '+toks(spoken).join(' ')+' ';if(h.length<=2)return s.includes(' '+h.join(' ')+' ');let hit=0;for(let i=0;i<h.length-1;i++)if(s.includes(' '+h[i]+' '+h[i+1]+' '))hit++;return hit/(h.length-1)>=0.6}
export const STOP=/^(?:(?:please|ok|okay|hey|jarvis)[\s,]+)*(?:stop|quiet|be quiet|silence|shut up|enough|that's enough|cancel|never mind|pause)(?:\s+(?:talking|it|there|please|now|jarvis))*[.!]*$/i;
