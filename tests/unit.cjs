'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
process.chdir(require('node:path').resolve(__dirname,'..'));
const trained=JSON.parse(fs.readFileSync('models.json','utf8'));
const contents=['tracking.js','acoustic.js','frontend.js','spectrum.js','sensing.js','kinematics.js','inference.js','report.js'].map(p=>fs.readFileSync('src/'+p,'utf8')).join('\n');
const {Tracker,measure,makeCSV,stats,precise,analyzeWave,Prosody,Sensors,combine,irisLocation,limbPosition,ImageWindow,geometricFrame,imageDescriptor,AcousticWindow,evaluateClassifier,selectPrediction,scoreText}=vm.runInNewContext(contents+'\n;({Tracker,measure,makeCSV,stats,precise,analyzeWave,Prosody,Sensors,combine,irisLocation,limbPosition,ImageWindow,geometricFrame,imageDescriptor,AcousticWindow,evaluateClassifier,selectPrediction,scoreText})',{trained});
function fixture(t,withPose=true){
 const f=Array.from({length:478},()=>[.5,.4]);
 const p=Array.from({length:33},()=>[.5,.6,0,1]);
 const delta=Math.sin(t*5)*.006;
 f[1]=[.5+delta,.40]; f[10]=[.5,.19]; f[152]=[.5,.56];
 f[33]=[.4,.32]; f[263]=[.6,.32]; f[133]=[.46,.32]; f[362]=[.54,.32];
 f[105]=[.43,.29+delta]; f[334]=[.57,.29]; f[13]=[.5,.445]; f[14]=[.5,.46+delta];
 f[61]=[.45,.45]; f[291]=[.55,.45];
 for(const [a,b,c,x] of [[159,145,468,.43],[386,374,473,.57]]){
   f[a]=[x,.312]; f[b]=[x,.328]; f[c]=[x+delta,.32+delta*.35];
 }
 p[0]=f[1]; p[11]=[.78+delta,.71]; p[12]=[.22+delta,.71+delta];
 p[13]=[.8,.9,0,.98];p[14]=[.2,.9,0,.98];p[15]=[.65+delta,.82,0,.95];p[16]=[.35,.83+delta,0,.95];
 return [t,f,withPose?p:null,1];
}
const still={yaw:0,pitch:0,roll:0,lips:1,closed:0,shoulder:{x:.6,y:.75,span:.45}};
function stable(){
 const tracker=new Tracker();
 for(let i=0;i<75;i++)tracker.feed(i*.05,still);
 assert.ok(tracker.anchor);assert.equal(tracker.segment,1);
 return tracker;
}
const tests={
 '单人与画面质量'(){
  assert.equal(measure({n:2},null,600,300).issue,'检测到多人');
  assert.equal(measure({n:0},null,600,300).issue,'未检测到人脸');
  const f=Array.from({length:478},()=>[.5,.5,.5,1]);
  const face={n:1,f,m:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],eyes:[0,0]};
  assert.equal(measure(face,null,600,300).issue,'人脸过小');
  f[234][0]=.37;f[454][0]=.63;f[10][1]=.22;f[152][1]=.78;
  const m=measure(face,null,600,300);assert.equal(m.yaw,0);assert.equal(m.shoulder,null);
  f[10][1]=1.1;assert.equal(measure(face,null,600,300).issue,'人脸超出画面');
 },
 '参考姿态需要足够稳定'(){
  const tr=new Tracker();
  for(let i=0;i<89;i++)tr.feed(i*.05,{...still,pitch:i%10>=5?-13:13});
  assert.equal(tr.anchor,null);assert.ok(tr.unsteady);
  for(let i=89;i<165;i++)tr.feed(i*.05,still);
  assert.ok(tr.anchor);assert.equal(tr.segment,1);
 },
 '相对角度、肩部位移和持续事件'(){
  const tr=stable();let s;
  for(let i=75;i<107;i++)s=tr.feed(i*.05,{...still,yaw:-23,pitch:13,lips:34,shoulder:{x:.69,y:.75,span:.45}});
  assert.ok(Math.abs(s.shift-20)<.01);assert.ok(Math.abs(s.head-23)<.01);
  for(const key of ['yaw','pitch','shift','lips'])assert.equal(tr.events.filter(e=>e.key===key).length,1);
  assert.equal(tr.feed(5.4,{...still,shoulder:null}).shift,null);
  tr.feed(5.45,{issue:'未检测到人脸'});
  assert.equal(tr.samples.get(54).issue,true);
 },
 '眨眼去重、长闭眼、时间跳转和丢帧'(){
  const tr=stable();
  tr.feed(3.75,{...still,closed:.75});tr.feed(3.85,still);
  assert.equal(tr.recentBlinks(4),1);
  tr.add(3.77,'blink');assert.equal(tr.recentBlinks(4),1);
  for(let i=80;i<100;i++)tr.feed(i*.05,{...still,closed:.7});
  tr.feed(5,still);assert.equal(tr.events.at(-1).key,'long');assert.equal(tr.recentBlinks(5),1);
  tr.feed(5.1,{...still,closed:.7});tr.feed(5.53,still);
  tr.discontinuity();tr.feed(7,{...still,closed:.7});tr.feed(7.1,still);
  assert.equal(tr.recentBlinks(7.2),1);assert.equal(tr.recentBlinks(38),0);
 },
 '中断后的自动校准'(){
  const tr=stable();
  for(let i=75;i<=135;i++)tr.feed(i*.05,{issue:'检测到多人'});
  assert.equal(tr.anchor,null);assert.ok(tr.events.some(e=>e.key==='lost'));
  for(let i=136;i<=220;i++)tr.feed(i*.05,still);
  assert.equal(tr.segment,2);assert.ok(tr.anchor);
  tr.autoReset=false;for(let i=221;i<300;i++)tr.feed(i*.05,{issue:'未检测到人脸'});assert.ok(tr.anchor);
 },
 '四路融合只使用有效数据并排除单路读数'(){
  assert.equal(combine([null,0,undefined,NaN]),null);
  assert.equal(combine([0,0,0,null]),0);
  assert.equal(combine([0,0,0,100]),50);
  assert.equal(combine([30,40,null,null]),Math.sqrt(1250));
 },
 '基频覆盖、谐波与静音'(){
  for(const rate of [44100,48000,96000]){
   for(const hz of [72,120,180,290,402]){
    const x=Float32Array.from({length:rate>64000?8192:4096},(_,i)=>.3*Math.sin(2*Math.PI*hz*i/rate)+.12*Math.sin(4*Math.PI*hz*i/rate)+.2);
    const y=analyzeWave(x,rate);assert.ok(Math.abs(y.pitch-hz)<1,'Hz '+hz+' => '+y.pitch);assert.ok(y.periodicity>.9);
   }
   assert.equal(analyzeWave(new Float32Array(4096),rate).pitch,null);
  }
 },
 '独立参考音高、静音切断与时间回退'(){
  const a=new Prosody(),play=(i,hz)=>a.update(i/25,{pitch:hz,periodicity:hz?1:0,db:hz?-18:-85});
  for(let i=0;i<27;i++)play(i,160);
  assert.equal(a.base,null);
  play(27,160);assert.equal(a.base,160);
  for(let i=28;i<42;i++)play(i,320);
  assert.equal(a.read(41/25).pitchDelta,12);
  for(let i=42;i<60;i++)play(i,null);
  assert.equal(a.read(59/25).pitch,null);assert.ok(a.read(59/25).quiet>.6);
  play(60,160);assert.ok(a.pause.seconds>.6);assert.equal(a.read(4),null);
  play(0,180);assert.equal(a.base,null);
 },
 '双眼虹膜、眼睑遮挡和手腕可见性'(){
  const f=Array.from({length:478},()=>[.5,.5]);
  for(const [a,b,c,d,e,x] of [[33,133,468,159,145,.3],[362,263,473,386,374,.6]]){
    f[a]=[x,.45];f[b]=[x+.1,.45];f[c]=[x+.056,.45];f[d]=[x+.05,.44];f[e]=[x+.05,.46];
  }
  assert.ok(Math.abs(irisLocation(f,1)[0]-.56)<1e-6);
  f[159]=f[145];assert.equal(irisLocation(f,1),null);
  const p=Array.from({length:33},()=>[.5,.8,0,.9]);
  p[11][0]=.65;p[12][0]=.35;p[15][3]=.2;p[16][1]=1.1;
  const limb=limbPosition(p,1);assert.ok(limb.points[0]);assert.equal(limb.points[2],null);assert.equal(limb.points[3],null);
  const s=new Sensors(),tr=stable();s.anchor={tilt:0};s.body({t:4,head:0,shift:0},limb,tr);
  p[13][0]+=.09;const r={t:4.4,head:0,shift:0};s.body(r,limbPosition(p,1),tr);assert.ok(Math.abs(r.arm-30)<1e-6);
 },
 '短时面部动作要求足够帧率、回落和正面姿态'(){
  function run(fps,head,lowDetail=false){
   const s=new Sensors(),tr=stable(),zero=Array(11).fill(0);s.anchor={actions:zero};
   for(let i=0;i<fps;i++){
    const a=zero.slice();a[0]=i/fps>.1&&i/fps<.33?.28:0;
    s.face({t:4+i/fps,head,closed:0,lowDetail},a,1/fps,tr);
   }
   return tr.events.filter(e=>e.key==='shortMove').length;
  }
  assert.equal(run(30,0),1);assert.equal(run(12,0),0);assert.equal(run(30,14),0);
  assert.equal(run(30,0,true),0);
 },
 '图像特征裁剪、缺失眼睛、颠倒检测与断点'(){
  const window=new ImageWindow();
  for(let i=0;i<=280;i++)window.feed(...fixture(i/30));
  const x=window.at(9.33);
  assert.ok(x&&x.body&&x.arms&&x.seconds>7.9);assert.ok(Object.keys(x.vector).length===53);
  assert.ok(x.vector.wristLXRange>0&&x.vector.browPulse>0);
  assert.ok(x.vector.ixRange>0&&x.vector.lipsStep>0&&x.vector.noseXRange>0);
  assert.ok(window.buffer.length<=84);
  window.feed(...fixture(24.2));assert.equal(window.at(24.2),null);
  window.feed(...fixture(4.2));assert.equal(window.buffer.length,1);
  const [t,f,p,ratio]=fixture(1);
  assert.ok(Number.isFinite(geometricFrame(t,f,p,ratio).ix));
  p[15][3]=.21;assert.equal(geometricFrame(t,f,p,ratio).wristLX,undefined);
  f[473]=[0,0];assert.equal(geometricFrame(t,f,p,ratio).ix,undefined);
  f[145]=[0,0];assert.equal(geometricFrame(t,f,p,ratio).turn,undefined);
  const [t2,f2,p2]=fixture(1);
  for(let i=0;i<f2.length;i++)f2[i]=[1-f2[i][0],1-f2[i][1]];
  assert.equal(geometricFrame(t2,f2,p2,1).turn,undefined);
  const regions=[];
  for(let i=0;i<44;i++){const r=geometricFrame(...fixture(i*.1,false));regions.push(r)}
  const noBody=imageDescriptor(regions,4.35);assert.equal(noBody.body,false);assert.equal(Object.keys(noBody.vector).length,27);
  assert.equal(imageDescriptor(regions.map(v=>({...v,ix:NaN})),4.35),null);
  assert.equal(imageDescriptor(regions.filter(r=>r.t<1||r.t>3),4.35),null);
  const poses=Array.from({length:45},(_,i)=>{const [t,f,p,ratio]=fixture(i/10);return geometricFrame(t,null,p,ratio)});
  const posture=imageDescriptor(poses,4.4);assert.ok(posture.body&&posture.arms&&!posture.eyes);
  assert.equal(Object.keys(posture.vector).length,26);
 },
 '标准化与裁剪的最终概率和训练端交叉验证'(){
  assert.ok(trained.idAudio);assert.equal(trained.idAudio.keys.length,26);
  assert.ok(trained.idAudio.keys.every(k=>/^c\d+s[35]$/.test(k)));
  for(const [name,m] of Object.entries(trained)){
    assert.ok(m.trainingGroups>=m.groups&&m.metrics.n>=m.groups&&m.metrics.n<=1568);
    assert.ok(m.folds.length===5&&m.metrics.brier<m.metrics.baseBrier);
    assert.ok(m.calibration[0]>0&&m.newQuestions.n===m.metrics.n);
    const x=Object.fromEntries(m.keys.map((k,i)=>[k,m.mean[i]+m.sd[i]*(i%17-8)*.41]));
    const len=m.nn.tscale.length;
    const series=Array.from({length:12},(_,a)=>Array.from({length:len},(_,b)=>Math.sin((a*len+b+1)*.37)*.3));
    const result=evaluateClassifier(m,x,series);
    assert.ok(Math.abs(result.altProb-m.checkOther)<1e-8,name+' challenger');
    assert.equal(result.prob,m.engine==='linear'?result.oldProb:result.altProb);
    if(m.engine==='temporal')assert.equal(evaluateClassifier(m,x).prob,null);
    assert.ok(result.clipped>0&&result.missing===0&&Math.abs(result.prob-m.checkProbability)<1e-8,name);
    assert.equal(evaluateClassifier(m,{}).missing,m.keys.length);
    assert.equal(m.keys.length,new Set(m.keys).size);
    assert.ok(!m.keys.some(k=>/participant|side$|filename|length|label|gender|question|id$|ethnic|truth|deception/i.test(k)));
  }
  assert.equal(scoreText(.003),'<1%');assert.equal(scoreText(.9999),'>99%');
 },
 '按有效输入切换分类器并拒绝异常值'(){
  const make=keys=>({keys,metrics:{bins:[],auc:.55},mean:keys.map(()=>0),weights:keys.map(()=>.5),sd:keys.map(()=>1),bias:0});
  const catalog={idAudio:make(['a']),idFace:make(['f']),idVisual:make(['f','b']),idFaceSpeech:make(['f','a']),idFusion:make(['f','b','a']),idFull:make(['a','f','b','h']),idMotion:make(['f','b','h'])};
  const face={vector:{f:1,b:1},body:true,seconds:7},voice={vector:{a:-1},seconds:4};
  const run=(f,v)=>selectPrediction(10,f,v,catalog);
  const full={...face,arms:true,vector:{...face.vector,h:1}};
  assert.equal(run(full,voice).studyModel,'idFull');assert.equal(run(full,{}).studyModel,'idMotion');
  assert.ok(!run(null,{}).studyModel);
  assert.equal(run(face,voice).studyModel,'idFusion');assert.equal(run(face,voice).studySeconds,4);
  assert.equal(run(face,{}).studyModel,'idVisual');assert.equal(run(null,voice).studyModel,'idAudio');
  assert.equal(run({...face,body:false},{}).studyModel,'idFace');
  assert.equal(run({...face,body:false},voice).studyModel,'idFaceSpeech');
  assert.equal(run(face,{vector:{a:Infinity}}).studyModel,'idVisual');
  assert.ok(!run(null,{vector:{a:99}}).studyModel);
  const mixed=make(['f','b','c2s3','c4s5']);
  assert.equal(evaluateClassifier(mixed,{f:0,b:0,c2s3:7,c4s5:0}).outside,true);
  assert.equal(selectPrediction(1,face,voice,{idAudio:catalog.idAudio}).studyModel,'idAudio');
 },
 '预训练声学窗口拒绝纯音与静音，跳转重置'(){
  for(const fs of [16000,44100,48000]){
   const voice=new AcousticWindow();
   const x=Float32Array.from({length:Math.ceil(fs*.04)},(_,i)=>.25*Math.sin(2*Math.PI*200*i/fs));
   for(let i=0;i<100;i++)voice.observe(i*.04,x,fs,i*.04,{pitch:200,periodicity:1,db:-18});
   assert.ok(voice.frames.length>100&&!voice.at(3.96).vector);
   voice.observe(17,x,fs,4,{pitch:null,db:-90});assert.ok(voice.frames.length<3);
   voice.reset();x.fill(0);
   for(let i=0;i<100;i++)voice.observe(i*.04,x,fs,i*.04,{pitch:null,periodicity:0,db:-90});
   assert.ok(!voice.at(3.96).vector);
  }
 },
 '导出、无有效采样与时间格式'(){
  const tr=stable();
  tr.add(0,'mark','=1+1, "小节"');
  const csv=makeCSV({samples:[...tr.samples.values()],events:tr.events});
  assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes("'=1+1, \"\"小节\"\""));
  assert.equal(stats([{issue:true}],[]).blink,null);
  assert.equal(precise(3670.5),'01:01:10.5');
 }
};
for(const [name,run] of Object.entries(tests)){run();console.log('PASS',name)}
console.log('测试完成',Object.keys(tests).length);
