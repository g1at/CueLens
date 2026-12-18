'use strict';
const speech=new Prosody();
let context=null,meter=null,audioNode=null,mic=null,tempCapture=null,pcm=null,audioHint='准备音轨',audioId=0,audioAt=0;
function armAudio(){
  try{
    if(!context){
      try{context=new AudioContext({latencyHint:'interactive',sampleRate:16000})}
      catch{context=new AudioContext({latencyHint:'interactive'})}
    }
    if(context.state==='suspended')context.resume().catch(()=>{});
    return true;
  }catch{audioHint='设备音频不可用';return false}
}
function audioUI(){
  const camera=sourceType==='camera';
  const label=endedCam?'声音已停止':camera&&!mic?'开启麦克风':meter&&context?.state==='suspended'?'启用声音分析':audioHint;
  $('audioLabel').textContent=label;
  $('audioAction').disabled=!sessionReady||endedCam||(!camera&&(!meter||context?.state==='running'));
  $('audioAction').title=camera?(mic?'点击关闭麦克风':'仅在点击后申请麦克风权限'):'分析与扬声器音量分开控制';
  $('audioAction').classList.toggle('listen',!!mic);
  $('tutorial').hidden=sourceType!=='demo';
}
function dropSound(){
  audioId++;
  resetStudy(sessionReady);
  if(audioNode)audioNode.disconnect();
  if(meter)meter.disconnect();
  if(mic)mic.getTracks().forEach(k=>k.stop());
  if(tempCapture)tempCapture.getTracks().forEach(k=>k.stop());
  tempCapture=null;mic=null;audioNode=null;meter=null;pcm=null;
  speech.reset();audioAt=0;audioHint='未接入音轨';
  if(context?.state==='running')context.suspend().catch(()=>{});
  audioUI();
  if(sessionReady)paintStudy(row,video.currentTime);
}
function wireSound(tracks,from){
  if(!tracks.length||!armAudio())return false;
  try{
    audioNode=context.createMediaStreamSource(new MediaStream(tracks));
    meter=context.createAnalyser();
    meter.fftSize=context.sampleRate>64000?32768:context.sampleRate>24000?16384:8192;
    meter.smoothingTimeConstant=0;
    pcm=new Float32Array(meter.fftSize);
    audioNode.connect(meter);
    context.onstatechange=audioUI;
    audioHint=from;audioUI();
    return true;
  }catch{audioHint='音轨不可读';audioUI();return false}
}
function micConstraints(){return {autoGainControl:false,echoCancellation:true,noiseSuppression:true}}
function startMic(incoming){
  const id=audioId;
  resetStudy(true);
  mic=incoming;
  if(!wireSound(mic.getAudioTracks(),'麦克风已开')){dropSound();toast('麦克风信号无法处理');return}
  mic.getAudioTracks()[0].onended=()=>{if(id===audioId)dropSound()};
  audioUI();
}
function connectSound(){
  if(isLive()){
    if(sourceType==='camera'&&stream.getAudioTracks().length)startMic(new MediaStream(stream.getAudioTracks()));
    if(sourceType==='window'){
      const tracks=stream.getAudioTracks().filter(k=>k.readyState==='live');
      if(!wireSound(tracks,'共享音频'))audioHint='未共享音频';
      else{
        const id=audioId;
        for(const track of tracks)track.addEventListener('ended',()=>{
          if(id!==audioId||tracks.some(k=>k.readyState==='live'))return;
          dropSound();audioHint='共享音频已停止';audioUI();
        });
      }
    }
    audioUI();return;
  }
  try{
    tempCapture=video.captureStream();
    const id=audioId;
    function check(){
      if(id!==audioId||!tempCapture)return;
      const tracks=tempCapture.getAudioTracks().filter(k=>k.readyState==='live');
      if(meter&&audioNode?.mediaStream.getAudioTracks()[0]===tracks[0])return;
      audioNode?.disconnect();meter?.disconnect();audioNode=null;meter=null;speech.reset();resetStudy(true);
      if(tracks.length)wireSound(tracks,sourceType==='demo'?'合成测试音':'视频原声');
      else audioHint='无音轨';
      audioUI();
    }
    tempCapture.onaddtrack=check;
    tempCapture.onremovetrack=()=>{if(!video.ended&&!video.paused)check()};
    check();
  }catch{audioHint='当前浏览器不支持音轨分析';audioUI()}
}
async function audioAction(){
  if(!sessionReady||endedCam)return;
  if(!armAudio())return;
  if(sourceType!=='camera'){audioUI();return}
  if(mic){dropSound();return}
  const id=++audioId;
  try{
    const incoming=await navigator.mediaDevices.getUserMedia({audio:micConstraints(),video:false});
    if(id!==audioId||!sessionReady||endedCam||sourceType!=='camera'){incoming.getTracks().forEach(t=>t.stop());return}
    startMic(incoming);
  }catch{if(id===audioId)toast('未获得麦克风输入，画面分析仍在运行。')}
}
function sampleSound(now){
  if(!meter||context.state!=='running'||now-audioAt<30||video.paused||video.seeking||!sessionReady||video.readyState<2)return;
  audioAt=now;
  meter.getFloatTimeDomainData(pcm);
  const a=analyzeWave(pcm,context.sampleRate);
  speech.update(video.currentTime,a);
  if(sourceType!=='demo'&&video.playbackRate===1)studyVoice.observe(video.currentTime,pcm,context.sampleRate,context.currentTime,a);
}
