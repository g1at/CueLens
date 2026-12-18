'use strict';
// The rectangle is in the video's displayed pixel coordinates, including
// orientation metadata. It affects the two local trackers, never the file.
let analysisRegion=null;
function applyFraming(rect){
  endAdvisor();
  analysisRegion=rect;
  $('screen').classList.toggle('framed',!!rect);
  const marks=tracker.events.filter(e=>e.key==='mark');
  tracker=new Tracker(updateEvents);
  tracker.events=marks;tracker.id=marks.reduce((a,e)=>Math.max(a,e.id),0);
  tracker.level=level;tracker.autoReset=autoReset;
  sensors.reset();whole=null;lastTime=0;pointer=null;
  $('filter').value='all';
  newSequence();
  video.playbackRate=1;
  video.currentTime=0;
  buttons();updateEvents();readouts(null,0);plot(0);
  video.play().catch(e=>{if(e.name!=='AbortError')toast('取景已应用，点击播放开始分析')});
}
function framingDialog(){
  if(sourceType!=='file'||!sessionReady||video.seeking||video.readyState<2){toast('等画面加载完成后再取景');return}
  const W=video.videoWidth,H=video.videoHeight,full={x:0,y:0,w:W,h:H};
  const old=analysisRegion||full,source=video.currentSrc,resume=!video.paused;
  const match=()=>source===video.currentSrc&&sessionReady&&sourceType==='file'&&W===video.videoWidth&&H===video.videoHeight;
  const dialog=$('dialog');
  let box={...old},drag,applied=false;
  video.pause();
  modal('调整视频取景',
    '<div class="framingPane"><p>拖出方框，或点“上半身”后移动方框。请尽量保留整张脸、双肘和手腕。</p>'+
    '<div class="framePreview"><canvas id="frameCanvas" tabindex="0" aria-label="取景预览。方向键移动，按加减号调整范围。"></canvas></div>'+
    '<div class="frameBar"><button id="frameAll" class="small">完整画面</button><button id="frameBody" class="small">上半身</button>'+
    '<button id="frameMinus" class="small" title="减小取景范围" aria-label="减小取景范围">−</button><button id="framePlus" class="small" title="增大取景范围" aria-label="增大取景范围">＋</button>'+
    '<output id="frameSize" aria-live="polite"></output></div>'+
    '<p>只分析框内画面，音轨仍包含全部声音。放大无法恢复细节。应用后保留手动标记，清空旧读数并停用接口。原视频不会改变。</p>'+
    '<div class="dialogActions"><button id="frameCancel">取消</button><button class="primary" id="frameApply" disabled>从头重新分析</button></div></div>');
  const canvas=$('frameCanvas'),ctx=canvas.getContext('2d');
  const scale=Math.min(1,1100/Math.max(W,H));
  canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);
  const sw=canvas.width/W,sh=canvas.height/H;
  const minW=Math.min(W,Math.max(120,Math.round(W*.10))),minH=Math.min(H,Math.max(120,Math.round(H*.10)));
  const same=(a,b)=>a.x===b.x&&a.y===b.y&&a.w===b.w&&a.h===b.h;
  function paint(){
    const r=canvas.getBoundingClientRect(),q=canvas.width/Math.max(1,r.width);
    const x=box.x*sw,y=box.y*sh,w=box.w*sw,h=box.h*sh;
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    ctx.beginPath();ctx.rect(0,0,canvas.width,canvas.height);ctx.rect(x,y,w,h);
    ctx.fillStyle='rgba(2,9,13,.66)';ctx.fill('evenodd');
    ctx.strokeStyle='#89f8d8';ctx.lineWidth=q*1.6;
    ctx.strokeRect(x+q*.8,y+q*.8,Math.max(0,w-q*1.6),Math.max(0,h-q*1.6));
    ctx.strokeStyle='#ffffff55';ctx.lineWidth=q*.75;
    if(!same(box,full)){
      ctx.beginPath();
      for(const t of [1/3,2/3]){
        ctx.moveTo(x+w*t,y);ctx.lineTo(x+w*t,y+h);ctx.moveTo(x,y+h*t);ctx.lineTo(x+w,y+h*t);
      }
      ctx.stroke();
      ctx.fillStyle='#a5ffe5';
      for(const a of [x,x+w])for(const b of [y,y+h])ctx.fillRect(a-q*3.5,b-q*3.5,q*7,q*7);
    }
    $('frameSize').textContent=box.w+' × '+box.h;
    $('frameAll').classList.toggle('selected',same(box,full));
    $('frameApply').disabled=same(box,old)||!!drag;
    $('frameMinus').disabled=box.w===minW&&box.h===minH;
    $('framePlus').disabled=same(box,full);
  }
  function change(x,y,w,h){
    w=clamp(Math.round(w),minW,W);h=clamp(Math.round(h),minH,H);
    box={x:clamp(Math.round(x),0,W-w),y:clamp(Math.round(y),0,H-h),w,h};paint();
  }
  function center(x,y,w,h){change(x-w/2,y-h/2,w,h)}
  function resize(f){
    const w=clamp(box.w*f,minW,W),h=clamp(box.h*f,minH,H);
    center(box.x+box.w/2,box.y+box.h/2,w,h);
  }
  $('frameAll').onclick=()=>change(0,0,W,H);
  $('frameBody').onclick=()=>{
    const side=Math.round(Math.min(W,H)*.72);
    center(W*.5,H*.46,side,side);
  };
  $('frameMinus').onclick=()=>resize(.90);$('framePlus').onclick=()=>resize(1/.90);
  const coords=e=>{
    const r=canvas.getBoundingClientRect();
    return {x:clamp((e.clientX-r.left)*W/r.width,0,W),y:clamp((e.clientY-r.top)*H/r.height,0,H)};
  };
  function hit(p){
    if(same(box,full))return {mode:'draw'};
    const r=canvas.getBoundingClientRect(),dx=W*11/r.width,dy=H*11/r.height;
    for(const x of [box.x,box.x+box.w])for(const y of [box.y,box.y+box.h]){
      if(Math.abs(p.x-x)<=dx&&Math.abs(p.y-y)<=dy)return {mode:'resize',x:2*box.x+box.w-x,y:2*box.y+box.h-y};
    }
    return {mode:p.x>=box.x&&p.x<=box.x+box.w&&p.y>=box.y&&p.y<=box.y+box.h?'move':'draw'};
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    const p=coords(e);
    drag={id:e.pointerId,start:p,origin:box,...hit(p)};
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove=e=>{
    const p=coords(e);
    if(!drag){canvas.style.cursor=hit(p).mode==='move'?'move':'crosshair';return}
    if(e.pointerId!==drag.id)return;
    const {origin:o,start:s,mode}=drag;
    if(mode==='move')return change(o.x+p.x-s.x,o.y+p.y-s.y,o.w,o.h);
    const a=mode==='resize'?drag:s;
    const x=p.x>=a.x?a.x:Math.min(p.x,a.x-minW),y=p.y>=a.y?a.y:Math.min(p.y,a.y-minH);
    change(x,y,Math.abs(p.x-a.x),Math.abs(p.y-a.y));
  };
  canvas.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return;
    const p=coords(e),{mode,start,origin}=drag;
    drag=null;
    if(mode==='draw'&&Math.hypot(p.x-start.x,p.y-start.y)<4){
      center(p.x,p.y,origin.w,origin.h);
    }else paint();
  };
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{
    if(drag?.id===e.pointerId){box=drag.origin;drag=null;paint()}
  };
  canvas.onkeydown=e=>{
    const step=e.shiftKey?12:2;
    const d={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
    if(d)change(box.x+d[0],box.y+d[1],box.w,box.h);
    else if(e.key==='+'||e.key==='=')resize(1/.9);
    else if(e.key==='-')resize(.9);
    else return;
    e.preventDefault();
  };
  $('frameCancel').onclick=()=>dialog.close();
  $('frameApply').onclick=()=>{
    if(!match()||same(box,old)||drag)return;
    applied=true;dialog.close();applyFraming(same(box,full)?null:{...box});
  };
  dialog.addEventListener('close',()=>{
    canvas.width=canvas.height=0;
    if($('inside').contains(canvas))$('inside').replaceChildren();
    if(resume&&!applied&&match())video.play().catch(()=>{});
  },{once:true});
  paint();
}
