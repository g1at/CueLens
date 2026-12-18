'use strict';
const {chromium}=require('playwright-core'),path=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
const fs=require('fs');
(async()=>{
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+path.resolve('tests/fixtures/cam.mjpeg'),'--use-file-for-fake-audio-capture='+path.resolve('tests/fixtures/virtual.wav')]});
try{
 const p=await b.newPage({viewport:{width:1366,height:840},offline:true});
 const errors=[],outbound=[];
 p.on('pageerror',e=>{console.log('ERROR',e.message);errors.push(e.message)});
 p.on('request',r=>{if(/^https?:/i.test(r.url()))outbound.push(r.url())});
 p.on('dialog',d=>d.accept());p.setDefaultTimeout(12000);
 const ev=f=>p.evaluate(f),wait=async f=>p.waitForFunction(f,null,{timeout:14000}),click=s=>p.click('#'+s),shot=async n=>p.screenshot({path:n+'.png',fullPage:true});
 const summary=()=>ev(()=>({type:sourceType,t:video.currentTime,tracks:tempCapture?.getAudioTracks().length,speech:speech.base,samples:tracker.samples.size,current:row?.pitchHz,c:row?.channels,audio:audioHint,context:context?.state}));
 try{
 await p.goto(pathToFileURL(path.resolve(process.argv[2]||'CueLens.html')).href);
 await wait(()=>sessionReady&&row);
 await p.setInputFiles('#file',path.resolve('tests/fixtures/tones.mp4'));
 await wait(()=>sourceName==='tones.mp4'&&video.currentTime>=6.8);
 console.log('tones',await summary());
 const result=await ev(()=>{const take=(a,b)=>tracker.range(a,b).map(v=>v.pitchHz);return {p1:quantile(take(.8,3.8)),p2:quantile(take(5.45,6.65)),nonSilent:take(4.4,4.95).filter(finite).length,channels:tracker.range(5.3,6.5).filter(r=>r.channels===4).length,peaks:tracker.events.map(e=>e.key),noise:tracker.range(4.4,4.95).map(x=>x.volume)}});
 console.log('measured',result);
 assert.ok(Math.abs(result.p1-160)<2&&Math.abs(result.p2-270)<2);assert.equal(result.nonSilent,0);assert.ok(result.channels>0);
 await p.click('[data-key="pitchHz"]');assert.equal(await ev(()=>$('group').value),'pitch');
 await shot('tones');
 await click('methods');await p.keyboard.press('Escape');
 await wait(()=>video.ended);
 await click('bigPlay');await p.waitForTimeout(1700);console.log('replay',await summary());
 assert.ok(await ev(()=>Math.abs(row?.pitchHz-160)<2&&speech.base>0));
 await p.setInputFiles('#file',path.resolve('tests/fixtures/silent.mp4'));
 await wait(()=>sourceName==='silent.mp4'&&video.currentTime>4);
 console.log('no soundtrack',await summary());
 assert.ok(await ev(()=>!row.pitchHz&&row.voiceMove==null&&row.channels<=3));
 await click('camera');await wait(()=>sourceType==='camera'&&sessionReady&&row);
 assert.ok(await ev(()=>mic==null&&stream.getAudioTracks().length===0));
 await click('audioAction');await wait(()=>mic&&speech.base>50);
 await ev(()=>window.fakeMic=mic.getAudioTracks()[0]);console.log('simulated camera+mic',await summary());
 await click('audioAction');assert.equal(await ev(()=>window.fakeMic.readyState),'ended');
 await p.waitForTimeout(330);assert.ok(await ev(()=>row?.pitchHz==null));
 await click('audioAction');await wait(()=>mic&&speech.base>50);await ev(()=>window.fakeMic=mic.getAudioTracks()[0]);
 await click('camera');assert.equal(await ev(()=>window.fakeMic.readyState),'ended');
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
 console.log('PASS: tones, silence, replay, missing track, mic permission and end, offline');
 }catch(e){console.error('failed',e.message,await summary());await shot('audioFailed');throw e}
}finally{await b.close()}
})();
