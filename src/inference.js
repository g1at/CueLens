'use strict';
// The fitted parameters come from cross-participant evaluation, never from
// user gestures, hand-authored scores, randomness or model-generated labels.
const MODEL_NAMES={idAudio:'语音',idVisual:'面部 · 眼动 · 头肩',idFusion:'面部 · 眼动 · 头肩 + 语音',idFace:'面部 · 眼动',idFaceSpeech:'面部 · 眼动 + 语音',idFull:'面部 · 眼动 · 肩臂 + 语音',idMotion:'面部 · 眼动 · 肩臂',idArms:'头肩 · 手臂',idShoulders:'头肩'};
const pct=(x,n=1)=>Number.isFinite(x)?(100*x).toFixed(n)+'%':'—';
const ENGINE_NAMES={linear:'逻辑回归',dense:'分支神经网络',temporal:'时序神经网络',deep:'双网络组合',mixed:'神经网络与回归组合'};
function layerNN(x,w,b,activate=true){
  const out=b.slice();
  for(let i=0;i<x.length;i++){
    const a=x[i],row=w[i];
    for(let j=0;j<out.length;j++)out[j]+=a*row[j];
  }
  return activate?out.map(Math.tanh):out;
}
function neuralScore(nn,z,linear,series){
  const m=nn.tscale.length;
  let frames=null;
  if(nn.parts.some(p=>p.type==='temporal')){
    if(!series||series.length!==12||series.some(a=>a.length<m))return null;
    const x=series.map(a=>nn.tscale.map((s,j)=>Math.min(3,Math.max(-3,a[j]/s))));
    if(x.some(a=>a.some(v=>!Number.isFinite(v))))return null;
    frames=Array.from({length:10},(_,i)=>x[i].concat(x[i+1],x[i+2]));
  }
  let y=nn.bias+nn.linear*linear;
  for(const block of nn.parts){
    let total=0;
    for(const p of block.nets){
      const state=[];
      if(p.visual)state.push(...layerNN(z.slice(0,nn.v),p.visual,p.visualb));
      if(p.audio)state.push(...layerNN(z.slice(nn.v),p.audio,p.audiob));
      if(p.conv){
        const sum=p.convb.map(()=>0),square=sum.slice();
        for(const frame of frames){
          const h=layerNN(frame,p.conv,p.convb);
          for(let j=0;j<h.length;j++){sum[j]+=h[j];square[j]+=h[j]*h[j]}
        }
        state.push(...sum.map(v=>v*.1),...square.map(v=>v*.1));
      }
      const hidden=layerNN(layerNN(state,p.joint,p.jointb),p.hidden,p.hiddenb);
      total+=layerNN(hidden,p.out,p.outb,false)[0]+layerNN(z,p.skip,[0],false)[0];
    }
    y+=block.scale*total/block.nets.length;
  }
  return 1/(1+Math.exp(-y));
}
function evaluateClassifier(model,values,series){
  if(!model)return null;
  const normalized=[];
  let logit=model.bias,clipped=0,missing=0,sq=0;
  const channels=[{n:0,sq:0,clipped:0},{n:0,sq:0,clipped:0}];
  for(let j=0;j<model.keys.length;j++){
    const x=values[model.keys[j]];
    if(!Number.isFinite(x)){missing++;continue}
    const z=(x-model.mean[j])/model.sd[j];
    const lane=channels[/^c\d+s[135]$/.test(model.keys[j])?1:0];
    if(Math.abs(z)>3){clipped++;lane.clipped++}
    const y=Math.min(3,Math.max(-3,z));sq+=y*y;normalized.push(y);
    lane.n++;lane.sq+=y*y;
    logit+=model.weights[j]*y;
  }
  const n=model.keys.length,oldProb=1/(1+Math.exp(-logit));
  const altProb=!missing&&model.nn?neuralScore(model.nn,normalized,logit,series):null;
  const prob=model.engine&&model.engine!=='linear'?altProb:oldProb;
  const outside=channels.some(l=>l.n&&(l.clipped>l.n*.25||l.sq>l.n*2.1**2));
  return {prob,oldProb,altProb,clipped,missing,scale:Math.sqrt(sq/n),n,outside};
}
const KEY_SOUND=new Set(['idFull','idFusion','idFaceSpeech','idAudio']);
const KEY_SHOULDERS=new Set(['idFull','idFusion','idVisual','idMotion','idShoulders','idArms']);
const statusModel={last:-1,previous:null};
const scoreText=x=>x<.01?'<1%':x>.99?'>99%':pct(x,0);
function resetStudy(keepImage=false,keepVoice=false){
  if(!keepVoice)studyVoice.reset();
  if(!keepImage)studyImage.reset();
  statusModel.last=-1;statusModel.previous=null;statusModel.vector=null;
  if(typeof cancelAdvisor==='function')cancelAdvisor();
}
function selectPrediction(t,face,voice,catalog){
  const eyes=!!face?.vector&&face.eyes!==false,speech=!!voice?.vector,body=!!face?.body;
  const candidates=[
    eyes&&body&&face.arms&&speech&&'idFull',eyes&&body&&speech&&'idFusion',eyes&&speech&&'idFaceSpeech',speech&&'idAudio',
    eyes&&body&&face.arms&&'idMotion',eyes&&body&&'idVisual',eyes&&'idFace',
    body&&face.arms&&'idArms',body&&'idShoulders'
  ].filter(k=>k&&catalog[k]);
  if(!candidates.length){
    const soundHint=voice?.status||'等待清晰语音';
    const need=catalog.idFace?'请保持双眼清晰':catalog.idVisual||catalog.idShoulders?'请露出双肩':catalog.idArms||catalog.idMotion?'请露出肩肘和手腕':'';
    return {studyStatus:need?need+' · '+soundHint:soundHint};
  }
  const xx={...face?.vector,...voice?.vector};
  for(const key of candidates){
    const model=catalog[key];
    const y=evaluateClassifier(model,xx,face?.series);
    if(!y||!finite(y.prob)||y.missing||y.outside)continue;
    const bin=model.metrics.bins.find(b=>b.bin===Math.min(9,Math.floor(y.prob*10)));
    const hasVoice=KEY_SOUND.has(key),hasImage=key!=='idAudio';
    const seconds=Math.min(hasVoice?voice.seconds:Infinity,hasImage?face.seconds:Infinity);
    const quality=model.metrics.auc<.6?'区分接近随机':y.clipped>y.n*.12?'录制条件差异大':!bin||bin.n<30?'此区间样本少':
      key==='idAudio'?'仅声音参与预测':!hasVoice?'仅画面参与预测':'画面与声音同步';
    return {studyStatus:'已计算',studyModel:key,studyAt:t,studySeconds:seconds,studyEngine:model.engine,
      oldProbability:y.oldProb,challengerProbability:y.altProb,challengerEngine:model.challenger,
      experimentProbability:y.prob,probabilityPct:100*y.prob,studySupport:bin?.n??0,
      studyObserved:bin?.observed??null,studyQuality:quality};
  }
  return {studyStatus:'信号超出训练范围'};
}
function predictWindow(t){
  const voice=meter&&context?.state==='running'?studyVoice.at(t):{status:sourceType==='camera'?'开启麦克风可分析声音':audioHint};
  const face=studyImage.at(t);
  if(face&&!showPose)face.body=false;
  const result=selectPrediction(t,face,voice,trained);
  const keys=trained[result.studyModel]?.keys,xx={...face?.vector,...voice?.vector};
  statusModel.vector=keys?Object.fromEntries(keys.map(k=>[k,xx[k]])):null;
  return result;
}
function observeStudy(r,t,d,p,aspect){
  if(sourceType==='demo'||endedCam||r.issue||video.playbackRate!==1){
    if(statusModel.last>=0||r.issue)resetStudy();
    r.studyStatus=sourceType==='demo'?'内置示例不作预测':video.playbackRate!==1?'请切回 1× 分析':r.issue?'跟踪暂停':'已停止';return;
  }
  studyImage.feed(t,d.f,p,aspect);
  // Classification does not depend on the separate resting-pose reference.
  // A moving speaker may still provide enough usable motion and voice samples.
  if(r.calibrating&&(!studyImage.buffer.length||t-studyImage.buffer[0].t<3.45)){r.studyStatus='正在校准';return}
  if(statusModel.last<0||t-statusModel.last>=.48||t<statusModel.last-.1){
    statusModel.previous=predictWindow(t);
    statusModel.last=t;
  }
  if(statusModel.previous)Object.assign(r,statusModel.previous);
}
function modelSummary(key){
  const m=trained[key];
  if(!m)return '';
  const s=m.metrics,n=m.nested?.newQuestions||m.newQuestions;
  return ENGINE_NAMES[m.engine]+' · '+MODEL_NAMES[key]+'模型 · 按人验证 '+s.n+' 段 · '+m.groups+' 人 · AUC '+s.auc.toFixed(3)+' · 真实误报 '+pct(s.falsePositive)+(n?' · 换人且换题的准确率 '+pct(n.accuracy):'');
}
function describeFeatures(m){
  const categories=[
    ['眉部和唇部',/^(brow|lips|mouth|corner)/],
    ['眼睑与虹膜',/^(lid|ix|iy)/],
    ['头部转动',/^(turn|nod|roll)/],
    ['头肩相对运动',/^(nose|shoulder|distance|side)/],
    ['肘腕位移',/^(elbow|wrist)/],
    ['声音频谱变化',/^c\d+s[135]$/]
  ];
  return categories.map(([name,re])=>{
    const count=m.keys.filter(k=>re.test(k)).length;
    return count?'<span>'+name+' <b>'+count+'</b></span>':'';
  }).join('');
}
function paintStudy(r,t){
  const demo=sourceType==='demo',model=r?.studyModel;
  const stale=(isLive()&&KEY_SOUND.has(model)&&(!meter||context?.state!=='running'))||(!showPose&&KEY_SHOULDERS.has(model));
  const ready=!demo&&!stale&&!endedCam&&!r?.issue&&finite(r?.experimentProbability)&&video.playbackRate===1;
  const button=$('probabilityPanel');
  const paused=video.paused&&!isLive();
  button.classList.toggle('predicted',ready);
  $('predictionLabel').textContent=demo?'本地模型 · 自动优选':(ready?ENGINE_NAMES[trained[model].engine]:'实验模型')+' · 虚假标签概率';
  $('probability').textContent=ready?scoreText(r.experimentProbability):demo?'已内置':endedCam?'已停止':r?.issue?'已暂停':r?.calibrating?'校准中':'—';
  $('modelWindow').hidden=!ready;
  $('modelWindow').textContent=ready?'最近 '+r.studySeconds.toFixed(1)+' 秒':'';
  const detail=ready?(paused?'回看 · ':'')+MODEL_NAMES[model]:demo?'导入视频，或点“摄像头 + 麦克风”':endedCam?'已停止采集':video.playbackRate!==1?'请切回 1× 分析':stale?'正在切换信号':r?.calibrating?'保持自然正脸，等待校准':r?.studyStatus||'等待有效单人画面';
  const smallFrame=sourceType==='file'&&r?.issue&&['人脸过小','未检测到人脸'].includes(r.state);
  $('modelDetail').textContent=smallFrame?r.state+' · 可在画面右上角调整取景':detail;
  const strict=ready&&(trained[model].nested?.newQuestions||trained[model].newQuestions);
  const caution=strict&&(r.studyQuality==='画面与声音同步'||r.studyQuality==='仅声音参与预测')?
    '换人换题准确率 '+pct(strict.accuracy):r?.studyQuality;
  $('predictionNote').textContent=ready?caution+' · 不能据此判断个人是否说谎':demo?'合成测试音与画面独立，示例不作预测':'实验模型无法可靠判断个人是否说谎';
  $('probBar').hidden=!ready;
  $('probBar').firstElementChild.style.width=ready?(r.experimentProbability*100)+'%':'0%';
  button.title=ready?modelSummary(model)+'。点击查看验证结果。':'查看模型来源、验证方法和限制';
}
function modelDialog(){
  modal('内置模型与验证',$('research').innerHTML);
  const box=$('resultsTable');
  const active=$('probabilityPanel').classList.contains('predicted')?row?.studyModel:null;
  const keys=Object.keys(trained).sort((a,b)=>Number(b===active)-Number(a===active));
  const scope=$('scopeInfo');
  if(scope)scope.textContent=keys.some(k=>KEY_SOUND.has(k)&&k!=='idAudio')?'画面与声音条件允许时，自动联合分析。'+(keys.includes('idFull')?'双肘和手腕清晰时可计入手臂变化。':'')+(keys.some(k=>!KEY_SOUND.has(k))?'信号缺失时切换到通过内部验证的其他模型。':'纯画面模型未优于基线，需要清晰原声才能预测。'):'本版的标签概率由语音模型计算。脸部、眼动和肢体仍单独显示变化。';
  const picker=$('modelPicker');
  if(picker){
    picker.innerHTML=keys.map((k,i)=>'<option value="'+i+'">'+MODEL_NAMES[k]+(k===active?'（当前）':'')+'</option>').join('');
    picker.parentElement.hidden=keys.length<2;
    picker.onchange=()=>{for(const [i,item] of [...box.children].entries())item.hidden=i!==Number(picker.value)};
  }
  if(box)box.innerHTML=keys.map(k=>{
    const m=trained[k],s=m.metrics,range=m.groupBootstrap95,n=m.nested?.newQuestions||m.newQuestions;
    const matched=m.matchedAudio;
    const live=k===active&&finite(row?.experimentProbability)?'<div class="binNote">打开面板时为 '+pct(row.experimentProbability)+'。同一预测区间有 '+row.studySupport+' 段，'+(row.studySupport?'其中 '+pct(row.studyObserved)+' 标为虚假。':'缺少可比的留出结果。')+'</div>':'';
    const statsGrid=v=>'<div class="scoreGrid"><div>准确率<b>'+pct(v.accuracy)+'</b></div><div>AUC<b>'+v.auc.toFixed(3)+'</b></div><div>真实误报率<b>'+pct(v.falsePositive)+'</b></div><div>虚假漏报率<b>'+pct(v.miss)+'</b></div></div>';
    const compare=m.benchmark?comparisonPanel(m,k===active?row:null,k):'';
    return '<div class="modelCard"><h3>'+MODEL_NAMES[k]+'模型'+(k===active?' · 当前':'')+'</h3><p>'+m.groups+' 人 · '+s.n+' 段有效样本 · '+m.keys.length+' 项特征</p><div class="inputBands" title="数字表示各类输入的特征项数">'+describeFeatures(m)+'</div>'+compare+live+
      '<h4>留出不同的参与者</h4>'+statsGrid(s)+
      '<p>概率均方误差 '+s.brier.toFixed(3)+'，按训练集标签比例猜测为 '+s.baseBrier.toFixed(3)+'，越低越好。'+
      (range?'按人重采样的 AUC 95% 区间为 '+range[0][0].toFixed(3)+' 至 '+range[1][0].toFixed(3)+'。':'')+'</p>'+
      (matched?'<p>相同片段仅用声音的准确率为 '+pct(matched.accuracy)+'，AUC 为 '+matched.auc.toFixed(3)+'，均方误差为 '+matched.brier.toFixed(3)+'。'+(matched.ci95?.[0]<=0&&matched.ci95?.[1]>=0?'按人重采样后，无法确认画面带来稳定提升。':'')+'</p>':'')+
      (n?'<h4>同时留出参与者与题号</h4>'+statsGrid(n)+'<p>概率均方误差 '+n.brier.toFixed(3)+'，'+(n.brier>=n.baseBrier?'未优于':'优于')+'按训练集比例猜测的 '+n.baseBrier.toFixed(3)+'。'+(m.nested?'每轮仅根据训练组挑选声音特征。':'')+'未经真实场景验证。</p>':'')+
      '<details><summary>查看分题准确率与分档校准</summary>'+
      (n?'<div class="calRows"><b>题号</b><b>片段</b><b>换人</b><b>换人换题</b>'+Object.entries(m.byQuestion).map(([q,s])=>'<span>第 '+q+' 题</span><span>'+s.n+'</span><span>'+pct(s.accuracy)+'</span><span>'+pct(n.byQuestion[q]?.accuracy)+'</span>').join('')+'</div>':'')+
      '<p>按人留出时，预测值落在各区间的片段数及虚假标签占比。空档省略。</p><div class="calRows"><b>预测范围</b><b>片段</b><b>平均预测</b><b>标签占比</b>'+
      s.bins.map(b=>'<span>'+b.bin*10+'–'+(b.bin+1)*10+'%</span><span>'+b.n+'</span><span>'+pct(b.p)+'</span><span>'+pct(b.observed)+'</span>').join('')+'</div></details></div>';
  }).join('');
  if(picker)picker.onchange();
}
function studyReportInfo(){
  return Object.fromEntries(Object.entries(trained).map(([name,m])=>[name,{title:MODEL_NAMES[name],subjects:m.groups,source:m.source,features:m.keys.length,method:m.validation,metrics:m.metrics,newQuestions:m.nested?.newQuestions||m.newQuestions,matchedAudio:m.matchedAudio,engine:m.engine,challenger:m.challenger,benchmark:m.benchmark}]));
}
function comparisonPanel(m,r,key){
  const b=m.benchmark,old=b.people.linear;
  const order=['linear','dense','temporal','deep','mixed'].filter(k=>b.people[k]&&!(m.keys.length===26&&k==='deep'));
  const table=order.map(k=>'<span class="'+(m.engine===k?'chosen':'')+'">'+ENGINE_NAMES[k]+(k===m.engine?' ✓':'')+'</span><span>'+pct(b.people[k].accuracy)+'</span><span>'+pct(b.questions[k].accuracy)+'</span><span>'+b.people[k].brier.toFixed(3)+'</span>').join('');
  const d=(b.people[m.challenger].accuracy-old.accuracy)*100,ci=m.diff95.people;
  const reason=key==='idMotion'?'时序网络初测较高，重新分组后连续三次按人准确率低于旧版，保留回归。':
    key==='idFull'?'分支网络在两项测试中均有小幅改善，另三次重新分组后按人准确率也都略高。':
    b.people[m.challenger].accuracy<=old.accuracy?'候选网络的按人准确率未提高，保留回归。':
    b.questions[m.challenger].accuracy<b.questions.linear.accuracy?'换人换题后候选模型准确率更低，保留回归。':
    '换人换题的概率误差从 '+b.questions.linear.brier.toFixed(4)+' 升至 '+b.questions[m.challenger].brier.toFixed(4)+'，保留回归。';
  return '<div class="compareBox"><h4>当前采用 · '+ENGINE_NAMES[m.engine]+'</h4>'+
    (r&&finite(r.oldProbability)&&finite(r.challengerProbability)?'<p>同一窗口　旧版 '+pct(r.oldProbability)+'　'+ENGINE_NAMES[m.challenger]+' '+pct(r.challengerProbability)+'</p>':'')+
    '<div class="calRows compare"><b>方法</b><b>换人</b><b>换人换题</b><b>误差</b>'+table+'</div>'+
    '<p>两列百分比为准确率。误差为按人验证的 Brier 分数，越低越好。</p><p>'+reason+'</p>'+
    '<p>'+ENGINE_NAMES[m.challenger]+'相比旧版，换人准确率变化 '+(d>0?'+':'')+d.toFixed(1)+' 个百分点。按人重采样 95% 区间为 '+(100*ci[0]).toFixed(1)+' 至 '+(100*ci[1]).toFixed(1)+' 个百分点。'+(ci[0]<=0&&ci[1]>=0?'差异可能来自样本波动。':'')+'</p></div>';
}
