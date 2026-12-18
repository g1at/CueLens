const {chromium}=require('playwright-core'),path=require('path'),{pathToFileURL}=require('url');
const fs=require('fs'),assert=require('node:assert/strict');
const target=process.argv[2]||'CueLens.html';
(async()=>{
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+path.resolve('tests/fixtures/cam.mjpeg')]});
try{
 const p=await b.newPage({viewport:{width:1366,height:850},offline:true,acceptDownloads:true});
 const errors=[],requests=[];
 p.on('pageerror',e=>{errors.push(e.message);console.log('page ERROR',e)});
 p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('XNNPACK'))console.log('browser',m.text().slice(0,300))});
 p.on('request',req=>{if(/^https?:/.test(req.url()))requests.push(req.url())});
 p.on('dialog',async d=>d.accept());
 p.setDefaultTimeout(12500);
 const wait=(func,msecs=12500)=>p.waitForFunction(func,null,{timeout:msecs});
 const shot=async n=>p.screenshot({path:n+'.png',fullPage:true});
 const click=id=>p.click('#'+id);
 const evalIn=func=>p.evaluate(func);
 const status=()=>evalIn(()=>({type:sourceType,name:sourceName,t:video.currentTime,row:row?.state,head:row?.head,shift:row?.shift,samples:tracker.samples.size,events:tracker.events.length,fps:frames.length,streams:stream?.getTracks().length}));
 try{
 await p.goto(pathToFileURL(path.resolve(target)).href);
 await wait(()=>sessionReady&&tracker.anchor&&row?.shift!=null);
 console.log('demo calibrated',await status());
 await p.keyboard.press('b');await p.fill('#question','=1+1 <sample> “问题一”');await click('save');
 await wait(()=>tracker.events.some(e=>e.key==='pitch'));
 await click('toggle');
 await p.waitForTimeout(230);
 console.log('demo paused',await status());
 await shot('paused');
 await click('show');assert.equal(await evalIn(()=>layer),2);
 await click('show');assert.equal(await evalIn(()=>layer),0);
 await click('show');assert.equal(await evalIn(()=>layer),1);
 await p.click('#events .row');
 await p.waitForTimeout(250);
 console.log('event seek',await status());
 assert.ok(await evalIn(()=>video.paused&&Math.abs(video.currentTime-tracker.events.at(-1).t)<.12));
 await p.selectOption('#filter','mark');
 assert.equal(await p.locator('.record').count(),1);
 await p.click('.edit');await p.fill('#question','=1+1 <svg/onload=alert(0)>\n问题 "一"');await click('save');
 await p.selectOption('#filter','all');
 await p.selectOption('#group','face');await p.selectOption('#window','all');await p.hover('#graph');await shot('hover');
 await click('settings');await p.selectOption('#level','high');await click('saveSettings');
 assert.equal(await evalIn(()=>tracker.level),'high');
 await click('toggle');await wait(()=>video.currentTime>8.4);
 await p.keyboard.press('b');await p.fill('#question','第二个问题');await p.keyboard.press('Enter');await click('toggle');await p.waitForTimeout(200);
 for(const ext of ['html','csv','json']){
   await click('export');
   const download=p.waitForEvent('download');
   await click(ext+'Out');
   const d=await download;await d.saveAs('testout.'+ext);
   console.log('export',ext,fs.statSync('testout.'+ext).size);
 }
 const obj=JSON.parse(fs.readFileSync('testout.json','utf8'));
 assert.equal(obj.events.filter(v=>v.key==='mark').length,2);
 assert.ok(obj.samples.length>53&&obj.samples[0].t<.25);
 assert.equal(JSON.stringify(obj).includes('landmarks'),false);
 const csv=fs.readFileSync('testout.csv','utf8');assert.ok(csv.startsWith('\uFEFF'));assert.ok(csv.includes("'=1+1"));
 const h=fs.readFileSync('testout.html','utf8');assert.ok(!h.includes('<svg/onload'));assert.ok(h.includes('问题'));
 const review=await b.newPage({viewport:{width:1100,height:940},offline:true});
 await review.goto(pathToFileURL(path.resolve('testout.html')).href);
 assert.equal(await review.locator('table').count(),2);
 await review.screenshot({path:'review.png',fullPage:true});await review.close();
 await click('calibrate');await p.waitForTimeout(250);assert.equal(await evalIn(()=>tracker.anchor),null);
 await click('toggle');await wait(()=>tracker.segment===2);
 console.log('calibration reset',await status());
 for(const [name,expected] of [['duo.mp4','检测到多人'],['blank.mp4','未检测到人脸'],['portrait.webm','姿态平稳']]){
   await p.setInputFiles('#file',path.resolve('tests/fixtures',name));
   await p.waitForFunction(([name,expected])=>sourceName===name&&row?.state===expected,[name,expected]);
   console.log(name,await status());await p.waitForTimeout(400);await shot(name);
 }
 await p.keyboard.press('Space');await p.waitForTimeout(220);
 await click('camera');
 await wait(()=>sourceType==='camera'&&sessionReady&&row);
 console.log('camera started',await status());
 assert.equal(await evalIn(()=>stream.getAudioTracks().length),0);
 await evalIn(()=>window.testTrack=stream.getVideoTracks()[0]);
 await wait(()=>tracker.anchor&&row?.head!=null);
 await click('mirror');await shot('cam');await click('mark');await click('save');
 console.log('camera calibrated',await status());
 await click('camera');
 await wait(()=>endedCam&&!sessionReady&&!stream);
 console.log('camera stopped',await status(),await evalIn(()=>window.testTrack.readyState));
 assert.equal(await evalIn(()=>window.testTrack.readyState),'ended');
 assert.equal(await p.isDisabled('#export'),false);
 await click('example');await wait(()=>sourceType==='demo'&&sessionReady&&row);
 await p.waitForTimeout(350);
 assert.equal(await evalIn(()=>tracker.events.filter(e=>e.key==='mark').length),0);
 await click('help');await p.keyboard.press('Escape');await click('credit');await p.keyboard.press('Escape');
 const bad=await p.evaluate(()=>document.body.scrollWidth>innerWidth);
 assert.equal(bad,false);
 assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
 console.log('PASS: file imports, offline models, exports, calibration, events, camera lifecycle, sources, network');
 }catch(e){
  console.error('FAILED',e.message,await status(),await p.locator('#toast').textContent());
  await shot('fail');throw e;
 }
}finally{await b.close()}
})();
