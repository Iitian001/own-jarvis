import {createRequire} from 'node:module'; import {fileURLToPath} from 'node:url';
const so=createRequire(import.meta.url)('sherpa-onnx-node'); export const M=fileURLToPath(new URL('../models/',import.meta.url));
const nemo=d=>({transducer:{encoder:M+d+'/encoder.int8.onnx',decoder:M+d+'/decoder.int8.onnx',joiner:M+d+'/joiner.int8.onnx'},tokens:M+d+'/tokens.txt',modelType:'nemo_transducer'});
const moon=d=>({moonshine:{encoder:M+d+'/encoder_model.ort',mergedDecoder:M+d+'/decoder_model_merged.ort'},tokens:M+d+'/tokens.txt'});
export const MODELS={'moonshine-tiny':moon('moonshine-tiny'),'moonshine-base':moon('moonshine-base'),'parakeet-unified':nemo('parakeet-unified'),'parakeet-v3':nemo('parakeet-v3')};
export function asr(name,T=4){const t=performance.now();
  if(name==='nemotron-160'){const r=new so.OnlineRecognizer({featConfig:{sampleRate:16000,featureDim:80},modelConfig:{...nemo('nemotron-160'),numThreads:T,provider:'cpu',modelType:undefined}});
    return{loadMs:performance.now()-t,streaming:r,run:async(s)=>{const st=r.createStream();st.acceptWaveform({samples:s,sampleRate:16000});st.acceptWaveform({samples:new Float32Array(8000),sampleRate:16000});st.inputFinished();while(r.isReady(st))r.decode(st);return r.getResult(st).text}}}
  const r=new so.OfflineRecognizer({featConfig:{sampleRate:16000,featureDim:80},modelConfig:{...MODELS[name],numThreads:T,provider:'cpu',debug:0}});
  return{loadMs:performance.now()-t,run:async(s)=>{const st=r.createStream();st.acceptWaveform({samples:s,sampleRate:16000});const x=await r.decodeAsync(st);return x.text}}}
export {so};
