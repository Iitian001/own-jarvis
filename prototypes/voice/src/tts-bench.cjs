// node src/tts-bench.cjs <engine> [threads] ; writes out/<engine>-N.wav and prints JSON
const so=require('sherpa-onnx-node'),fs=require('fs'),M=__dirname+'/../models/';
const T=+(process.argv[3]||4); const e=process.argv[2];
const k=(d,f)=>({model:{kokoro:{model:M+d+'/'+f,voices:M+d+'/voices.bin',tokens:M+d+'/tokens.txt',lexicon:M+d+'/lexicon-gb-en.txt',lang:'en-gb'},numThreads:T,debug:!!process.env.DEBUG,provider:'cpu'},maxNumSentences:1});
const vits=(d,f)=>({model:{vits:{model:M+d+'/'+f,tokens:M+d+'/tokens.txt',dataDir:M+d+'/espeak-ng-data'},numThreads:T,provider:'cpu'},maxNumSentences:1});
const cfg={
 'kokoro-int8':k('kokoro-int8','model.int8.onnx'),'kokoro-fp32':k('kokoro-fp32','model.onnx'),
 'piper-nem':vits('piper-nem','en_GB-northern_english_male-medium.onnx'),'piper-cori':vits('piper-cori','en_GB-cori-high.onnx'),
 'kitten-mini':{model:{kitten:{model:M+'kitten-mini/model.onnx',voices:M+'kitten-mini/voices.bin',tokens:M+'kitten-mini/tokens.txt',dataDir:M+'kitten-mini/espeak-ng-data'},numThreads:T},maxNumSentences:1},
 'supertonic3':{model:{supertonic:{durationPredictor:M+'supertonic3/duration_predictor.int8.onnx',textEncoder:M+'supertonic3/text_encoder.int8.onnx',vectorEstimator:M+'supertonic3/vector_estimator.int8.onnx',vocoder:M+'supertonic3/vocoder.int8.onnx',ttsJson:M+'supertonic3/tts.json',unicodeIndexer:M+'supertonic3/unicode_indexer.bin',voiceStyle:M+'supertonic3/voice.bin'},numThreads:T},maxNumSentences:1},
 'pocket':{model:{pocket:{lmFlow:M+'pocket/lm_flow.int8.onnx',lmMain:M+'pocket/lm_main.int8.onnx',encoder:M+'pocket/encoder.onnx',decoder:M+'pocket/decoder.int8.onnx',textConditioner:M+'pocket/text_conditioner.onnx',vocabJson:M+'pocket/vocab.json',tokenScoresJson:M+'pocket/token_scores.json'},numThreads:T},maxNumSentences:1},
}[e];
const texts=['Good evening, sir.','All systems are online, and your first meeting is at half past nine.',
 'Jarvis here. I have rescheduled the Kubernetes migration, emailed Siobhan about the OAuth token, and the battery is at 87 percent.'];
const sid=+(process.env.SID||({'kokoro-int8':26,'kokoro-fp32':26}[e]||0));
let t=performance.now(); const tts=new so.OfflineTts(cfg); const load=performance.now()-t;
const res=[]; for(const [i,text] of texts.entries()){ for(let r=0;r<(i==0?2:1);r++){t=performance.now();
 const req={text,sid,speed:1};
 if(e==='pocket'){const w=so.readWave(M+'pocket/test_wavs/bria.wav');req.generationConfig=new so.GenerationConfig({referenceAudio:w.samples,referenceSampleRate:w.sampleRate,numSteps:5,extra:{max_reference_audio_len:12}});delete req.sid;}
 if(e==='supertonic3'){req.generationConfig=new so.GenerationConfig({sid,numSteps:5,speed:1.05,extra:{lang:'en'}});}
 const a=tts.generate(req); const ms=performance.now()-t; const d=a.samples.length/a.sampleRate;
 res.push({i,r,ms:Math.round(ms),audio:+d.toFixed(2),rtf:+(ms/1000/d).toFixed(3)}); so.writeWave(__dirname+`/../out/${e}-${sid}-${i}.wav`,{samples:a.samples,sampleRate:a.sampleRate});}}
console.log(JSON.stringify({e,T,sid,speakers:tts.numSpeakers,sr:tts.sampleRate,loadMs:Math.round(load),rssMB:Math.round(process.memoryUsage().rss/1e6),res}));
