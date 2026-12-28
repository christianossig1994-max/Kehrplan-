// Local, multilingual Whisper. No inference API or audio upload.
const MODELS={
  base:{id:'Xenova/whisper-base',revision:'fe2c6a2f96fa5e8e931a3fdd87914c3e2a7945ae'},
  small:{id:'Xenova/whisper-small',revision:'2d67713f236afa48a18992566e7647f6ca848e13'}
};
let library,transcriber,loadedModel;
async function getPipeline(model,id){
  if(!MODELS[model])throw Error('Unbekanntes Sprachmodell');
  if(transcriber&&loadedModel===model)return transcriber;
  if(transcriber){await transcriber.dispose();transcriber=null;loadedModel=null;}
  self.postMessage({id,type:'status',text:'Whisper-Laufzeit wird geladen …'});
  library??=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1');
  library.env.allowLocalModels=false;
  library.env.useBrowserCache=true;
  // GitHub Pages does not provide cross-origin isolation headers.
  // Single-thread WASM avoids depending on SharedArrayBuffer/WebGPU support.
  library.env.backends.onnx.wasm.numThreads=1;
  const files=new Map();
  transcriber=await library.pipeline('automatic-speech-recognition',MODELS[model].id,{
    revision:MODELS[model].revision,device:'wasm',dtype:'q8',
    progress_callback:p=>{
      if(p.status==='progress'&&p.file){
        files.set(p.file,{loaded:p.loaded||0,total:p.total||0});
        const list=[...files.values()],received=list.reduce((s,x)=>s+x.loaded,0);
        const total=list.reduce((s,x)=>s+x.total,0);
        self.postMessage({id,type:'status',text:'Modell wird geladen: '+Math.round(received/1048576)+' MB'+(total>0?' · aktuell '+Math.round(Math.min(100,100*received/total))+' %':'')});
      }else if(p.status==='done'){self.postMessage({id,type:'status',text:'Modelldatei geladen – Whisper wird vorbereitet …'});}
    }
  });
  loadedModel=model;return transcriber;
}
// Keep a generous margin around audible speech, but remove long silent ends.
function trimQuietEdges(audio){
  const step=320, margin=8000;
  let first=-1,last=-1,highest=0;
  const levels=[];
  for(let i=0;i<audio.length;i+=step){
    let sum=0,end=Math.min(audio.length,i+step);
    for(let j=i;j<end;j++)sum+=audio[j]*audio[j];
    const rms=Math.sqrt(sum/(end-i));
    levels.push(rms);highest=Math.max(highest,rms);
  }
  const threshold=Math.max(0.003,Math.min(0.015,highest*0.07));
  for(let i=0;i<levels.length;i++)if(levels[i]>=threshold){
    if(first<0)first=i*step;
    last=Math.min(audio.length,(i+1)*step);
  }
  if(first<0||last-first<1600)throw Error('Keine ausreichend deutliche Sprache erkannt');
  return audio.subarray(Math.max(0,first-margin),Math.min(audio.length,last+margin));
}
// Detect consecutive repetitions without treating different floors as duplicates.
function repeatedPhrase(text){
  const words=text.toLocaleLowerCase('de-DE').match(/[\p{L}\p{N}]+/gu)||[];
  for(let i=0;i<words.length;i++)for(let n=1;n<=8;n++){
    const times=n===1?4:3;
    if(i+n*times>words.length)break;
    let same=true;
    for(let j=n;j<n*times;j++)if(words[i+j]!==words[i+j%n]){same=false;break;}
    if(same)return true;
  }
  return false;
}
let busy=false;
self.onmessage=async({data:m})=>{
  if(busy){self.postMessage({id:m.id,type:'error',text:'Whisper ist bereits beschäftigt.'});return;}
  busy=true;
  try{
    const pipe=await getPipeline(m.model,m.id);
    if(m.action==='load'){self.postMessage({id:m.id,type:'ready',model:m.model});return;}
    if(m.action!=='transcribe'||!(m.audio instanceof Float32Array)||!m.audio.length)throw Error('Keine gültige Aufnahme');
    self.postMessage({id:m.id,type:'status',text:'Whisper hört deine Aufnahme lokal ab …'});
    const audio=trimQuietEdges(m.audio);
    const seconds=audio.length/16000;
    const result=await pipe(audio,{
      language:'german',task:'transcribe',return_timestamps:false,
      chunk_length_s:25,stride_length_s:4,
      no_repeat_ngram_size:8,
      max_new_tokens:Math.min(200,Math.max(32,Math.ceil(seconds*8)+16))
    });
    const text=String(result.text||'').trim();
    if(repeatedPhrase(text))throw Error('Wiederholungsschleife erkannt. Bitte erneut sprechen oder Whisper Small ausprobieren');
    self.postMessage({id:m.id,type:'result',text,model:m.model});
  }catch(e){self.postMessage({id:m.id,type:'error',text:String(e?.message||e).slice(0,200)});}
  finally{busy=false;}
};
