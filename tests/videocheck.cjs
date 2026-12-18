'use strict';
// Only file playback. A call to capture hardware or a window fails the test.
const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
process.chdir(require('node:path').resolve(__dirname,'..'));
async function guard(p,origin){
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url())&&(!origin||new URL(r.url()).origin!==origin))errors.push(r.url())});
 p.on('dialog',d=>d.accept());p.setDefaultTimeout(18000);
 await p.addInitScript(()=>{
   window.captureCalls=0;
   if(navigator.mediaDevices)for(const k of ['getUserMedia','getDisplayMedia']){
     Object.defineProperty(navigator.mediaDevices,k,{configurable:true,value:()=>{window.captureCalls++;throw Error('No device calls permitted')}});
   }
 });
 return errors;
}
async function armFixture(p){
  // Only the detector's joint outputs are simulated, not probabilities.
  await p.evaluate(()=>{
    window.testArms=true;
    const original=measure;
    measure=function(d,p,w,h){
      if(window.testArms&&sourceType==='file'&&p?.[11]&&p[12]){
        const sx=Math.abs(p[11][0]-p[12][0]),sy=sx*w/h;
        for(let i=0;i<2;i++){
          const [x,y]=p[11+i],sign=i?-1:1,a=d.t*2.4+i*.8;
          p[13+i]=[x+sx*(.052*sign+.018*Math.sin(a)),y+sy*(.215+.016*Math.cos(a)),0,.98];
          p[15+i]=[x+sx*(-.245*sign+.034*Math.cos(a)),y+sy*(.012+.028*Math.sin(a)),0,.97];
        }
      }
      return original(d,p,w,h);
    };
  });
}
async function run(){
 const b=await chromium.launch({channel:process.argv[3]||'chrome',headless:true});
 try{
  const p=await b.newPage({offline:true,viewport:{width:1440,height:970}});
  const errors=await guard(p,null);
  const ev=f=>p.evaluate(f),wait=f=>p.waitForFunction(f),click=k=>p.click('#'+k);
  const shot=key=>p.screenshot({path:'v4-'+key+'.png',fullPage:true});
  try{
    await p.goto(pathToFileURL(path.resolve(process.argv[2]||'CueLens.html')).href);
    await wait(()=>sessionReady&&sourceType==='demo'&&row);
    await click('advisorButton');assert.ok(await ev(()=>!bridgeInfo&&$('inside').innerText.includes('单文件离线模式')));
    await p.check('#compareLive');await click('apiSave');await shot('offline');
    await p.setInputFiles('#file',path.resolve('assets/demo.mp4'));
    await wait(()=>sourceType==='file'&&video.currentTime>=6.2&&row?.studyModel==='idFusion');
    const baseline=await ev(()=>[row.studyEngine,finite(row.oldProbability),finite(row.challengerProbability),row.experimentProbability===row.oldProbability]);
    assert.deepEqual(baseline,['linear',true,true,true]);
    await click('toggle');await p.waitForTimeout(200);
    assert.ok(await ev(()=>$('oldReading').textContent.includes('✓')&&$('newReading').textContent.includes('%')));
    await shot('scores');
    for(const w of [1366,970,790,470,390,350,320]){
      await p.setViewportSize({width:w,height:855});
      assert.ok(await ev(()=>document.documentElement.scrollWidth<=innerWidth),'page overflow '+w);
      if([390,320].includes(w))await shot(w);
      for(const id of ['methods','advisorButton']){
        await click(id);
        assert.ok(await ev(()=>$('inside').scrollWidth<=$('inside').clientWidth+2),'dialog overflow '+w+' '+id);
        if(id==='methods')assert.ok(await ev(()=>$('inside').innerText.includes('换人换题')));
        if(w===390&&id==='methods')await shot('table390');
        await click('close');
      }
    }
    await p.setViewportSize({width:1440,height:1020});
    await armFixture(p);
    await click('toggle');
    await wait(()=>row?.studyModel==='idFull'&&$('newReading').textContent.includes('✓'));
    await p.waitForTimeout(1250);await click('toggle');await p.waitForTimeout(230);
    const results=await ev(()=>{
      const snap=snapshot(),samples=snap.samples.filter(a=>finite(a.experimentProbability)),full=samples.filter(a=>a.studyModel==='idFull');
      return {models:[...new Set(samples.map(s=>s.studyModel))],engines:[...new Set(samples.map(s=>s.studyEngine))],
        windows:new Set(full.map(s=>s.studyAt)).size,all:full.every(s=>s.studyEngine==='dense'&&s.experimentProbability===s.challengerProbability),
        diff:full.some(s=>Math.abs(s.experimentProbability-s.oldProbability)>.001),csv:makeCSV(snap).includes('旧版回归'),
        html:reportHTML(snap).includes('实验'),safe:!/"(vector|series|featuresRaw|landmarks|token|weights|nets|apiKey)"/.test(JSON.stringify(snap))};
    });
    console.log('Video playback with synthetic elbow and wrist coordinates',results);
    assert.ok(results.windows>=2&&results.all&&results.diff&&results.csv&&results.html&&results.safe);
    await click('methods');await shot('methods');
    assert.ok(await ev(()=>$('inside').innerText.includes('分支神经网络')));
    await click('close');await ev(()=>position(38));
    await wait(()=>!video.seeking&&row&&row.t>37.5);assert.ok(await ev(()=>!finite(row.experimentProbability)));
    await click('toggle');await wait(()=>video.currentTime>42&&!!row?.studyModel);
    await click('speed');assert.equal(await ev(()=>$('probabilityPanel').classList.contains('predicted')),false);
    await p.setInputFiles('#file',path.resolve('tests/fixtures/silent.mp4'));
    await wait(()=>sourceName==='silent.mp4'&&row?.studyModel==='idMotion');
    assert.ok(await ev(()=>row.studyEngine==='linear'&&finite(row.challengerProbability)));
    await ev(()=>{window.testArms=false});
    await wait(()=>row?.studyModel==='idVisual');
    for(const key of ['blank.mp4','duo.mp4']){
      await p.setInputFiles('#file',path.resolve('tests/fixtures',key));
      await p.waitForFunction(k=>sourceName===k&&row?.issue&&video.currentTime>1,key);
      assert.ok(await ev(()=>!finite(row.experimentProbability)&&!$('newReading').textContent.includes('%')));
    }
    assert.equal(await ev(()=>window.captureCalls),0);assert.deepEqual(errors,[]);
    console.log('PASS: local video, side-by-side predictions, switch, blanks, seek, exports and layout, zero hardware or network calls');
  }catch(e){
    console.log('video check state',await ev(()=>({file:sourceName,mediaTime:video.currentTime,key:row?.studyModel,issue:row?.issue,status:row?.studyStatus,arms:studyImage.buffer.filter(r=>finite(r.wristLY)).length})),errors);
    await shot('error');throw e;
  }
 }finally{await b.close()}
}
module.exports={guard,armFixture};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
