const {chromium}=require('playwright-core'),path=require('path'),{pathToFileURL}=require('url');
const fs=require('fs');
const assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'chrome',headless:true});
try{
 const p=await b.newPage({viewport:{width:1440,height:1024},offline:true});
 const errors=[];
 await p.addInitScript(()=>{
   window.hardwareRequests=0;
   if(navigator.mediaDevices)for(const method of ['getUserMedia','getDisplayMedia']){
     Object.defineProperty(navigator.mediaDevices,method,{value:()=>{window.hardwareRequests++;throw Error('Capture disabled')}});
   }
 });
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('request '+r.url())});
 await p.goto(pathToFileURL(path.resolve(process.argv[2]||'CueLens.html')).href);
 await p.waitForFunction(()=>sessionReady&&row);
 await p.evaluate(()=>{window.extended=[];const fn=tracker.feed.bind(tracker);tracker.feed=(t,m)=>{window.extended.push({t,...m});return fn(t,m)}});
 await p.waitForFunction(()=>video.currentTime>=25,null,{timeout:45000});
 await p.screenshot({path:'long25.png'});
 await p.waitForFunction(()=>video.ended,null,{timeout:50000});
 await p.waitForTimeout(350);
 const results=await p.evaluate(()=>({data:snapshot(),raw:window.extended}));
 fs.writeFileSync('long.json',JSON.stringify(results));
 console.log('finished',results.data.samples.length,'samples',results.data.events.length,'events');
 assert.ok(results.data.samples.length>100);
 assert.ok(results.data.events.some(e=>e.key==='base'));
 assert.ok(!results.data.samples.some(s=>s.studyModel||Number.isFinite(s.experimentProbability)));
 await p.screenshot({path:'longend.png',fullPage:true});
 await p.click('#bigPlay');await p.waitForFunction(()=>video.currentTime>.6&&video.currentTime<5&&!video.ended&&row);
 assert.equal(await p.evaluate(()=>window.hardwareRequests),0);
 assert.deepEqual(errors,[]);console.log('PASS: full demo playback and restart, no label prediction for the example');
}finally{await b.close()}
})();
