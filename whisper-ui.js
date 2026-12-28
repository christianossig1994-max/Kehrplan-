const whisperLabels={base:'Whisper Base',small:'Whisper Small'};
let whisperMode='chrome',whisperWorker=null,whisperJob=null,whisperSeq=0,whisperSession=null,whisperReady=null;
try{const m=localStorage.getItem('kehrplan-voice-mode');if(m==='base'||m==='small')whisperMode=m;}catch(e){}
function whisperSettingsInit(){
  $('voiceMode').value=whisperMode;
  $('whisperModelControls').hidden=whisperMode==='chrome';
  if(whisperMode!=='chrome')$('whisperSettingsStatus').textContent=whisperLabels[whisperMode]+' ausgewählt. Bei der ersten Nutzung mit WLAN laden.';
}
function setWhisperMode(mode){
  if(!['chrome','base','small'].includes(mode))return;
  if(mode!==whisperMode){cancelWhisperCapture();stopWhisperWorker('Sprachmodell gewechselt');}
  whisperMode=mode;try{localStorage.setItem('kehrplan-voice-mode',mode)}catch(e){}
  whisperSettingsInit();
}
function whisperStatus(text){
  $('whisperSettingsStatus').textContent=text;
  if(whisperSession&&$('voiceDialog').open)$('voiceStatus').textContent=text;
}
function whisperControls(){
  $('whisperLoad').disabled=!!whisperJob;
  $('whisperAbortLoad').hidden=!whisperJob;
}
function stopWhisperWorker(reason='Abgebrochen'){
  const job=whisperJob;whisperJob=null;whisperReady=null;
  if(whisperWorker){whisperWorker.terminate();whisperWorker=null;}
  if(job){clearTimeout(job.timeout);job.reject(new Error(reason));}
  whisperControls();
}
function whisperTask(action,model,audio){
  if(whisperJob)return Promise.reject(new Error('Whisper lädt bereits. Bitte warten oder den Vorgang abbrechen.'));
  if(!whisperWorker){
    try{whisperWorker=new Worker('./whisper-worker.js',{type:'module'});}catch(e){return Promise.reject(new Error('Lokaler KI-Worker kann nicht gestartet werden.'));}
    whisperWorker.onmessage=({data:m})=>{
      const job=whisperJob;if(!job||job.id!==m.id)return;
      if(m.type==='status'){whisperStatus(m.text);return;}
      whisperJob=null;clearTimeout(job.timeout);whisperControls();
      if(m.type==='error'){whisperReady=null;job.reject(new Error(m.text));return;}
      whisperReady=m.model;job.resolve(m);
    };
    whisperWorker.onerror=()=>stopWhisperWorker('Whisper konnte nicht geladen werden. Internet, Speicher und Browser prüfen.');
    whisperWorker.onmessageerror=()=>stopWhisperWorker('Whisper-Daten konnten nicht gelesen werden.');
  }
  return new Promise((resolve,reject)=>{
    const id=++whisperSeq;
    whisperJob={id,resolve,reject,timeout:setTimeout(()=>stopWhisperWorker('Whisper hat zu lange benötigt.'),480000)};
    whisperControls();
    try{const msg={id,action,model};if(audio)msg.audio=audio;whisperWorker.postMessage(msg,audio?[audio.buffer]:[]);}
    catch(e){stopWhisperWorker('Whisper konnte nicht gestartet werden.');}
  });
}
async function preloadWhisper(){
  const model=whisperMode;if(model==='chrome'||whisperJob)return;
  whisperStatus('Whisper wird vorbereitet. Beim ersten Mal bitte WLAN verwenden.');
  try{await whisperTask('load',model);if(whisperMode===model)whisperStatus(whisperLabels[model]+' ist bereit. Du kannst jetzt sprechen.');}
  catch(e){if(whisperMode===model)whisperStatus('Nicht bereit: '+e.message);}
}
function releaseWhisperMic(s){
  if(s.timer){clearInterval(s.timer);s.timer=null;}
  if(s.stream){for(const track of s.stream.getTracks())track.stop();s.stream=null;}
  if(s.monitor){try{s.monitor.close().catch(()=>{});}catch(e){}s.monitor=null;}
}
function cancelWhisperCapture(){
  const s=whisperSession;if(!s)return;whisperSession=null;
  if(s.recorder&&s.recorder.state!=='inactive'){try{s.recorder.stop();}catch(e){}}
  releaseWhisperMic(s);
  if(s.state==='processing'&&whisperJob)stopWhisperWorker('Aufnahme abgebrochen');
  s.chunks=[];voiceFinishLabel('Fertig / Prüfen',false);
}
function voiceFinishLabel(text,disabled){const b=$('voiceFinish');b.textContent=text;b.disabled=disabled;}
function showWhisperError(s,e){
  if(whisperSession!==s)return;
  whisperSession=null;releaseWhisperMic(s);s.chunks=[];
  $('listen').disabled=false;voiceFinishLabel('Fertig / Prüfen',false);
  $('voiceStatus').textContent='Whisper: '+String(e?.message||e)+'. Du kannst erneut sprechen oder Chrome wählen.';
}
async function startWhisper(){
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){$('voiceStatus').textContent='Lokale Aufnahme wird auf diesem Gerät nicht unterstützt. Chrome oder Tastatur verwenden.';return;}
  if(whisperJob){$('voiceStatus').textContent='Whisper-Modell wird noch geladen. Bitte warte oder nutze Chrome.';return;}
  const s={model:whisperMode,state:'requesting',chunks:[],heard:false,started:0,last:0};whisperSession=s;
  $('voiceText').value='';$('listen').disabled=true;voiceFinishLabel('Aufnahmeanfrage …',true);
  $('voiceStatus').textContent='Mikrofon wird geöffnet – '+whisperLabels[s.model]+' (lokal)';
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
    if(whisperSession!==s||!$('voiceDialog').open){for(const t of stream.getTracks())t.stop();return;}
    s.stream=stream;
    const types=['audio/webm;codecs=opus','audio/webm','audio/mp4'];
    const mime=types.find(x=>MediaRecorder.isTypeSupported?.(x));
    s.recorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);
    s.recorder.ondataavailable=e=>{if(whisperSession===s&&e.data.size)s.chunks.push(e.data);};
    s.recorder.onerror=e=>showWhisperError(s,e.error||'Aufnahmefehler');
    s.recorder.onstop=()=>processWhisperRecording(s);
    s.recorder.start(250);s.started=Date.now();s.last=s.started;s.state='recording';
    voiceFinishLabel('Aufnahme beenden',false);
    $('voiceStatus').textContent='🎙 Whisper nimmt lokal auf. Sprich einfach normal.';
    // Optional silence detection; manual stopping always works even if
    // audio monitoring is unavailable or the room is noisy.
    try{
      const AC=window.AudioContext||window.webkitAudioContext;
      if(AC){const ac=s.monitor=new AC();const analyser=ac.createAnalyser();analyser.fftSize=1024;ac.createMediaStreamSource(stream).connect(analyser);s.analyser=analyser;s.samples=new Float32Array(analyser.fftSize);ac.resume().catch(()=>{});}
    }catch(e){}
    s.timer=setInterval(()=>{
      if(whisperSession!==s||s.state!=='recording')return;
      let now=Date.now();
      if(s.analyser&&s.monitor?.state==='running'){
        s.analyser.getFloatTimeDomainData(s.samples);
        let sum=0;for(const x of s.samples)sum+=x*x;
        if(Math.sqrt(sum/s.samples.length)>0.015){s.heard=true;s.last=now;}
      }
      if(now-s.started>=45000||(s.heard&&now-s.last>=5000))stopWhisperRecording(s);
    },250);
  }catch(e){showWhisperError(s,e);}
}
function stopWhisperRecording(s){
  if(whisperSession!==s||s.state!=='recording')return;
  s.state='decoding';clearInterval(s.timer);s.timer=null;
  voiceFinishLabel('Aufnahme wird verarbeitet …',true);
  try{s.recorder.stop();}catch(e){showWhisperError(s,e);}
  releaseWhisperMic(s);
}
async function whisperDecode(blob){
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)throw Error('Audio-Decodierung wird nicht unterstützt');
  let ac;try{try{ac=new AC({sampleRate:16000});}catch(e){ac=new AC();}
    const buffer=await ac.decodeAudioData(await blob.arrayBuffer());
    if(buffer.sampleRate===16000&&buffer.numberOfChannels===1)return new Float32Array(buffer.getChannelData(0));
    const OC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    if(!OC)throw Error('Audio-Konvertierung wird nicht unterstützt');
    const offline=new OC(1,Math.max(1,Math.ceil(buffer.duration*16000)),16000),src=offline.createBufferSource();
    src.buffer=buffer;src.connect(offline.destination);src.start();const rendered=await offline.startRendering();return new Float32Array(rendered.getChannelData(0));
  }finally{if(ac)try{await ac.close();}catch(e){}}
}
async function processWhisperRecording(s){
  if(whisperSession!==s)return;
  releaseWhisperMic(s);
  try{
    const blob=new Blob(s.chunks,{type:s.recorder.mimeType||'audio/webm'});s.chunks=[];
    if(!blob.size)throw Error('Keine Aufnahme vorhanden');
    const pcm=await whisperDecode(blob);
    if(whisperSession!==s)return;
    if(pcm.length<1600)throw Error('Aufnahme ist zu kurz');
    // Silence check avoids decoding an empty room into invented words.
    let peak=0;for(let i=0;i<pcm.length;i++)peak=Math.max(peak,Math.abs(pcm[i]));
    if(peak<0.003)throw Error('Keine Sprache hörbar');
    s.state='processing';whisperStatus('Lokale Auswertung läuft – beim ersten Mal kann der Download länger dauern.');
    const result=await whisperTask('transcribe',s.model,pcm);
    if(whisperSession!==s)return;
    whisperSession=null;$('listen').disabled=false;voiceFinishLabel('Text übernehmen',false);
    $('voiceText').value=result.text||'';
    $('voiceStatus').textContent=result.text?'Whisper-Text prüfen und übernehmen (Wiederholungsschutz aktiv).':'Keine Sprache erkannt. Bitte erneut versuchen.';
    $('whisperSettingsStatus').textContent=whisperLabels[s.model]+' ist bereit.';
  }catch(e){showWhisperError(s,e);}
}

