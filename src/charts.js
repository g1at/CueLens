'use strict';
const fields={head:['yaw','pitch','roll'],face:['closed','lips'],body:['shift','arm'],gaze:['gazeX','gazeY'],local:['brow','cheek','corner'],
pitch:['pitchHz'],tone:['pitchDelta','toneSlope','toneRange'],volume:['volume'],channels:['faceMove','eyeMove','bodyMove','voiceMove'],mix:['mix']};
trackInfo.closed=['眼睑闭合系数','#c9a6ff','%'];
trackInfo.probabilityPct=['实验模型 · 虚假标签概率','#8dbfff','%'];
fields.experiment=['probabilityPct'];
trackInfo.head=['头部偏转','#61e6c1','°'];
const metrics=[...document.querySelectorAll('.metric')];
function trace(c,samples,key,x,y,color,weight,small){
  c.strokeStyle=color;c.lineWidth=weight;c.beginPath();
  let last=null,point=null;
  for(const row of samples){
    const v=row[key];
    if(!Number.isFinite(v)){last=null;continue}
    point=[x(row.t),y(v)];
    if(!last||row.t-last.t>(row.interval||.58)||last.segment!==row.segment||
       key==='probabilityPct'&&last.studyModel!==row.studyModel)c.moveTo(...point);
    else c.lineTo(...point);
    last=row;
  }
  c.stroke();
  if(point&&small)circles(c,[point],color,2);
}
function spark(el,data,t,key){
  const {c,w,h}=pen(el);
  const top=Math.max(({faceMove:80,gaze:14,bodyMove:80,pitchHz:300})[key],...data.map(s=>s[key]||0));
  const x=v=>2+(w-6)*(1-(t-v)/12);
  const y=v=>h-6-v/top*(h-12);
  c.setLineDash([2,4]);c.strokeStyle='#414953';c.beginPath();c.moveTo(2,h-6);c.lineTo(w-3,h-6);c.stroke();c.setLineDash([]);
  trace(c,data,key,x,y,trackInfo[key][1],1.5,true);
}
function drawVolume(data,t,live){
  const {c,w,h}=pen($('wave'));
  const N=Math.max(1,Math.floor(w/4));
  c.lineWidth=2;c.lineCap='round';
  for(let i=0;i<N;i++){
    const time=t-6+6*i/N;
    const item=data.findLast(r=>r.t<=time+.1&&r.t>=time-.2);
    const value=live&&finite(item?.volume)?clamp((item.volume+66)/57,0,1):0;
    const a=1+value*(h*.42);
    c.beginPath();c.strokeStyle=value>0?item?.pitchHz?'#efb77e':'#8099b4':'#455260';c.moveTo(2+i*4,h*.5-a);c.lineTo(2+i*4,h*.5+a);c.stroke();
  }
}
function readouts(r,t){
  paintStudy(r,t);
  const recent=tracker.range(t-12,t),active=!r?.issue&&!endedCam;
  const sound=active&&meter&&context?.state==='running';
  const hz=sound?r?.pitchHz:null,db=sound?r?.volume:null;
  const pitchText=finite(hz)?dec(hz,0)+' Hz':'— Hz';
  $('pitchLabel').textContent=pitchText;
  $('volumeLabel').textContent=(finite(db)?dec(db,0):'—')+' dBFS';
  $('soundDesc').textContent=sound?r?.soundLabel||'等待音频':'未采集';
  drawVolume(recent,t,sound);
  const info={
    faceMove:r?.expression||(r?.calibrating?'采集参考动作':'需清晰正脸'),
    gaze:r?.closed!=null?((r.gaze>=5?r.gazeText+' · ':'')+'眨眼 '+tracker.recentBlinks(t)+' 次 / 30 秒'):'暂不可测',
    bodyMove:r?.bodyText||(r?.calibrating?'采集参考姿势':'等待跟踪'),
    pitchHz:sound?r?.pitchHz&&!r?.baselineHz?'建立参考音高 '+speech.centers.length+'/28':r?.soundLabel||'等待语音':sourceType==='camera'&&!mic?'麦克风未开启':audioHint
  };
  for(const m of metrics){
    const key=m.dataset.key;
    let val=active?(key==='pitchHz'?hz:r?.[key]):null;
    m.querySelector('strong').textContent=dec(val,key==='gaze'?1:0);
    const note=m.querySelector('small');
    note.textContent=active?info[key]:'暂停读数';
    spark(m.querySelector('canvas'),recent,t,key);
  }
  let title=r?.state||'等待画面',detail='准备单人跟踪',color='#80efd0';
  const ready=active&&finite(r?.mix);
  if(endedCam){title=sourceType==='window'?'共享已停止':'摄像头已关闭';detail='本次分析仍可导出'}
  else if(r?.issue){
    detail=title==='检测到多人'?'请让一人单独入镜':title==='人脸过小'?'请靠近镜头或放大人脸':'请保持正脸清晰可见';
    color='#ffc592';
  }else if(r?.calibrating){
    title='正在校准';
    detail=tracker.unsteady?'请正对镜头，保持稳定':'采集参考姿态 · '+Math.round(tracker.progress*100)+'%';
  }else if(ready){
    title='综合变化';detail=r.reasons?r.reasons+'变化较大':'当前信号变化较小';
  }else if(r){title='读数不足';detail='等待至少两路有效信号'}
  const display=esc(title)+(ready?'<strong>'+dec(r.mix,0)+'</strong><small> / 100</small>':'');
  if($('state').innerHTML!==display)$('state').innerHTML=display;
  $('state').style.color=color;$('detail').textContent=detail;
  $('progress').hidden=!r?.calibrating||endedCam;
  $('progress').firstElementChild.style.width=(tracker.progress*100)+'%';
  $('barMeter').hidden=!ready;$('barMeter').firstElementChild.style.width=(ready?r.mix:0)+'%';
  $('coverage').textContent=endedCam?'已停止':active&&r?.channels?'可观测 '+r.channels+' / 4 路':'面部 · 眼动 · 肢体 · 声音';
  $('coverage').title=r?.available||'';
  $('quality').textContent=endedCam?'':r?.issue?'暂停融合':r?.lowDetail?'低清取景 · 短动作暂停':video.paused?'暂停画面':frames.length<15?'短动作采样有限':!finite(r?.shift)?'肩部不可见':r?.channels===4?'四路已同步':'缺失项留空';
}
for(const m of metrics)m.addEventListener('click',()=>{
  $('group').value=m.dataset.view;$('group').dispatchEvent(new Event('change'));
  if(innerWidth<791)$('group').scrollIntoView({block:'center',behavior:'smooth'});
});

