'use strict';
// Isolated playback and simulated media devices only. Check that the automated
// choice of a trained model follows each available input, even after changes.
const {chromium}=require('playwright-core'),path=require('path'),fs=require('fs'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
(async()=>{
  process.chdir(require('node:path').resolve(__dirname,'..'));
  const b=await chromium.launch({channel:process.argv[3]||'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+path.resolve('tests/fixtures/cam.mjpeg'),'--use-file-for-fake-audio-capture='+path.resolve('tests/fixtures/fixtureSpeech.wav')]});
  try{
    const p=await b.newPage({viewport:{width:1280,height:944},offline:true});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('request '+r.url())});
    p.on('dialog',d=>d.accept());
    const ev=f=>p.evaluate(f),wait=(f,n=19000)=>p.waitForFunction(f,null,{timeout:n}),click=s=>p.click('#'+s);
    const models=async(from=0)=>p.evaluate(start=>[...new Set(tracker.range(start,video.currentTime).filter(s=>s.studyModel).map(s=>s.studyModel))],from);
    async function health(){
      const r=await ev(()=>{
        const t=row?.t||0,v=studyImage.at(t),a=studyVoice.at(t);
        const models=Object.fromEntries(Object.entries(trained).map(([k,m])=>{
          const s=evaluateClassifier(m,{...v?.vector,...a.vector});
          return [k,[Number(s.scale.toFixed(2)),s.clipped,s.missing]];
        }));
        return {file:sourceName,time:t,status:row?.studyStatus,face:!!v?.vector,body:v?.body,eyes:studyImage.buffer.filter(s=>finite(s.ix)).length,
          voice:!!a.vector,sensor:!!mic,models,selection:row?.studyModel};
      });
      console.log(r);
    }
    try{
      await p.goto(pathToFileURL(path.resolve(process.argv[2]||'CueLens.html')).href);
      await wait(()=>sessionReady&&row&&sourceType==='demo');
      const keys=await ev(()=>Object.keys(trained));
      const can=k=>keys.includes(k);
      await p.setInputFiles('#file',path.resolve('assets/demo.mp4'));
      await wait(()=>sourceType==='file'&&video.currentTime>=6.7&&tracker.anchor);
      await health();
      await wait(()=>!!studyImage.at(row.t)?.body);
      const av=can('idFusion')?'idFusion':can('idFaceSpeech')?'idFaceSpeech':'idAudio';
      await p.waitForFunction(k=>tracker.range(0,video.currentTime).some(x=>x.studyModel===k),av,{timeout:18000});
      assert.ok((await models()).includes(av));await click('toggle');
      await click('probabilityPanel');
      assert.ok(await ev(()=>$('resultsTable').querySelector('.modelCard').innerText.includes('留出不同的参与者')));
      await p.locator('#resultsTable summary').first().click();
      assert.ok(await ev(()=>$('resultsTable').querySelector('details').innerText.includes('预测范围')));
      if(keys.length>1){
        await p.selectOption('#modelPicker',String(keys.length-1));
        assert.ok(await ev(()=>$('resultsTable').lastElementChild.hidden===false&&$('resultsTable').firstElementChild.hidden===true));
      }
      await click('close');
      await click('settings');await p.uncheck('#pose');await click('saveSettings');
      await click('toggle');
      const off=await ev(()=>video.currentTime);
      await p.waitForFunction(t=>video.currentTime>t+3.8,off);
      await health();const changed=await models(off+.65);
      assert.ok(!changed.some(k=>['idFull','idFusion','idMotion','idVisual','idArms','idShoulders'].includes(k)));
      assert.ok(changed.includes(can('idFaceSpeech')?'idFaceSpeech':'idAudio'));
      await click('settings');await p.check('#pose');await click('saveSettings');
      await p.setInputFiles('#file',path.resolve('tests/fixtures/silent.mp4'));
      await wait(()=>sourceName==='silent.mp4'&&tracker.anchor&&video.currentTime>5.85);
      await health();
      const silent=await models();
      assert.ok(silent.every(k=>['idVisual','idFace','idMotion','idArms','idShoulders'].includes(k)));
      if(can('idVisual')||can('idFace')||can('idShoulders'))assert.ok(silent.length);
      if(silent.length){
        assert.ok(await ev(()=>!KEY_SOUND.has(row?.studyModel)));
        if(await ev(()=>row?.studyModel&&trained[row.studyModel].metrics.auc<.6)){
          assert.ok(await ev(()=>$('predictionNote').textContent.includes('接近随机')));
        }
      }
      if(can('idFace')){
        await click('settings');await p.uncheck('#pose');await click('saveSettings');
        await wait(()=>row?.studyModel==='idFace',8000);await health();
        await click('settings');await p.check('#pose');await click('saveSettings');
      }
      await click('speed');await p.waitForTimeout(340);
      assert.ok(await ev(()=>!$('probabilityPanel').classList.contains('predicted')&&video.playbackRate!==1));
      for(const name of ['blank.mp4','duo.mp4']){
        await p.setInputFiles('#file',path.resolve('tests/fixtures',name));
        await p.waitForFunction(n=>sourceName===n&&row?.issue&&video.currentTime>1,name);
        assert.ok(await ev(()=>!$('probabilityPanel').classList.contains('predicted')&&studyImage.buffer.length===0));
        assert.deepEqual(await models(),[]);
      }
      await click('cameraAV');
      await wait(()=>sessionReady&&sourceType==='camera'&&tracker.anchor&&mic&&video.currentTime>7);
      await health();
      await p.waitForFunction(k=>tracker.range(0,video.currentTime).some(r=>r.studyModel===k),av,{timeout:16000});
      await ev(()=>{window.testVideo=stream.getVideoTracks()[0];window.testMic=mic.getAudioTracks()[0]});
      await click('audioAction');await wait(()=>!mic&&window.testMic.readyState==='ended');
      const muted=await ev(()=>video.currentTime);
      await p.waitForTimeout(1500);
      assert.ok(!(await models(muted+.3)).some(k=>k==='idAudio'||k==='idFusion'||k==='idFull'||k==='idFaceSpeech'));
      if(can('idVisual')||can('idFace'))assert.ok((await models(muted+.3)).length>0);
      assert.ok(await ev(()=>window.testVideo.readyState==='live'));
      await health();await click('camera');await wait(()=>endedCam&&window.testVideo.readyState==='ended');
      assert.deepEqual(errors,[]);console.log('PASS: automatic input selection, no stale measurements, no requests');
    }catch(e){
      await health();console.log('models in use',await models(),errors);await p.screenshot({path:'modality-failure.png',fullPage:true});throw e;
    }
  }finally{await b.close()}
})();
