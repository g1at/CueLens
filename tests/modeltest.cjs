'use strict';
const {chromium}=require('playwright-core'),path=require('path'),fs=require('fs'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:process.argv[3]||'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+path.resolve('tests/fixtures/cam.mjpeg'),'--use-file-for-fake-audio-capture='+path.resolve('tests/fixtures/fixtureSpeech.wav')]});
 try{
  const p=await b.newPage({viewport:{width:1440,height:1000},offline:true});
  const errors=[],external=[];
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
  p.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())});
  p.on('dialog',d=>d.accept());
  p.setDefaultTimeout(15000);
  const ev=f=>p.evaluate(f),wait=(f,n=16000)=>p.waitForFunction(f,null,{timeout:n}),click=s=>p.click('#'+s),shot=file=>p.screenshot({path:file+'.png',fullPage:true});
  const summary=()=>ev(()=>({source:sourceType,t:video.currentTime,hz:row?.pitchHz,issue:row?.issue,status:row?.studyStatus,
    sr:context?.sampleRate,samples:tracker.samples.size,model:row?.studyModel,measurements:studyVoice.frames.length,
    label:$('probability').textContent,detail:$('modelDetail').textContent,n:tracker.range(0,video.currentTime).filter(r=>finite(r.experimentProbability)).length}));
  try{
    await p.goto(pathToFileURL(path.resolve(process.argv[2]||'CueLens.html')).href);
    await wait(()=>sessionReady&&row&&tracker.anchor);
    assert.equal(await ev(()=>row.experimentProbability),undefined);
    console.log('demo',await summary());await shot('welcome');
    await click('methods');assert.ok(await ev(()=>$('resultsTable').children.length>0));await shot('validation');await click('close');
    // Independent synthetic voice track. Exercises code only, never used as a labelled training record.
    await p.setInputFiles('#file',path.resolve('assets/demo.mp4'));
    await wait(()=>sourceType==='file'&&video.currentTime>5.5);
    console.log('first',await summary());
    await wait(()=>tracker.range(3,video.currentTime).some(s=>finite(s.experimentProbability)),20000);
    await wait(()=>video.currentTime>11.5);
    await click('toggle');await p.waitForTimeout(280);
    assert.ok(await ev(()=>$('modelWindow').textContent.includes('秒')&&!$('modelWindow').hidden));
    await click('probabilityPanel');
    assert.ok(await ev(()=>$('resultsTable').querySelector('.modelCard').innerText.includes('当前')));
    assert.ok(await ev(()=>[...$('resultsTable').querySelectorAll('.modelCard')].every(card=>{
       const total=[...card.querySelectorAll('.inputBands b')].reduce((sum,b)=>sum+Number(b.textContent),0);
       return card.querySelector('p').textContent.includes(total+' 项特征');
    })));
    await shot('currentModel');await click('close');
    const out=await ev(()=>{const s=snapshot(),r=s.samples.filter(x=>Number.isFinite(x.experimentProbability)),g=r.map(x=>x.experimentProbability);return {n:r.length,levels:new Set(g).size,min:Math.min(...g),max:Math.max(...g),models:Object.keys(s.models),
      modelInputs:[...new Set(r.map(x=>x.studyModel))],raw:JSON.stringify(s).includes('landmarks'),csv:makeCSV(s).includes('实验虚假标签概率'),html:reportHTML(s).includes('同档观察比例')}})
    console.log('predictions',out);assert.ok(out.n>8&&out.levels>=2&&out.min>=0&&out.max<=1&&out.csv&&out.html&&!out.raw);
    await shot('scoring');
    for(const w of [1160,940,791,660,390,320]){
      await p.setViewportSize({width:w,height:860});const overflow=await ev(()=>document.documentElement.scrollWidth-innerWidth);
      assert.equal(overflow,0,'page overflow '+w);
      assert.ok(await ev(()=>$('probabilityPanel').scrollHeight<=$('probabilityPanel').clientHeight+1));
      if(w===320){
        await click('methods');
        assert.ok(await ev(()=>$('inside').scrollWidth<=$('inside').clientWidth+2));
        await click('close');
      }
      if(w===390||w===940)await shot('model'+w);
    }
    await p.setViewportSize({width:1366,height:820});
    await ev(()=>position(39));
    await wait(()=>Math.abs(video.currentTime-39)<.3&&!video.seeking&&row&&row.t>=38);
    assert.ok(await ev(()=>!finite(row.experimentProbability)));await click('toggle');
    await wait(()=>video.currentTime>43.5);
    console.log('post-seek',await summary());
    await click('camera');await wait(()=>sourceType==='camera'&&sessionReady&&tracker.anchor&&video.currentTime>5);
    console.log('camera',await summary());assert.ok(await ev(()=>!mic&&stream.getAudioTracks().length===0));
    await click('audioAction');await wait(()=>mic&&speech.base>40,18000);
    await p.waitForTimeout(5000);console.log('microphone',await summary());
    await wait(()=>tracker.range(0,video.currentTime).some(s=>s.studyModel&&KEY_SOUND.has(s.studyModel)),17000);
    await click('camera');await wait(()=>!mic&&!stream&&endedCam);
    assert.ok(await ev(()=>$('probability').textContent==='已停止'));
    assert.ok(await ev(()=>$('modelWindow').hidden&&$('probBar').hidden));
    await click('cameraAV');await wait(()=>sourceType==='camera'&&sessionReady&&mic&&tracker.anchor&&row?.studyModel,22000);
    await ev(()=>{window.camTracks=[...stream.getTracks(),...mic.getTracks()]});
    assert.ok(await ev(()=>stream.getAudioTracks().length===1));
    await click('audioAction');await wait(()=>!mic&&stream&&stream.getVideoTracks()[0].readyState==='live');
    await click('camera');await wait(()=>!stream&&endedCam);
    assert.ok(await ev(()=>window.camTracks.every(tr=>tr.readyState==='ended')));
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    console.log('PASS: offline pretrained model, repeated live inference, seek, simulated hardware, report, mobile');
  }catch(e){console.log('failure state',await summary());await shot('failure');throw e}
 }finally{await b.close()}
})();
