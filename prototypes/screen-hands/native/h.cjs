const fs=require('fs'),{spawn}=require('child_process');const log=(...a)=>fs.appendFileSync(__dirname+'/out.log',a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' ')+'\n');
process.on('uncaughtException',e=>{log('EXC',e.stack);process.exit(1)});
const p=spawn(__dirname+'/owner-input.exe',{stdio:['ignore','pipe','ignore']});let got=[];p.on('error',e=>log(e.message));
p.stdout.on('data',d=>{for(const l of String(d).trim().split('\n')){got.push(l); if(l==='READY'){log('READY');const r=require('robotjs');r.setMouseDelay(0);r.setKeyboardDelay(0);
 setTimeout(()=>{r.moveMouse(400,300);r.moveMouse(410,310);r.mouseClick();r.keyTap('a')},500);
 setTimeout(()=>{log('ROBOT',got.splice(0));log('NOW-OWNER')},1500);setTimeout(()=>{log('OWNER',got.splice(0));p.kill();process.kill(process.pid)},7000)}}});
