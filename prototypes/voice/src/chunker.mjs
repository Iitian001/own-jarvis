// Turns a token stream into speakable chunks. First chunk is cut early (clause) for low latency, later ones are sentences.
const ABBR=/\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|e\.g|i\.e|etc|No|Jr|Sr|approx|a\.m|p\.m)\.$/i;
export const speakable=t=>t.replace(/```[\s\S]*?```/g,' I have put the code on screen. ').replace(/`([^`]+)`/g,'$1').replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/https?:\/\/(?:www\.)?([^\s/)]+)\S*/g,'$1').replace(/^\s{0,3}(?:#{1,6}|[-*+]|\d+\.)\s+/gm,'').replace(/[*_~|>#]+/g,'').replace(/\p{Extended_Pictographic}|\uFE0F/gu,'').replace(/\s+/g,' ').trim();
export class Chunker{
  constructor(emit,{firstMin=18,min=30,max=220}={}){Object.assign(this,{emit,firstMin,min,max,buf:'',n:0,code:false})}
  push(tok){this.buf+=tok; for(;;){const f=(this.buf.match(/```/g)||[]).length; if(f%2)return; const i=this.cut(); if(i<0)return; const s=speakable(this.buf.slice(0,i)); this.buf=this.buf.slice(i); if(/[\p{L}\p{N}]/u.test(s)){this.n++;this.emit(s)}}}
  cut(){const b=this.buf,first=this.n===0; const re=/[.!?…]+["')\]]*(?=\s)|\n+/g; let m;
    while((m=re.exec(b))){const e=m.index+m[0].length; const s=b.slice(0,e); if(m[0][0]!=='\n'&&(ABBR.test(s)||/(?:^|\s)\p{Lu}\.$/u.test(s)||/^\s*\d+\.$/.test(s)))continue; if(e>=(first?4:this.min)||m[0][0]==='\n')return e}
    if(first||b.length>this.max){const c=/[,;:—](?=\s)/g; let last=-1; while((m=c.exec(b))){const e=m.index+1; if(e>=(first?this.firstMin:this.min)){last=e; if(first)break}} if(last>0)return last; if(b.length>this.max){const sp=b.lastIndexOf(' ',this.max);if(sp>0)return sp}} return -1}
  end(){const s=speakable(this.buf);this.buf='';if(/[\p{L}\p{N}]/u.test(s)){this.n++;this.emit(s)}}
}
