// best-of-N timing on a shared machine: keeps the fastest run and reports CPU used by other processes during it.
const fs=require('fs');
const stat=()=>{const a=fs.readFileSync('/proc/stat','utf8').split('\n')[0].trim().split(/\s+/).slice(1).map(Number);return{idle:a[3]+a[4],total:a.slice(0,8).reduce((x,y)=>x+y)}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
exports.waitQuiet=async(maxBusy=0.15,timeout=8000)=>{const t0=Date.now();let b=1;while(Date.now()-t0<timeout){const a=stat();await sleep(250);const c=stat();b=1-(c.idle-a.idle)/(c.total-a.total);if(b<=maxBusy)return b}return b};
exports.measure=async fn=>{const s=stat(),u=process.cpuUsage(),t=performance.now();const v=await fn();const ms=performance.now()-t,cu=process.cpuUsage(u),e=stat();const own=(cu.user+cu.system)/1000;const busy=(e.total-s.total-(e.idle-s.idle))*10;return{v,ms,cpuMs:own,bgCores:Math.max(0,(busy-own)/ms)}};
exports.best=async(fn,clean=2,tries=5,wait=8000)=>{const r=[];for(let i=0;i<tries&&r.filter(x=>x.bgCores<0.4).length<clean;i++){await exports.waitQuiet(0.15,wait);r.push(await exports.measure(fn))}const p=[...r].sort((a,b)=>a.ms-b.ms)[0];return{...p,clean:r.filter(x=>x.bgCores<0.4).length,runs:r.length}};
