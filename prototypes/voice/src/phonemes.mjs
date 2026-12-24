import {phonemize as up} from './phonemize-upstream.mjs';
// eSpeak IPA -> the single-letter diphthong symbols Kokoro was trained on (mapping from hexgrad/misaki espeak.py, Apache-2.0)
const COMMON=[['aɪ','I'],['aʊ','W'],['dʒ','ʤ'],['eɪ','A'],['tʃ','ʧ'],['ɔɪ','Y'],['əl̩','ᵊl'],['ɐ','ə']];
const GB=[['eə','ɛː'],['iə','ɪə'],['əʊ','Q'],['ɾ','T'],['ʔ','t']]; const US=[['oʊ','O'],['ɜːɹ','ɜɹ'],['ɜː','ɜɹ'],['ɪə','iə'],['ː',''],['ɾ','T'],['ʔ','t']];
export async function kokoroPhonemes(text,{british=true,misaki=true}={}){
  let p=await up(text,british?'b':'a'); if(!misaki) return p;
  for(const [a,b] of [...COMMON,...(british?GB:US)]) p=p.replaceAll(a,b); return p.replace(/\u0329/g,'');
}
export const espeakPhonemes=(text,british=true)=>up(text,british?'b':'a');
export const codepoints=s=>[...s].map(c=>c.codePointAt(0));
