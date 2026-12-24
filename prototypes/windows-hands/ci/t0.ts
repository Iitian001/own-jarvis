import {Hands} from './client.ts';import {spawn} from 'node:child_process'
const app=spawn('wine',['bin/testapp.exe','--uia'],{stdio:['ignore','pipe','ignore']});app.stdout.on('data',d=>console.log('APP',String(d).trim()))
await new Promise(s=>setTimeout(s,2500))
const h=new Hands('bin/jarvis-hands.exe','wine');h.on('event',e=>console.log('EV',JSON.stringify(e)));await h.ready
await h.ask('watch',{on:true});await new Promise(s=>setTimeout(s,1000))
const p=async(o:string,m={})=>{const r=await h.ask(o,m,6000);const s=JSON.stringify(r,(k,v)=>k==='jpeg'?v.length:v,k1(o));console.log(o,s?.slice(0,2500))};const k1=(o:string)=>o==='list'?1:0
await p('status');await p('windows');await p('list');await p('at',{x:280,y:290});await p('shot',{full:true});await p('shot');await p('volume');await p('media');await p('apps',{q:'note'})
await p('do',{steps:[{do:'press',name:'Save'},{do:'set',name:'Your name',role:'edit',text:'hi'}]});
h.close();app.kill();setTimeout(()=>process.exit(),300)
