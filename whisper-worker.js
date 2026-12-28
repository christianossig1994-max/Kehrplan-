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
let busy=false;
self.onmessage=async({data:m})=>{
  if(busy){self.postMessage({id:m.id,type:'error',text:'Whisper ist bereits beschäftigt.'});return;}
  busy=true;
  try{
    const pipe=await getPipeline(m.model,m.id);
    if(m.action==='load'){self.postMessage({id:m.id,type:'ready',model:m.model});return;}
    if(m.action!=='transcribe'||!(m.audio instanceof Float32Array)||!m.audio.length)throw Error('Keine gültige Aufnahme');
    self.postMessage({id:m.id,type:'status',text:'Whisper hört deine Aufnahme lokal ab …'});
    const result=await pipe(m.audio,{language:'german',task:'transcribe',return_timestamps:false,chunk_length_s:25,stride_length_s:4});
    self.postMessage({id:m.id,type:'result',text:String(result.text||'').trim(),model:m.model});
  }catch(e){self.postMessage({id:m.id,type:'error',text:String(e?.message||e).slice(0,200)});}
  finally{busy=false;}
};