function setLegend(){
  $('legend').innerHTML=fields[$('group').value].map(k=>'<span><b style="background:'+trackInfo[k][1]+'"></b>'+trackInfo[k][0]+'</span>').join('');
}
let pointer=null,chartMap=null,whole=null;
function plot(t){
  const group=$('group').value,keys=fields[group],full=$('window').value==='all';
  const win=full?Math.max(5,Number.isFinite(video.duration)?video.duration:lastTime):Number($('window').value);
  const max=full?win:Math.max(win,t);
  const min=max-win;
  const {c,w,h}=pen($('graph'));
  const left=group==='volume'?64:group==='pitch'||group==='tone'?59:43,right=w-18,top=10,bottom=h-24;
  if(right-left<40||h<35)return;
  const X=u=>left+(u-min)/win*(right-left);
  let samples;
  if(full&&win>180){
    if(!whole||whole.group!==group||whole.size!==tracker.samples.size&&Date.now()-whole.at>950||Math.abs(whole.duration-win)>4){
      const bins=new Map(),step=win/(w*1.5);
      for(const row of tracker.samples.values()){
        const i=Math.floor(row.t/step),old=bins.get(i);
        if(!old||keys.some(k=>Math.abs(row[k]||0)>Math.abs(old[k]||0)))bins.set(i,{...row,interval:Math.max(.58,2*step)});
      }
      whole={group,at:Date.now(),size:tracker.samples.size,rows:[...bins.values()].sort((a,b)=>a.t-b.t),duration:win};
    }
    samples=whole.rows;
  }else samples=tracker.range(min,max);
  let peak=0;
  for(const s of samples)for(const k of keys)peak=Math.max(peak,Math.abs(s[k]||0));
  const extent=group==='volume'?0:group==='pitch'?Math.max(300,Math.ceil(peak/100)*100):group==='head'?Math.max(30,Math.ceil(peak/20)*20):group==='gaze'||group==='tone'||group==='body'?Math.max(group==='tone'?12:20,Math.ceil(peak/10)*10):100;
  const low=group==='volume'?-96:group==='head'||group==='tone'||group==='gaze'?-extent:0;
  const Y=v=>bottom-(v-low)/(extent-low)*(bottom-top);
  c.font='11px Consolas,monospace';c.textBaseline='middle';c.fillStyle='#93a0af';
  for(let i=0;i<=4;i++){
    const v=low+(extent-low)*i/4,y=Y(v);
    c.textAlign='right';c.fillText(dec(v,v%1?1:0)+(group==='tone'?' st':trackInfo[keys[0]][2]),left-9,y);
    c.beginPath();c.moveTo(left,y);c.lineTo(right,y);c.strokeStyle=v===0?'#40505a':'#2a313a';c.lineWidth=1;c.stroke();
  }
  const n=w>540?6:w>375?4:3;
  for(let i=0;i<=n;i++){
    const time=min+win*i/n,x=X(time);
    c.textAlign=i===n?'right':i===0?'left':'center';c.fillText(fmt(Math.round(time)),x,bottom+17);
    c.setLineDash([2,4]);c.beginPath();c.moveTo(x,top);c.lineTo(x,bottom);c.strokeStyle='#313942';c.stroke();c.setLineDash([]);
  }
  c.save();c.beginPath();c.rect(left,top-2,right-left,bottom-top+4);c.clip();
  for(const k of [...keys].reverse())trace(c,samples,k,X,Y,trackInfo[k][1],1.65,false);
  for(const ev of tracker.events)if(ev.t>=min&&ev.t<=max&&ev.key==='mark'){
    const x=X(ev.t);c.setLineDash([4,4]);c.strokeStyle='#edca77aa';c.beginPath();c.moveTo(x,top);c.lineTo(x,bottom);c.stroke();c.setLineDash([]);
    circles(c,[[x,top+2]],'#efcf83',3.4);
  }
  const x=X(t);c.lineWidth=1;c.strokeStyle='#e4fff6a1';c.beginPath();c.moveTo(x,top);c.lineTo(x,bottom);c.stroke();
  c.restore();
  chartMap=x=>clamp(min+(x-left)/(right-left)*win,0,max);
  const tip=$('tooltip');
  if(pointer!==null){
    const u=chartMap(pointer),p=X(u),idx=Math.floor(u*10);
    const row=tracker.samples.get(idx)??tracker.samples.get(idx-1);
    c.strokeStyle='#adbcc6';c.beginPath();c.moveTo(p,top);c.lineTo(p,bottom);c.stroke();
    for(const k of keys)if(Number.isFinite(row?.[k]))circles(c,[[p,Y(row[k])]],trackInfo[k][1],3);
    tip.innerHTML='<b>'+precise(u)+'</b><br>'+(row?row.issue?esc(row.state):keys.map(k=>'<span style="color:'+trackInfo[k][1]+'">'+trackInfo[k][0]+'　'+dec(row[k])+trackInfo[k][2]+'</span>').join('<br>'):'此处尚无采样');
    if(group==='experiment'&&row&&!row.issue){
      if(row.studyModel)tip.innerHTML+='<br>'+esc(MODEL_NAMES[row.studyModel])+'<br>同档 '+row.studySupport+' 段 · 虚假标签 '+pct(row.studyObserved);
      else tip.innerHTML='<b>'+precise(u)+'</b><br>'+esc(row.studyStatus||'缺少有效信号');
    }
    tip.hidden=false;tip.style.top='0px';tip.style.left=clamp(p+tip.offsetWidth+15>w?p-tip.offsetWidth-9:p+9,0,w-tip.offsetWidth)+'px';
  }else tip.hidden=true;
}
function renderEvents(){
  const filter=$('filter').value;
  const visible=tracker.events.filter(e=>filter==='all'||(filter==='mark'?e.key==='mark':!['mark','lost','base','reset'].includes(e.key)));
  $('count').textContent=visible.length;
  const list=$('events');
  if(!visible.length){
    list.innerHTML='<div class="empty">'+icon('flag')+'<span>'+(filter==='mark'?'按 B 记录提问或备注':'检测到的动作将显示在这里')+'</span></div>';
    return;
  }
  const first=visible.length>240?'<div class="note">更多记录请导出查看</div>':'';
  list.innerHTML=visible.slice(-240).reverse().map(e=>
    '<div class="record"><button class="row plain" data-event="'+e.id+'" title="'+esc(e.label)+(canSeek()?' · 点击定位':'')+'" '+(canSeek()?'':'disabled')+'><time>'+precise(e.t)+'</time><b style="background:'+trackInfo[e.key][1]+'"></b><label>'+esc(e.label)+'</label><small>'+esc(e.detail)+'</small>'+(canSeek()&&e.key!=='mark'?icon('arrow'):'')+'</button>'+
    (e.key==='mark'?'<button class="plain edit icon" title="编辑标记" aria-label="编辑标记" data-edit="'+e.id+'">'+icon('edit')+'</button>':'')+'</div>').join('')+first;
}
function drawMarks(){
  $('markers').innerHTML=canSeek()?tracker.events.filter(e=>e.key==='mark').map(e=>'<span style="left:'+clamp(e.t*100/video.duration,0,100)+'%"></span>').join(''):'';
}
