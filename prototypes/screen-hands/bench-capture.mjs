import {createRequire} from 'node:module';const r=createRequire(import.meta.url);
const med=a=>{a.sort((x,y)=>x-y);return {p50:+a[a.length>>1].toFixed(1),p95:+a[Math.floor(a.length*.95)].toFixed(1)}};
const T=async(n,k,f)=>{const a=[];let sz;try{await f();for(let i=0;i<k;i++){const t=performance.now();sz=await f();a.push(performance.now()-t)}console.log(n.padEnd(44),JSON.stringify(med(a)),sz??'')}catch(e){console.log(n,'ERR',String(e).slice(0,200))}};
const ns=r('node-screenshots');const m=ns.Monitor.all()[0];console.log('scale',m.scaleFactor(),m.width(),m.height());
await T('node-screenshots capture raw RGBA',30,async()=>(await (await m.captureImage()).toRaw()).length);
await T('node-screenshots capture + PNG',8,async()=>(await (await m.captureImage()).toPng()).length);
await T('node-screenshots capture + JPEG',8,async()=>(await (await m.captureImage()).toJpeg()).length);
const rb=r('robotjs');await T('robotjs capture raw BGRA',30,()=>rb.screen.capture().image.length);
const jr=r('@jitsi/robotjs');console.log('jitsi exports',Object.keys(jr).length,!!jr.screen);
const nut=r('@nut-tree-fork/nut-js');await T('nut-js-fork grab raw',30,async()=>(await nut.screen.grab()).data.length);
const sd=r('screenshot-desktop');await T('screenshot-desktop (jpg)',5,async()=>(await sd({format:'jpg'})).length);
const sharp=r('sharp');const raw=rb.screen.capture().image;
const S=()=>sharp(raw,{raw:{width:1920,height:1080,channels:4}});
await T('sharp encode full JPEG q70',10,async()=>(await S().removeAlpha().jpeg({quality:70}).toBuffer()).length);
await T('sharp 1280 wide JPEG q70',10,async()=>(await S().removeAlpha().resize(1280).jpeg({quality:70}).toBuffer()).length);
process.exit(0)
