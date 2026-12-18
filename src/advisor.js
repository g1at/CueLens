'use strict';
// A single page can run unconnected. Only the local companion injects this
// one-session public configuration. The browser never receives an API key.
const bridgeInfo=(()=>{
  const tag=document.querySelector('meta[name="gw-bridge"]');
  if(!tag||location.protocol!=='http:'||location.hostname!=='127.0.0.1')return null;
  return JSON.parse(decodeURIComponent(tag.content));
})();
const review={compare:false,mode:null,pending:null,revision:0,prevChoice:null,lastKey:null,count:0,last:-Infinity,displayed:null,errors:0};
function drawCompare(r){
  const m=trained[r?.studyModel];
  const valid=!!m&&video.playbackRate===1&&!endedCam&&!r?.issue&&finite(r?.experimentProbability)&&
    (showPose||!KEY_SHOULDERS.has(r.studyModel))&&(!isLive()||!KEY_SOUND.has(r.studyModel)||meter&&context?.state==='running');
  $('oldReading').textContent=(valid&&m.engine==='linear'?'✓ ':'')+'旧版回归　'+(valid?pct(r.oldProbability):'—');
  $('newReading').textContent=(valid&&m.engine!=='linear'?'✓ ':'')+(valid?ENGINE_NAMES[m.challenger]:'候选模型')+'　'+(valid?pct(r.challengerProbability):'—');
}
function showAdvisor(){
  const service=review.mode?.service;
  $('sideScores').hidden=!review.compare;
  $('apiReview').hidden=!service;
  $('advisorStrip').hidden=!review.compare&&!service;
  $('privacyText').textContent=service?(service.protocol==='local'?'本机复算':'接口已启用'):'本机离线';
  $('advisorButton').classList.toggle('on',!!service);
  if(service)$('apiTag').textContent=service.name+' · '+review.mode.model;
  if(review.compare)drawCompare(row);
}
function cancelAdvisor(message='等待有效的单人窗口'){
  review.revision++;review.pending?.abort();review.pending=null;review.lastKey=null;
  review.displayed=null;
  if(review.compare)drawCompare(null);
  if(review.mode){
    $('apiStamp').textContent='';
    $('apiResult').textContent=message;
  }
}
function endAdvisor(message){
  cancelAdvisor();
  const wasOn=!!review.mode;
  review.mode=null;
  $('apiResult').textContent='';$('apiStamp').textContent='';$('apiTag').textContent='';
  showAdvisor();
  if(wasOn&&message)toast(message);
}
function advisorDialog(){
  const current=review.mode||review.prevChoice;
  const locked=sourceType==='demo'||!sessionReady||endedCam;
  modal('模型接口与对照','<div class="guide advisorSettings">'+
    '<label class="setting"><span>同屏比较新旧模型<small>勾号标记当前采用的读数。主面板始终使用本机优选模型。</small></span><input id="compareLive" type="checkbox"></label>'+
    '<p>本地自动选择已开启。点击“模型验证”可核对测试结果。</p>'+
    (bridgeInfo?
    '<h3>本次视频的可选接口</h3><label>模型服务<select id="providerPick"></select></label>'+
    '<p id="providerNote"></p><div id="serviceOptions">'+
    '<label>模型名称<input id="apiModel" maxlength="128" spellcheck="false" autocomplete="off"></label>'+
    '<div class="apiGrid"><label>调用间隔<select id="apiGap"><option value="3">3 秒</option><option value="5">5 秒</option><option value="10">10 秒</option><option value="20">20 秒</option></select></label>'+
    '<label>最多调用<select id="apiLimit"><option value="1">1 次</option><option value="5">5 次</option><option value="20">20 次</option><option value="60">60 次</option></select></label></div>'+
    '<p id="providerScope"></p><label class="optin"><input type="checkbox" id="apiConsent"><span id="apiTerms"></span></label></div>'+
    '<p id="apiError" role="alert"></p>':
    '<div class="callout"><b>单文件离线模式</b><br>使用外部模型时，请在交付目录双击“launch.cmd”，从打开的本机页面导入视频，再点“模型接口”。</div>'+
    '<p>支持 OpenAI、兼容 Chat Completions 的服务及自定义 JSON 分类器。服务地址在项目目录的 providers.json 中配置。密钥仅由本机服务读取。也可以不填密钥，先试本机接口自检。</p>')+
    '<div class="dialogActions">'+(review.mode?'<button id="apiEnd" class="danger">停用接口</button>':'')+'<button class="plain" id="apiCancel">取消</button><button class="primary" id="apiSave">应用</button></div></div>');
  $('compareLive').checked=review.compare;
  $('apiCancel').onclick=()=>$('dialog').close();
  if($('apiEnd'))$('apiEnd').onclick=()=>{endAdvisor('已停用接口');$('dialog').close()};
  const lookup=()=>bridgeInfo?.services.find(s=>s.id===$('providerPick')?.value);
  if(bridgeInfo){
    const pick=$('providerPick');
    pick.add(new Option('关闭 · 仅本机分析',''));
    for(const s of bridgeInfo.services)pick.add(new Option(s.name,s.id));
    pick.value=review.mode?.service.id||'';
    $('apiGap').value=String(current?.gap||5);
    $('apiLimit').value=String(current?.limit||5);
    pick.onchange=()=>{
      const s=lookup();
      $('apiError').textContent='';$('serviceOptions').hidden=!s;
      $('apiConsent').checked=false;
      $('apiSave').textContent=s?'启用接口':'应用';
      $('providerNote').textContent=s?s.host+(s.ready?'':' · 服务端未设置 '+s.env):'不发送任何特征。';
      if(!s)return;
      const local=s.protocol==='local',independent=s.protocol==='features';
      $('apiModel').value=s.id===current?.service.id?current.model:s.model;
      $('apiModel').disabled=local;
      $('providerScope').textContent=locked?'请先导入自己的视频或选择实时来源。内置讲解示例不调用接口。':
        local?'本机接口复算旧模型，验证请求和结果链路。不需要密钥或互联网。':
        (independent?'发送特征和读数，独立分类器返回实验标签概率。':'发送特征、读数及本机实验分档供模型复核。它只能解释本机读数，不能作为第二份独立证据。')+
        '不发送音视频、原始坐标、文件名或备注。数值仍可能涉及个人隐私，服务商可能保留数据并计费。';
      $('apiTerms').textContent=local?'允许本次视频使用本机接口':'已获同意，允许将本次视频的数值发送至 '+s.host;
      $('apiConsent').disabled=locked||!s.ready;
    };
    pick.onchange();
  }
  $('apiSave').onclick=()=>{
    const s=lookup();
    if(s){
      const model=$('apiModel').value.trim();
      if(!/^[A-Za-z0-9][A-Za-z0-9_./:-]{0,127}$/.test(model)){$('apiError').textContent='请输入有效的模型标识';return}
      if(locked||!s.ready||!$('apiConsent').checked){$('apiError').textContent=locked?'请先选择要分析的视频。':s.ready?'请先确认发送范围。':'请在启动服务时配置 '+s.env;return}
      endAdvisor();
      review.mode={service:s,model,gap:Number($('apiGap').value),limit:Number($('apiLimit').value)};
      review.prevChoice=review.mode;review.count=0;review.errors=0;
      cancelAdvisor(video.paused?'继续播放后自动分析':'等待可用窗口');
    }else endAdvisor();
    review.compare=$('compareLive').checked;
    showAdvisor();
    $('dialog').close();
  };
}
function tickAdvisor(r,t){
  if(review.compare)drawCompare(r);
  const settings=review.mode;
  if(!settings)return;
  if(sourceType==='demo'||endedCam||!sessionReady||document.hidden)return;
  if(!r||r.issue||!r.studyModel||!finite(r.experimentProbability)||video.playbackRate!==1||
    (!showPose&&KEY_SHOULDERS.has(r.studyModel))||(isLive()&&KEY_SOUND.has(r.studyModel)&&(!meter||context?.state!=='running'))){
    if(review.lastKey||review.pending)cancelAdvisor();
    return;
  }
  if(review.lastKey&&review.lastKey!==r.studyModel)cancelAdvisor('正在切换输入信号');
  review.lastKey=r.studyModel;
  if(review.displayed!==null&&t-review.displayed>Math.max(12,settings.gap*2)){
    $('apiResult').textContent=review.count>=settings.limit?'本次调用已完成，可重新启用':'等待下次复核';
    review.displayed=null;
  }
  if(video.paused||video.seeking||review.pending||review.count>=settings.limit||!statusModel.vector||
     r.studyAt!==statusModel.previous?.studyAt||r.studyModel!==statusModel.previous?.studyModel||
     performance.now()-review.last<settings.gap*1000)return;
  const signals={};
  for(const k of ['faceMove','gaze','bodyMove','arm','pitchHz','pitchDelta','toneSlope','volume','quiet']){
    if(finite(r[k]))signals[k]=Number(r[k].toFixed(3));
  }
  const features=Object.fromEntries(Object.entries(statusModel.vector).map(([k,v])=>[k,Number(v.toFixed(7))]));
  const data={kind:r.studyModel,local:r.experimentProbability,seconds:r.studySeconds,features,signals};
  requestAdvisor(settings,r.studyAt,data);
}
async function requestAdvisor(settings,at,data){
  const revision=review.revision,frameKey=seq;
  const controller=review.pending=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),14000);
  const valid=()=>revision===review.revision&&frameKey===seq&&review.mode===settings&&review.pending===controller;
  review.last=performance.now();review.count++;
  const stamp=precise(at)+' · '+review.count+' / '+settings.limit;
  $('apiStamp').textContent=stamp;
  $('apiResult').textContent='正在复核当前窗口…';
  review.displayed=null;
  try{
    const response=await fetch('/api/review',{method:'POST',headers:{'Content-Type':'application/json','X-Guanwei':bridgeInfo.token},
      body:JSON.stringify({provider:settings.service.id,model:settings.model,data,consent:true}),signal:controller.signal,redirect:'error'});
    const v=await response.json();
    if(!valid())return;
    if(!response.ok)throw Error(v.error||'接口异常');
    if(Math.abs(video.currentTime-at)>13||document.hidden||row?.studyModel!==data.kind){cancelAdvisor('窗口已过期，等待下次复核');return}
    const caption=finite(v.probability)?'实验标签 '+pct(v.probability):
      ({closer_true:'偏向实验真实组',closer_false:'偏向实验虚假组',insufficient:'依据不足'})[v.class];
    if(!caption)throw Error('服务返回格式异常');
    review.errors=0;review.displayed=at;
    $('apiResult').textContent=caption+'　'+v.note;
    $('apiStamp').textContent=stamp+(review.count===settings.limit?' · 已完成':'');
  }catch(e){
    if(!valid())return;
    review.errors++;
    if(review.errors>=2)review.count=settings.limit;
    $('apiResult').textContent=(controller.signal.aborted?'请求超时':e.message)+'。本机分析继续。'+(review.count===settings.limit?'已停止调用。':'');
  }finally{
    clearTimeout(timeout);
    if(valid())review.pending=null;
  }
}
