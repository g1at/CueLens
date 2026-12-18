'use strict';
const video=$('video');
let sourceType='demo',sourceName='示例视频',blobURL=null,stream=null,endedCam=false,mirrored=false,layer=1;
let seq=0,token=0,request=0,faceEngine=null,poseEngine=null,poseFrame=null,geometry=null;
let cameraId='',mirrorCam=true,autoReset=true,level='normal',showPose=true;
let tracker=new Tracker(updateEvents),lastTime=0,row=null,forceFrame=false,sessionReady=false;
let preparing=true,frames=[],raf=0,updateAt=-1,lastVideo=-1,toastTimer,localDemo;
let pendingFrame=null,frameCallback=0,waitForPose=null;
const syncView=$('sync').getContext('bitmaprenderer');
function isLive(type=sourceType){return type==='camera'||type==='window'}
function canSeek(){return !isLive()&&Number.isFinite(video.duration)&&video.duration>0}
function updateEvents(){renderEvents();drawMarks()}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3300)}
function message(title,body='',failure=false){
  $('notice').hidden=!title;$('noticeTitle').textContent=title;$('noticeBody').textContent=body;
  $('notice').querySelector('.loader').hidden=failure;$('retry').hidden=!failure;
}
function setLayer(n){layer=n;$('showlabel').textContent=['隐藏','轮廓','网格'][n];$('sync').hidden=!analysisRegion&&(!n||!geometry);drawTracks()}
function setMirror(flag){mirrored=flag;video.classList.toggle('flipped',flag);$('sync').classList.toggle('flipped',flag);$('mirror').style.color=flag?'var(--mint)':'';drawTracks()}
function displayTime(){
  const t=endedCam?lastTime:(video.currentTime||0);
  $('time').textContent=fmt(t);
  if(canSeek()){
    $('seek').max=video.duration;
    if(!scrubbing)$('seek').value=t;
    $('seek').style.setProperty('--done',clamp(100*t/video.duration,0,100)+'%');
    $('duration').textContent=fmt(Math.round(video.duration));
  }else $('duration').textContent='--:--';
}
function buttons(){
  const live=isLive(),run=sourceType==='camera'&&!endedCam,sharing=sourceType==='window'&&!endedCam;
  $('share').hidden=!navigator.mediaDevices?.getDisplayMedia;
  $('shareText').textContent=sharing?'停止共享':'窗口视频';
  $('share').firstElementChild.innerHTML=svg(sharing?'stop':'display');
  $('share').classList.toggle('stop',sharing);
  $('camText').textContent=run?'停止摄像头':'仅摄像头';
  $('cameraAV').hidden=!!run;
  $('camera').firstElementChild.innerHTML=svg(run?'stop':'camera');
  $('camera').classList.toggle('stop',run);
  $('example').hidden=sourceType==='demo'&&sessionReady;
  $('source').textContent=sourceName;$('source').title=sourceName;
  $('source').previousElementSibling.innerHTML=svg(live?sourceType==='window'?'display':'camera':'film');
  $('res').textContent=sessionReady&&video.videoWidth?video.videoWidth+' × '+video.videoHeight:'';
  $('framing').hidden=sourceType!=='file'||!sessionReady;
  $('framing').classList.toggle('active',!!analysisRegion);
  $('frameLabel').textContent=analysisRegion?'已取景':'取景';
  for(const id of ['toggle','rail','duration','sound','speed'])$(id).hidden=live;
  $('mirror').hidden=!run;$('liveHint').hidden=!live;
  $('liveHint').textContent=run||sharing?'仅预览 · 未录制':'已停止采集';
  $('toggle').disabled=!sessionReady;
  $('toggle').innerHTML=icon(video.ended?'refresh':video.paused?'play':'pause');
  $('bigPlay').hidden=!sessionReady||!video.paused||live||!$('notice').hidden;
  $('bigPlay').innerHTML=icon(video.ended?'refresh':'play');
  $('speed').textContent=video.playbackRate+'×';
  $('sound').disabled=live;
  $('sound').innerHTML=icon(video.muted?'mute':'sound');
  $('sound').title=sourceType==='demo'?'播放或关闭合成测试音 (M)':'切换声音 (M)';
  $('seek').disabled=!canSeek();
  $('export').disabled=!tracker.samples.size&&!tracker.events.length;
  $('mark').disabled=!sessionReady||endedCam;
  audioUI();
  $('calibrate').disabled=!sessionReady||endedCam||video.ended;
  $('share').disabled=$('import').disabled=$('camera').disabled=$('cameraAV').disabled=$('example').disabled=preparing;
  $('mode').textContent=endedCam?'已停止':!sessionReady?'准备中':video.ended?'播放结束':video.paused?'已暂停':row?.issue?'跟踪暂停':sharing?'窗口共享中':live?'摄像头预览':sourceType==='demo'?'示例分析':'分析中';
  $('dot').className=!sessionReady||video.paused?'':row?.issue?'warn':'on';
  if(!sessionReady||video.paused)$('fps').textContent='';
  displayTime();
}
function newSequence(){
  seq++;lastVideo=-1;forceFrame=true;
  speech.reset();sensors.breakStream();resetStudy();
  $('sync').hidden=true;pendingFrame=null;
  if(waitForPose){clearTimeout(waitForPose.timer);waitForPose.image.close();waitForPose=null;faceEngine.busy=false}
  poseFrame=null;geometry=null;frames=[];row=null;updateAt=-1;
  tracker.discontinuity();drawTracks();
}
function release(){
  endAdvisor();
  analysisRegion=null;$('screen').classList.remove('framed');
  sessionReady=false;
  dropSound();
  if(frameCallback)video.cancelVideoFrameCallback(frameCallback);
  frameCallback=0;pendingFrame=null;
  $('sync').hidden=true;
  if(syncView)syncView.transferFromImageBitmap(null);
  if(stream){for(const tr of stream.getTracks())tr.stop();stream=null}
  video.pause();video.srcObject=null;
  video.removeAttribute('src');video.load();
  if(blobURL){URL.revokeObjectURL(blobURL);blobURL=null}
}
function closeLive(note=sourceType==='window'?'窗口共享已停止':'摄像头已关闭'){
  if(!isLive()||endedCam)return;
  request++;endedCam=true;seq++;geometry=null;poseFrame=null;
  release();drawTracks();
  message(note,'本次读数和标记仍可导出。重新开启会开始新的记录。',true);
  $('retry').hidden=true;
  readouts(row,lastTime);buttons();plot(lastTime);
}
function position(t){
  if(!canSeek())return;
  video.pause();
  video.currentTime=clamp(t,0,Math.max(0,video.duration-.025));
  displayTime();buttons();
}
function waitVideo(n){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(new Error('视频载入超时')),17000);
    const check=()=>{if(n!==request||video.videoWidth>0&&video.readyState>=2)finish()};
    const fail=()=>finish(new Error('浏览器无法解码此视频'));
    function finish(error){
      clearTimeout(timer);video.removeEventListener('loadeddata',check);video.removeEventListener('error',fail);
      if(error)reject(error);else resolve();
    }
    video.addEventListener('loadeddata',check);video.addEventListener('error',fail);
    check();
  });
}
async function openSource(type,input,withMic=false){
  if(!faceEngine||preparing)return;
  const n=++request;
  const live=isLive(type);
  if(type==='window'){
    $('share').disabled=true;$('shareText').textContent='选择窗口…';
    try{
      input=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'window',frameRate:{ideal:24,max:30}},audio:true,
        monitorTypeSurfaces:'exclude',selfBrowserSurface:'exclude',systemAudio:'exclude',surfaceSwitching:'exclude'});
      if(n!==request){input.getTracks().forEach(tr=>tr.stop());return}
      if(input.getVideoTracks()[0].getSettings().displaySurface==='monitor'){
        input.getTracks().forEach(tr=>tr.stop());buttons();toast('请选择单个窗口或标签页。');return
      }
    }catch(e){
      if(n===request){buttons();toast(e.name==='NotAllowedError'?'已取消选择或浏览器未授权。':'无法共享窗口，请检查浏览器权限。')}
      return;
    }
  }else if(live){
    if(!navigator.mediaDevices?.getUserMedia){toast('此浏览器不支持摄像头，请用 Chrome 或 Edge 打开。');return}
    $('camera').disabled=$('cameraAV').disabled=true;$('camText').textContent='等待授权…';
    try{
      if(withMic)armAudio();
      input=await navigator.mediaDevices.getUserMedia({video:{...(cameraId?{deviceId:{exact:cameraId}}:{facingMode:'user'}),width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30}},audio:withMic?micConstraints():false});
      if(n!==request){input.getTracks().forEach(tr=>tr.stop());return}
    }catch(e){
      if(n!==request)return;
      buttons();
      if(withMic){toast('未能同时获取摄像头和麦克风。请检查设备权限，或选择“仅摄像头”。');return}
      toast(({NotAllowedError:'未获得摄像头权限，请允许浏览器访问后重试。',NotFoundError:'未找到摄像头，可导入本地视频。',NotReadableError:'摄像头不可用，可能被其他程序占用。',OverconstrainedError:'所选摄像头不可用，请重新选择。'})[e.name]||'摄像头启动失败，请检查系统设置。');
      return;
    }
  }else if(type==='file'){
    // Decode before discarding the previous session.
    const test=document.createElement('video'),url=URL.createObjectURL(input);
    test.muted=true;test.playsInline=true;test.preload='auto';
    const ok=await new Promise(resolve=>{
      const tid=setTimeout(()=>resolve(false),16000);
      test.onloadeddata=()=>{clearTimeout(tid);resolve(test.videoWidth>0)};
      test.onerror=()=>{clearTimeout(tid);resolve(false)};
      test.src=url;
    });
    test.removeAttribute('src');test.load();
    URL.revokeObjectURL(url);
    if(n!==request)return;
    if(!ok){toast('无法读取视频。请尝试 H.264 编码的 MP4 或 WebM。');return}
  }
  release();
  sourceType=type;endedCam=false;
  sourceName=type==='window'?'窗口视频':live?'实时摄像头':type==='demo'?'示例视频':input.name;
  tracker=new Tracker(updateEvents);tracker.level=level;tracker.autoReset=autoReset;sensors.reset();
  $('group').value=type==='demo'?'channels':'experiment';setLegend();
  $('filter').value='all';whole=null;lastTime=0;
  newSequence();
  setMirror(type==='camera'&&mirrorCam);message('正在打开画面','');buttons();updateEvents();readouts(null,0);plot(0);
  video.muted=true;video.playbackRate=1;
  try{
    if(live){
      stream=input;
      stream.getVideoTracks()[0].onended=()=>{if(stream===input)closeLive(type==='window'?'窗口共享已停止':'摄像头连接已断开')};
      video.srcObject=stream;
    }else if(type==='demo')video.src=localDemo;
    else {blobURL=URL.createObjectURL(input);video.src=blobURL}
    await waitVideo(n);
    if(n!==request)return;
    sessionReady=true;message('');forceFrame=true;buttons();drawMarks();connectSound();
    if(video.requestVideoFrameCallback)frameCallback=video.requestVideoFrameCallback(onFrame);
    try{await video.play()}catch(e){
      if(n!==request)return;
      if(live){closeLive('无法播放实时画面');return}
      toast('点击播放开始分析');
    }
    buttons();
  }catch(e){
    if(n!==request)return;
    release();message('未能打开画面',e.message,true);buttons();
  }
}
function processFace(d,skipPoseWait=false){
  if(!faceEngine){d.image.close();return}
  if(!skipPoseWait&&video.paused&&showPose&&poseEngine?.busy&&d.seq===seq&&sessionReady){
    waitForPose=d;
    d.timer=setTimeout(()=>{waitForPose=null;processFace(d,true)},200);
    return;
  }
  faceEngine.busy=false;
  if(d.seq!==seq||!sessionReady||endedCam||video.seeking){d.image.close();return}
  const now=performance.now(),t=d.t;
  const out=$('sync');
  if(out.width!==d.image.width||out.height!==d.image.height){out.width=d.image.width;out.height=d.image.height}
  if(syncView)syncView.transferFromImageBitmap(d.image);
  else {out.getContext('2d').drawImage(d.image,0,0);d.image.close()}
  out.hidden=!layer&&!analysisRegion;
  const p=showPose&&poseFrame&&Math.abs(t-poseFrame.t)<.45?poseFrame.p:null;
  // Frame interpolation helps landmark detection but cannot add detail.
  // In an explicit crop allow at most 25% magnification for the size test,
  // mark low native detail, and disable brief facial events on such rows.
  const {width,height}=faceEngine;
  const r=analysisRegion;
  let measurements=measure(d,p,Math.min(width,r?.w??width),Math.min(height,r?.h??height));
  if(r&&width>r.w&&measurements.issue==='人脸过小'){
    const scale=Math.min(1.25,width/r.w,height/r.h);
    measurements=measure(d,p,r.w*scale,r.h*scale);
    if(!measurements.issue)measurements.lowDetail=true;
  }
  const oldIssue=row?.issue;
  const cached=tracker.samples.get(Math.floor(t*10+.00001));
  if(video.paused&&cached&&Math.abs(cached.t-t)<.099&&tracker.anchor&&!measurements.issue&&!cached.issue&&!cached.calibrating){
    row=cached;
  }else{
    row=tracker.feed(t,measurements);
    if(measurements.lowDetail)row.lowDetail=true;
    sensors.feed(row,d,p,measurements,faceEngine.width/faceEngine.height,speech.read(t),tracker);
    observeStudy(row,t,d,measurements.shoulder?p:null,faceEngine.width/faceEngine.height);
    if(row.lowDetail&&row.studyModel)row.studyQuality='放大取景，原片细节有限';
  }
  tickAdvisor(row,t);
  geometry=measurements.issue?null:{f:d.f,p:measurements.shoulder?p:null};
  drawTracks();
  frames.push(now);while(frames.length&&frames[0]<now-1000)frames.shift();
  if($('export').disabled||oldIssue!==row.issue)buttons();
  if(!video.paused)$('fps').textContent=frames.length+' FPS';
  if(updateAt<0||now-updateAt>75||video.paused||oldIssue!==row.issue){
    updateAt=now;readouts(row,t);plot(t);
  }
}
function processPose(d){
  if(!poseEngine)return;
  poseEngine.busy=false;
  if(d.seq===seq&&sessionReady&&!endedCam&&showPose)poseFrame=d;
  if(waitForPose){const face=waitForPose;clearTimeout(face.timer);waitForPose=null;processFace(face,true)}
}
function failFace(msg){
  console.error('Face engine:',msg);
  release();seq++;faceEngine=null;buttons();message('无法启动面部跟踪','请用新版 Chrome 或 Edge 打开，并确认硬件加速和 WebGL 可用。',true);
  $('share').disabled=$('import').disabled=$('camera').disabled=$('cameraAV').disabled=$('example').disabled=true;
}
function failPose(msg){
  console.warn('Pose engine:',msg);
  poseEngine=null;poseFrame=null;toast('肩部模型不可用，面部分析可继续使用。');
}
function dispatch(engine,t,now,longest){
  engine.busy=true;engine.sent=now;
  const r=analysisRegion,w=r?.w||video.videoWidth,h=r?.h||video.videoHeight;
  const side=Math.max(w,h);
  const scale=Math.min(r?clamp(768/side,1,2):1,longest/side);
  const width=Math.round(w*scale),height=Math.round(h*scale);
  engine.width=width;engine.height=height;
  const data={t,stamp:Math.floor(now),seq,token:++token};
  const image=r?createImageBitmap(video,r.x,r.y,w,h,{resizeWidth:width,resizeHeight:height,resizeQuality:'medium'}):
    createImageBitmap(video,scale<1?{resizeWidth:width,resizeHeight:height,resizeQuality:'low'}:{});
  image.then(frame=>{
    if(data.seq!==seq||!sessionReady){frame.close();engine.busy=false;return}
    engine.worker.postMessage({...data,frame},[frame]);
  }).catch(e=>{engine.busy=false;if(data.seq===seq&&sessionReady){if(engine===faceEngine)failFace(e);else failPose(e)}});
}
function onFrame(now,info){
  if(!sessionReady)return;
  pendingFrame={t:isLive()?video.currentTime:info.mediaTime,now};
  frameCallback=video.requestVideoFrameCallback(onFrame);
  pump(now);
}
function animate(now){
  raf=requestAnimationFrame(animate);
  sampleSound(now);
  pump(now);
}
function pump(now){
  if(!sessionReady||video.seeking||video.readyState<2||!video.videoWidth||!faceEngine||scrubbing)return;
  if(video.requestVideoFrameCallback&&!pendingFrame&&!forceFrame)return;
  const t=video.paused?video.currentTime:(pendingFrame?.t??video.currentTime);
  if(!video.paused||forceFrame){
    displayTime();lastTime=Math.max(t,lastTime);
    if(!faceEngine.busy&&(forceFrame||t>lastVideo+.0001&&now-(faceEngine.sent||0)>29)){
      pendingFrame=null;
      if(showPose&&poseEngine&&!poseEngine.busy&&(forceFrame||now-(poseEngine.sent||0)>105))dispatch(poseEngine,t,now,640);
      dispatch(faceEngine,t,now,1280);
      lastVideo=t;forceFrame=false;
    }
  }
}
let scrubbing=false;
function toggle(){
  if(!sessionReady||isLive())return;
  if(video.paused){
    if(video.ended)video.currentTime=0;
    video.play().catch(e=>{if(e.name!=='AbortError')toast('无法开始播放')});
  }else video.pause();
}
function full(){
  if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
  else $('player').requestFullscreen().catch(()=>toast('浏览器未允许全屏模式'));
}
function mute(){if(!isLive()){armAudio();video.muted=!video.muted;buttons()}}
function choose(file){
  if(!file)return;
  if(!file.type.startsWith('video/')&&!/\.(mp4|mkv|mov|webm|m4v|avi|ogv)$/i.test(file.name)){toast('请拖入视频文件');return}
  confirmSource('file',file);
}
function confirmSource(type,input,withMic=false){
  if(type===sourceType&&isLive()&&!endedCam){closeLive();return}
  if((sourceType!=='demo'&&tracker.samples.size||tracker.events.some(e=>e.key==='mark'))){
    if(!window.confirm('更换视频来源会清空本次分析和标记。确定继续吗？'))return;
  }
  openSource(type,input,withMic);
}
function bind(){
  $('framing').onclick=framingDialog;
  $('advisorButton').onclick=advisorDialog;
  $('apiStop').onclick=()=>endAdvisor('已停用接口');
  $('audioAction').onclick=audioAction;
  $('methods').onclick=$('probabilityPanel').onclick=modelDialog;
  document.addEventListener('pointerdown',()=>{if(meter&&context?.state==='suspended')armAudio()},{passive:true});
  $('toggle').onclick=$('bigPlay').onclick=toggle;
  video.onclick=toggle;
  $('camera').onclick=()=>confirmSource('camera');
  $('cameraAV').onclick=()=>confirmSource('camera',null,true);
  $('share').onclick=()=>confirmSource('window');
  $('example').onclick=()=>confirmSource('demo');
  $('import').onclick=()=>$('file').click();
  $('file').onchange=e=>{choose(e.target.files[0]);e.target.value=''};
  $('full').onclick=full;$('show').onclick=()=>setLayer((layer+1)%3);
  $('mirror').onclick=()=>setMirror(mirrorCam=!mirrored);
  $('retry').onclick=()=>location.reload();
  $('sound').onclick=mute;
  $('speed').onclick=()=>{
    const speeds=[.5,.75,1,1.25,1.5,2];
    video.playbackRate=speeds[(speeds.indexOf(video.playbackRate)+1)%speeds.length];resetStudy();buttons();
    if(video.playbackRate!==1)toast('变速影响声音特征，恢复到 1× 后继续预测');
    readouts(row,video.currentTime);
  };
  $('seek').oninput=e=>{
    if(!canSeek())return;
    scrubbing=true;video.pause();video.currentTime=Number(e.target.value);displayTime();
  };
  $('seek').onchange=()=>{scrubbing=false;forceFrame=true;buttons()};
  $('seek').onblur=()=>{scrubbing=false;forceFrame=true};
  $('rail').onclick=e=>{
    if(e.target===$('seek')||!canSeek())return;
    const r=$('rail').getBoundingClientRect();
    position(video.duration*(e.clientX-r.left)/r.width);
  };
  $('calibrate').onclick=()=>{
    const t=video.currentTime;
    tracker.reset();sensors.reset();tracker.add(t,'reset','手动重新校准');newSequence();
    toast(video.paused?'继续播放以采集参考姿态':'请保持自然姿态约 3.5 秒');
  };
  $('group').onchange=$('window').onchange=()=>{setLegend();whole=null;plot(endedCam?lastTime:video.currentTime)};
  $('graph').onpointermove=e=>{pointer=e.offsetX;plot(endedCam?lastTime:video.currentTime)};
  $('graph').onpointerleave=()=>{pointer=null;plot(endedCam?lastTime:video.currentTime)};
  $('graph').onclick=e=>{if(chartMap&&canSeek())position(chartMap(e.offsetX))};
  $('filter').onchange=renderEvents;
  $('events').onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const item=tracker.events.find(v=>v.id===Number(b.dataset.edit||b.dataset.event));
    if(item){if(b.dataset.edit)markDialog(item);else position(item.t)}
  };
  $('mark').onclick=()=>markDialog();
  $('settings').onclick=settingsDialog;
  $('help').onclick=()=>modal('使用说明',$('guide').innerHTML);
  $('credit').onclick=()=>modal('素材与模型',$('credits').innerHTML);
  $('export').onclick=exportDialog;
  $('close').onclick=()=>$('dialog').close();
  $('dialog').onclick=e=>{if(e.target===$('dialog')){
    const r=e.target.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('close').click();
  }};
  document.addEventListener('keydown',e=>{
    if($('dialog').open||e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.target!==$('seek')&&['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
    if(e.code==='Space'){e.preventDefault();toggle()}
    if(e.code==='KeyF')full();
    if(e.code==='KeyM')mute();
    if(e.code==='KeyB'&&!$('mark').disabled)markDialog();
    if(e.code==='ArrowLeft'||e.code==='ArrowRight'){e.preventDefault();position(video.currentTime+(e.code==='ArrowLeft'?-5:5))}
  });
  const drop=document.querySelector('.drop');
  document.addEventListener('dragover',e=>{e.preventDefault();if(e.dataTransfer.types.includes('Files'))drop.hidden=false});
  document.addEventListener('dragleave',e=>{if(!e.relatedTarget)drop.hidden=true});
  document.addEventListener('drop',e=>{e.preventDefault();drop.hidden=true;if(!$('dialog').open)choose(e.dataTransfer.files[0])});
  video.onseeking=()=>{if(sessionReady){newSequence();readouts(null,video.currentTime);plot(video.currentTime)}};
  video.onseeked=()=>{forceFrame=true;buttons()};
  let replaySound=false;
  video.onended=()=>{if(!isLive())replaySound=true;buttons();if(sessionReady){forceFrame=true;plot(video.currentTime)}};
  video.onplay=video.onpause=()=>{
    buttons();
    if(!sessionReady)return;
    forceFrame=true;plot(video.currentTime);
  };
  video.onplaying=()=>{
    if(!sessionReady||isLive()||!replaySound)return;
    replaySound=false;
    const id=audioId;
    setTimeout(()=>{if(sessionReady&&id===audioId&&!isLive()){dropSound();connectSound()}},125);
  };
  video.onemptied=()=>{replaySound=false};
  video.onerror=()=>{if(sessionReady&&video.error){
    if(isLive()){closeLive('视频连接中断');return}
    sessionReady=false;dropSound();message('视频解码中断','请使用 H.264 编码的 MP4 视频或 WebM。',true);buttons();
  }};
  new ResizeObserver(()=>{drawTracks();plot(endedCam?lastTime:video.currentTime);readouts(row,endedCam?lastTime:video.currentTime)}).observe($('player'));
  window.addEventListener('pagehide',()=>{endAdvisor();if(stream)closeLive()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelAdvisor()});
}
async function main(){
  bind();buttons();setLegend();renderEvents();plot(0);readouts(null,0);
  try{
    if(!window.DecompressionStream||!window.Worker||!window.createImageBitmap||!window.WebAssembly)throw Error('当前浏览器缺少必要的离线运行组件');
    const [face,pose,demo]=await Promise.all([
      loadWorker('face',processFace,failFace),
      loadWorker('pose',processPose,failPose).catch(e=>{failPose(e);return null}),
      unpack('demo','video/mp4')
    ]);
    faceEngine=face;poseEngine=pose;localDemo=demo;preparing=false;
    raf=requestAnimationFrame(animate);await openSource('demo');
  }catch(e){failFace(e)}
}
main();
