'use strict';
function exportDialog(){
  modal('导出本次分析','<p class="note" style="margin-top:0">包含已分析画面的测量值、事件和你添加的标记。导出文件不含视频、声音或人脸关键点。</p>'+
    '<button class="exportItem" id="htmlOut">'+icon('file')+'<span>分析报告 · HTML<small>分段概览、趋势图和事件清单，可打印为 PDF</small></span></button>'+
    '<button class="exportItem" id="csvOut">'+icon('chart')+'<span>采样明细 · CSV<small>每 0.1 秒最多一条读数，含单独的事件和标记行</small></span></button>'+
    '<button class="exportItem" id="jsonOut">'+icon('list')+'<span>结构化数据 · JSON<small>保留时间、动作指标、采样状态和校准段编号</small></span></button>');
  for(const ext of ['html','csv','json'])$(ext+'Out').onclick=()=>{
    const data=snapshot();
    const body=ext==='html'?reportHTML(data):ext==='csv'?makeCSV(data):JSON.stringify(data);
    const url=URL.createObjectURL(new Blob([body],{type:({html:'text/html',csv:'text/csv',json:'application/json'})[ext]+';charset=utf-8'}));
    const a=document.createElement('a');a.href=url;
    a.download='CueLens-'+data.date.replace(/[^0-9]/g,'').slice(0,14)+'.'+ext;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),40000);
    $('dialog').close();toast('已请求浏览器保存 '+ext.toUpperCase()+' 文件');
  };
}
const caveat='变化分描述测量值的偏移。模型概率只对应训练实验的虚假陈述标签，不能用于判定个人是否说谎。';
function snapshot(){
  const now=new Date();
  const date=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())+' '+pad(now.getHours())+':'+pad(now.getMinutes())+':'+pad(now.getSeconds());
  return {version:4,date,source:sourceName,kind:sourceType,seconds:canSeek()?video.duration:lastTime,
    framing:typeof analysisRegion!=='undefined'&&analysisRegion?{...analysisRegion,sourceWidth:video.videoWidth,sourceHeight:video.videoHeight}:null,
    notice:caveat,models:studyReportInfo(),modelNotice:'experimentProbability 是公开实验虚假标签的模型概率，取值 0–1，不能判断个人是否诚实。相邻窗口相互重叠。',units:{t:'s',yaw:'°',pitch:'°',roll:'°',head:'°',lips:'% 嘴宽',closed:'% 闭眼系数',shift:'% 肩宽',arm:'% 肩宽',tilt:'°',gaze:'% 眼宽',gazeX:'% 眼宽',gazeY:'% 眼宽',pitchHz:'Hz',volume:'dBFS',pitchDelta:'半音',toneRange:'半音',toneSlope:'半音',quiet:'s',mix:'0–100 变化分',faceMove:'分',eyeMove:'分',bodyMove:'分',voiceMove:'分'},
    samples:[...tracker.samples.values()].sort((a,b)=>a.t-b.t),events:tracker.events};
}
function cell(v){
  let s=v==null?'':typeof v==='number'?String(Math.round(v*1000)/1000):String(v);
  if(typeof v==='string'&&/^[\s\u0000-\u001f]*[=+@\-＝＋－＠]/u.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
function makeCSV({samples,events,framing}){
  const columns=['时间（秒）','时间码','类型','状态或标记','事件详情','参考段','灵敏度','左右转头（°）','俯仰（°）','侧倾（°）','最大偏转（°）','眼睑闭合系数（%）','内唇距离/嘴宽（%）','肩部位移/肩宽（%）'];
  const extra={mix:'综合变化分',channels:'有效通道数',available:'可测通道',reasons:'主要变化',faceMove:'面部变化分',expression:'面部主要变化',brow:'眉部系数差×100',cheek:'眼周鼻翼系数差×100',corner:'嘴角唇部系数差×100',gaze:'虹膜偏移（%眼宽）',gazeX:'水平偏移（%眼宽）',gazeY:'垂直偏移（%眼宽）',eyeMove:'眼动变化分',arm:'肘腕位移（%肩宽）',tilt:'肩线角度差（°）',bodyMove:'肢体变化分',pitchHz:'基频（Hz）',baselineHz:'参考基频（Hz）',volume:'响度（dBFS）',pitchDelta:'基频相对参考（半音）',toneRange:'音高跨度（半音）',toneSlope:'音高升降（半音）',quiet:'低声间隔（秒）',voiceMove:'声音变化分',soundLabel:'音频状态',studyAt:'预测时刻（秒）',studyModel:'模型编号',studySeconds:'窗口秒数',experimentProbability:'实验虚假标签概率（0–1，非个人测谎）',studyQuality:'模型输入提示',studyStatus:'预测状态',studySupport:'同档留出片段数',studyObserved:'同档虚假标签比例（0–1）'};
  Object.assign(extra,{studyEngine:'当前算法',oldProbability:'旧版回归（0–1）',challengerProbability:'候选模型（0–1）',challengerEngine:'候选算法'});
  columns.push(...Object.values(extra));
  const rows=samples.map(s=>[s.t,precise(s.t),'采样',s.state,'',s.calibrating||s.issue?null:s.segment,({normal:'标准',low:'低',high:'高'})[s.level],s.yaw,s.pitch,s.roll,s.head,s.closed,s.lips,s.shift,...Object.keys(extra).map(k=>s[k])]);
  for(const e of events)rows.push([e.t,precise(e.t),e.key==='mark'?'标记':'事件',e.label,e.detail,...Array(columns.length-5).fill(null)]);
  if(framing){
    columns.push('取景左端（像素）','取景顶端（像素）','取景宽度（像素）','取景高度（像素）');
    for(const row of rows)row.push(framing.x,framing.y,framing.w,framing.h);
  }
  rows.sort((a,b)=>a[0]-b[0]);
  return '\uFEFF'+[columns,...rows].map(r=>r.map(cell).join(',')).join('\r\n');
}
function stats(rows,events){
  const valid=rows.filter(r=>!r.issue);
  const maximum=k=>{let peak=null;for(const r of valid)if(Number.isFinite(r[k])&&(peak===null||r[k]>peak))peak=r[k];return peak};
  const eyes=valid.some(r=>r.closed!=null);
  return {mix:maximum('mix'),peakGaze:maximum('gaze'),peakFace:maximum('faceMove'),peakBody:maximum('bodyMove'),maxPitch:maximum('pitchHz'),pitch:quantile(valid.map(r=>r.pitchHz)),simultaneous:valid.filter(r=>r.channels===4).length,valid:valid.length,total:rows.length,head:maximum('head'),shift:maximum('shift'),lips:maximum('lips'),
    blink:eyes?events.filter(e=>e.key==='blink').length:null,moves:events.filter(e=>['yaw','pitch','roll','lips','shift','long'].includes(e.key)).length};
}
function printChart(data){
  const W=900,H=380,x=t=>52+827*t/Math.max(.1,data.seconds);
  let grid='',paths='',marks='';
  const parts=[['mix','综合变化','#126e61',100],['faceMove','面部变化','#158677',100],['gaze','虹膜偏移','#7c4ead',12],['bodyMove','肢体变化','#386bc2',100],['pitchHz','基频','#b95c17',250]];
  for(let i=0;i<parts.length;i++){
    const [key,label,color,base]=parts[i],top=i*70+10;
    let max=base;
    for(const r of data.samples)if(r[key]!=null)max=Math.max(max,Math.ceil(r[key]/5)*5);
    grid+='<text x="43" y="'+(top+5)+'" fill="'+color+'" text-anchor="end">'+max+trackInfo[key][2]+'</text>'+
      '<text x="43" y="'+(top+52)+'" fill="#77838f" text-anchor="end">0</text><path d="M52 '+top+'h827 M52 '+(top+51)+'h827" stroke="#d6dfe2"/>';
    let d='',prev=null,prevX=null,peak=null,segment=null;
    function flush(){
      if(peak!=null){
        d+=(prev===null?'M':'L')+prevX+' '+(top+51-peak*51/max).toFixed(1)+' ';
        prev=prevX;peak=null;
      }
    }
    let last=-2;
    for(const r of data.samples){
      const xx=Math.round(x(r.t)*2)/2;
      if(r[key]==null||r.t-last>.58||r.segment!==segment){flush();prev=null}
      last=r.t;segment=r.segment;
      if(xx!==prevX)flush();
      prevX=xx;
      if(r[key]!=null)peak=Math.max(peak??0,r[key]);
    }
    flush();
    if(d)paths+='<path d="'+d+'" stroke="'+color+'" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  for(let i=0;i<=5;i++){
    const t=data.seconds*i/5,xx=x(t);
    grid+='<path d="M'+xx+' 10V341" stroke="#dde4ea" stroke-dasharray="3 4"/><text x="'+xx+'" y="365" fill="#576376" text-anchor="'+(i===5?'end':i===0?'start':'middle')+'">'+precise(t)+'</text>';
  }
  for(const e of data.events)if(e.key==='mark')marks+='<path d="M'+x(e.t)+' 9V344" stroke="#b88b25" stroke-dasharray="5 3"/>';
  return '<div class="key">'+parts.map(([k,n,c])=>'<b style="color:'+c+'">━ '+n+'</b>').join('')+'<b style="color:#907024">┆ 问题标记</b></div><svg viewBox="0 0 '+W+' '+H+'" xmlns="http://www.w3.org/2000/svg" style="width:100%;font:12px monospace">'+grid+paths+marks+'</svg>';
}
function value(v,unit='',n=1){return v==null?'—':dec(v,n)+unit}
function markRows(data){
  const marks=data.events.filter(e=>e.key==='mark');
  if(!marks.length)return '';
  let i=0,j=0;
  const content=marks.map((m,n)=>{
    const end=marks[n+1]?.t??data.seconds;
    const inRange=v=>n===marks.length-1?v.t<=end:v.t<end;
    while(i<data.samples.length&&data.samples[i].t<m.t)i++;
    while(j<data.events.length&&data.events[j].t<m.t)j++;
    const startI=i,startJ=j;
    while(i<data.samples.length&&inRange(data.samples[i]))i++;
    while(j<data.events.length&&inRange(data.events[j]))j++;
    const s=stats(data.samples.slice(startI,i),data.events.slice(startJ,j));
    return '<tr><td><b>'+esc(m.label)+'</b><br><small>'+precise(m.t)+' – '+precise(end)+'</small></td><td>'+s.valid+' / '+s.total+'</td><td>'+value(s.mix,' 分',0)+'</td><td>'+value(s.blink,'',0)+'</td><td>'+value(s.peakGaze,'%')+'</td><td>'+value(s.pitch,' Hz',0)+'</td></tr>';
  }).join('');
  return '<section><h2>标记分段</h2><p>每段从标记时刻开始，到下一条标记或片尾结束。只统计实际取得的读数。</p><table><thead><tr><th>标记与时间范围</th><th>有人脸 / 采样</th><th>变化峰值</th><th>眨眼次数</th><th>最大虹膜偏移</th><th>基频中位数</th></tr></thead><tbody>'+content+'</tbody></table></section>';
}
