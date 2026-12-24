const fs=require('fs');const log=(...a)=>fs.appendFileSync(__dirname+'/out.log',a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' ')+'\n');
const {uIOhook}=require('uiohook-napi'),r=require('robotjs');const ev=[];for(const k of ['mousemove','keydown'])uIOhook.on(k,e=>ev.push([k,e.x??e.keycode]));uIOhook.start();
setTimeout(()=>{r.moveMouse(400,300);r.keyTap('a')},500);setTimeout(()=>{log('UIO',ev);process.kill(process.pid)},1500);
