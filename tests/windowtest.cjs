const {chromium}=require('playwright-core'),path=require('path'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'chrome',headless:true});
try{
 const p=await b.newPage({viewport:{width:1280,height:760},offline:true});
 const errors=[];
 p.on('pageerror',e=>{console.log(e.message);errors.push(e)});
 p.on('dialog',d=>d.accept());
 const ev=f=>p.evaluate(f),wait=async f=>p.waitForFunction(f,null,{timeout:10000}),click=s=>p.click('#'+s),shot=async n=>p.screenshot({path:n+'.png',fullPage:true});
 // No real capture devices or windows. Feed the embedded video to a MediaStream.
 await p.addInitScript(()=>{
   window.captureResult='cancel';
   navigator.mediaDevices.getDisplayMedia=async options=>{
     window.captureOptions=options;
     if(window.captureResult==='cancel')throw new DOMException('Cancelled','NotAllowedError');
     const v=document.createElement('video');v.muted=true;v.playsInline=true;v.loop=true;
     v.src=document.getElementById('video').src;await v.play();window.sourceVideo=v;
     const stream=v.captureStream();const track=stream.getVideoTracks()[0];
     window.captureTrack=track;
     const original=track.getSettings.bind(track);track.getSettings=()=>({...original(),displaySurface:window.captureResult});
     return stream;
   };
   navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Cancelled','NotAllowedError')};
 });
 await p.goto(pathToFileURL(path.resolve(process.argv[2]||'CueLens.html')).href);
 await wait(()=>sessionReady&&row);
 await click('camera');await wait(()=>$('toast').textContent.includes('摄像头权限'));
 await click('share');await wait(()=>$('toast').textContent.includes('取消选择'));
 assert.equal(await ev(()=>sourceType),'demo');
 await ev(()=>window.captureResult='monitor');await click('share');
 await wait(()=>window.captureTrack?.readyState==='ended');
 assert.equal(await ev(()=>sourceType),'demo');
 await ev(()=>window.captureResult='window');await click('share');
 await wait(()=>sourceType==='window'&&tracker.anchor);
 assert.equal(await ev(()=>window.captureOptions.audio),true);
 assert.equal(await ev(()=>mirrored),false);
 assert.equal(await ev(()=>stream.getAudioTracks().length),1);
 await wait(()=>speech.base>0&&row?.baselineHz>0);
 await shot('window');
 await ev(()=>{const tr=stream.getAudioTracks()[0];tr.stop();tr.dispatchEvent(new Event('ended'))});
 await wait(()=>!meter&&audioHint==='共享音频已停止'&&!endedCam&&row?.channels<4);
 await click('share');await wait(()=>endedCam&&!stream);
 assert.equal(await ev(()=>window.captureTrack.readyState),'ended');
 await click('example');await wait(()=>sourceType==='demo'&&sessionReady&&row);
 await click('share');await wait(()=>sourceType==='window'&&sessionReady&&row);
 await ev(()=>{window.captureTrack.stop();window.captureTrack.dispatchEvent(new Event('ended'))});
 await wait(()=>endedCam&&stream===null);
 assert.equal(await p.isDisabled('#export'),false);
 await shot('ended');
 await click('example');await wait(()=>sourceType==='demo'&&row&&sessionReady);
 await p.setInputFiles('#file',{name:'invalid.mp4',mimeType:'video/mp4',buffer:Buffer.from('bad file')});
 await wait(()=>$('toast').textContent.includes('无法读取'));
 assert.equal(await ev(()=>sourceType),'demo');
 await click('speed');assert.equal(await ev(()=>video.playbackRate),1.25);
 await click('full');await wait(()=>document.fullscreenElement);await click('full');await wait(()=>!document.fullscreenElement);
 const bb=await p.locator('#seek').boundingBox();
 await p.mouse.click(bb.x+bb.width*.62,bb.y+2);await p.waitForTimeout(450);
 console.log('seek and playback',await ev(()=>[video.currentTime,row?.t,video.paused,scrubbing]));
 assert.ok(await ev(()=>video.currentTime>30&&video.currentTime<33&&video.paused&&!scrubbing));
 await p.keyboard.press('Space');await p.waitForTimeout(500);
 console.log('keyboard after seek',await ev(()=>[video.currentTime,row?.t,video.paused]));
 assert.ok(await ev(()=>!video.paused&&video.currentTime>32));
 await shot('seek');
 assert.deepEqual(errors,[]);
 console.log('PASS: mocked window share/cancel/external stop, denied camera, bad file retained, fullscreen, scrubbing');
}finally{await b.close()}
})();
