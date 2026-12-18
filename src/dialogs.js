'use strict';
function modal(title,html){
  $('dialogTitle').textContent=title;
  $('inside').innerHTML=html;
  $('dialog').showModal();
  $('dialog').scrollTop=0;
}
function markDialog(item){
  if(!item&&!sessionReady)return;
  const t=item?.t??video.currentTime;
  const number=tracker.events.filter(e=>e.key==='mark').length+1;
  const placeholder='标记 '+number;
  modal((item?'编辑标记':'添加标记')+'　'+precise(t),
    '<label for="question" class="note">输入问题或备注，按 Enter 保存</label>'+
    '<textarea id="question" rows="3" maxlength="180" placeholder="'+placeholder+'">'+esc(item?.label||'')+'</textarea>'+
    '<div class="dialogActions">'+(item?'<button class="danger" id="deleteMark">删除</button>':'')+'<button id="cancel">取消</button><button id="save" class="primary">保存标记</button></div>');
  $('question').focus();
  $('cancel').onclick=()=>$('dialog').close();
  if(item)$('deleteMark').onclick=()=>{tracker.events=tracker.events.filter(e=>e!==item);updateEvents();$('dialog').close();plot(endedCam?lastTime:video.currentTime)};
  $('save').onclick=()=>{
    const label=$('question').value.trim()||item?.label||placeholder;
    if(item)item.label=label;
    else tracker.add(t,'mark',label);
    if($('filter').value==='motion')$('filter').value='all';
    updateEvents();$('dialog').close();plot(endedCam?lastTime:video.currentTime);toast('标记已保存 · '+precise(t));
  };
  $('question').onkeydown=e=>{if(e.code==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('save').click()}};
}
async function settingsDialog(){
  modal('分析设置',
    '<label class="setting">动作灵敏度<select id="level"><option value="low">低</option><option value="normal">标准</option><option value="high">高</option></select></label>'+
    '<label class="setting">跟踪图层<select id="layer"><option value="0">隐藏</option><option value="1">轮廓</option><option value="2">网格</option></select></label>'+
    '<label class="setting"><span>头肩与手臂跟踪<small>关闭后可减少部分运算，肩臂读数将留空</small></span><input id="pose" type="checkbox"></label>'+
    '<label class="setting"><span>自动重新校准<small>持续丢失跟踪 2.5 秒后重置参考姿态</small></span><input id="auto" type="checkbox"></label>'+
    '<label class="setting">镜像摄像头预览<input id="flip" type="checkbox"></label>'+
    '<label class="setting">摄像头<select id="device"><option value="">系统默认</option></select></label>'+
    '<p class="note">授权后可选择更多摄像头，下次开启时生效。调整灵敏度只影响后续动作记录。</p>'+
    '<div class="dialogActions"><button class="primary" id="saveSettings">应用设置</button></div>');
  $('level').value=level;$('layer').value=layer;$('pose').checked=showPose&&!!poseEngine;$('pose').disabled=!poseEngine;
  $('auto').checked=autoReset;$('flip').checked=mirrorCam;
  const device=$('device');
  $('saveSettings').onclick=()=>{
    level=$('level').value;tracker.level=level;tracker.latches={};
    const changed=showPose!==$('pose').checked;
    showPose=$('pose').checked;autoReset=$('auto').checked;tracker.autoReset=autoReset;
    if(!showPose){poseFrame=null;if(geometry)geometry.p=null}
    if(changed){
      resetStudy(true,true);
      for(const r of studyImage.buffer)for(const k of ['noseX','noseY','shoulder','distance','sx','sy','span'])delete r[k];
      paintStudy(row,video.currentTime);
    }
    mirrorCam=$('flip').checked;
    if(sourceType==='camera')setMirror(mirrorCam);
    setLayer(Number($('layer').value));cameraId=device.value;
    forceFrame=true;$('dialog').close();toast('已应用到本次会话');
  };
  try{
    const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId);
    list.forEach((d,i)=>device.add(new Option(d.label||'摄像头 '+(i+1),d.deviceId)));
    if(list.some(d=>d.deviceId===cameraId))device.value=cameraId;
  }catch{}
}
