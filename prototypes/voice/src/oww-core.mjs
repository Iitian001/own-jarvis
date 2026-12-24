// openWakeWord streaming inference, runtime-agnostic: pass onnxruntime-node or onnxruntime-web as `ort`.
// Matches openwakeword/utils.py: int16-range floats, 1280-sample hop + 480 samples of left context, mel/10+2, 76-frame window, hop 8.
export async function createWake(ort,load,{keyword='hey_jarvis_v0.1.onnx',window=16}={}){
  const o={executionProviders:load.eps||['cpu']}; const [mel,emb,kw]=await Promise.all(['melspectrogram.onnx','embedding_model.onnx',keyword].map(async f=>ort.InferenceSession.create(await load(f),o)));
  let ctx=new Float32Array(480),mels=[],hist=[]; const reset=()=>{ctx=new Float32Array(480);mels=Array.from({length:76},()=>new Float32Array(32).fill(1));hist=[]}; reset();
  return {reset,async push(chunk){ // chunk: Float32Array(1280) in [-1,1] @16k -> score 0..1
    const x=new Float32Array(1760); x.set(ctx); for(let i=0;i<1280;i++)x[480+i]=Math.max(-32768,Math.min(32767,chunk[i]*32767)); ctx=x.slice(1280);
    const m=(await mel.run({[mel.inputNames[0]]:new ort.Tensor('float32',x,[1,1760])}))[mel.outputNames[0]].data;
    for(let i=0;i+32<=m.length;i+=32){const f=new Float32Array(32);for(let j=0;j<32;j++)f[j]=m[i+j]/10+2;mels.push(f)} mels=mels.slice(-76);
    const w=new Float32Array(76*32); mels.forEach((f,i)=>w.set(f,i*32));
    const e=(await emb.run({[emb.inputNames[0]]:new ort.Tensor('float32',w,[1,76,32,1])}))[emb.outputNames[0]].data; hist.push(Float32Array.from(e)); hist=hist.slice(-window);
    if(hist.length<window) return 0; const h=new Float32Array(window*96); hist.forEach((f,i)=>h.set(f,i*96));
    return (await kw.run({[kw.inputNames[0]]:new ort.Tensor('float32',h,[1,window,96])}))[kw.outputNames[0]].data[0];
  }};
}
