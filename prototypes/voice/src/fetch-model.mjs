// Download a Hugging Face model repo (pinned revision) with sha256 check. No deps.
// usage: node fetch-model.mjs <repo> <destDir> [revision] [excludeRegex]
import {createWriteStream,existsSync,statSync,mkdirSync,renameSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto'; import {dirname,join,resolve,sep} from 'node:path';
import {Readable,Transform} from 'node:stream'; import {pipeline} from 'node:stream/promises';
export async function fetchModel(repo,dest,{revision='main',exclude,onProgress}={}){
  const info=await (await fetch(`https://huggingface.co/api/models/${repo}/revision/${revision}`)).json();
  const sha=info.sha; if(!sha) throw new Error('cannot resolve '+repo);
  let url=`https://huggingface.co/api/models/${repo}/tree/${sha}?recursive=true`; const files=[];
  while(url){const r=await fetch(url); if(!r.ok) throw new Error(r.status+' '+url); files.push(...await r.json()); url=/<([^>]+)>;\s*rel="next"/.exec(r.headers.get('link')||'')?.[1];}
  const want=files.filter(f=>f.type==='file'&&!(exclude&&exclude.test(f.path)));
  let done=0; const total=want.reduce((a,f)=>a+f.size,0); const root=resolve(dest);
  const q=[...want]; const worker=async()=>{let f; while((f=q.shift())){
    const out=resolve(join(root,f.path)); if(!out.startsWith(root+sep)) throw new Error('bad path');
    if(!(existsSync(out)&&statSync(out).size===f.size)){
      mkdirSync(dirname(out),{recursive:true}); let ok=false;
      for(let a=0;a<4&&!ok;a++) try{
        const r=await fetch(`https://huggingface.co/${repo}/resolve/${sha}/${f.path.split('/').map(encodeURIComponent).join('/')}`); if(!r.ok) throw new Error(r.status+' '+f.path);
        const h=createHash('sha256'); await pipeline(Readable.fromWeb(r.body),new Transform({transform(c,_,cb){h.update(c);cb(null,c)}}),createWriteStream(out+'.part'));
        if(f.lfs&&h.digest('hex')!==f.lfs.oid) throw new Error('sha256 mismatch '+f.path);
        renameSync(out+'.part',out); ok=true;
      }catch(e){if(a===3)throw e; await new Promise(r=>setTimeout(r,1000*2**a));}
    }
    done+=f.size; onProgress?.(done,total,f.path);
  }}; await Promise.all(Array.from({length:8},worker)); return {sha,total,files:want.length};
}
if(process.argv[1]?.endsWith('fetch-model.mjs')){const [,,repo,dest,rev,ex]=process.argv; const t=Date.now();
  const r=await fetchModel(repo,dest,{revision:rev||'main',exclude:ex?new RegExp(ex):undefined}); console.log(repo,r.sha,(r.total/1e6).toFixed(1)+'MB',r.files+' files',((Date.now()-t)/1000).toFixed(1)+'s');}
