import {Hands} from './client.ts';import {spawn} from 'node:child_process'
const ids:number[]=[];for(let i=0;i<2;i++){const a=spawn('wine',['bin/testapp.exe'],{stdio:['ignore','pipe','ignore']});a.stdout.on('data',d=>{const m=/hwnd (\d+)/.exec(d);m&&ids.push(+m[1])});await new Promise(s=>setTimeout(s,1500))}
const h=new Hands('bin/jarvis-hands.exe','wine');await h.ready;console.log(ids)
for(let i=0;i<6;i++){const r=await h.do([{do:'front',hwnd:ids[i%2]}]);await new Promise(s=>setTimeout(s,300));console.log(ids[i%2],r.ok,r.fail?.err,r.steps[0]?.ms,(await h.ask('windows')).front)}
process.exit()
