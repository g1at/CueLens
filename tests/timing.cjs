'use strict';
const {chromium}=require('playwright-core');
const {guard,armFixture}=require('./videocheck.cjs');
const path=require('node:path'),{pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
   const p=await b.newPage({offline:true,viewport:{width:1440,height:950}});
   const errors=await guard(p,null);
   await p.goto(pathToFileURL(path.resolve(process.argv[2]||'CueLens.html')).href);
   await p.waitForFunction(()=>sourceType==='demo'&&sessionReady&&row);
   await armFixture(p);
   await p.evaluate(()=>{
     const before=predictWindow;
     window.timings=[];
     predictWindow=function(t){
       const t0=performance.now();
       const out=before(t);
       const dt=performance.now()-t0;
       if(out.studyModel==='idFull')window.timings.push([t,dt]);
       return out;
     };
   });
   await p.setInputFiles('#file',path.resolve('assets/demo.mp4'));
   await p.waitForFunction(()=>sourceType==='file'&&video.currentTime>28,null,{timeout:50000});
   await p.click('#toggle');await p.waitForTimeout(250);
   const r=await p.evaluate(()=>{
     const dt=window.timings.map(p=>p[1]),d=window.timings.slice(1).map((p,i)=>p[0]-window.timings[i][0]);
     return {n:dt.length,seconds:video.currentTime,readings:tracker.samples.size,first:window.timings[0]?.[0],
       median:quantile(dt,.5),p95:quantile(dt,.95),maximum:Math.max(...dt),deviceCalls:window.captureCalls,
       medianDelta:quantile(d,.5),p95Delta:quantile(d,.95),media:video.getVideoPlaybackQuality().totalVideoFrames};
   });
   assert.ok(r.n>=12);assert.ok(r.p95<450);assert.equal(r.deviceCalls,0);
   for(const ext of ['json','csv','html']){
     await p.click('#export');
     const [item]=await Promise.all([p.waitForEvent('download'),p.click('#'+ext+'Out')]);
     const file=await item.path();const raw=fs.readFileSync(file,'utf8');
     assert.ok(item.suggestedFilename().endsWith('.'+ext));
     if(ext==='json'){
       const d=JSON.parse(raw);
       assert.equal(d.version,4);
       assert.ok(d.samples.some(s=>s.studyEngine==='dense'&&s.experimentProbability===s.challengerProbability));
       assert.ok(!raw.includes('"landmarks"')&&!raw.includes('"nets"')&&!raw.includes('"weights"'));
     }else{
       assert.ok(raw.includes('旧版回归')&&raw.includes('候选模型'));
       if(ext==='html'){
          const tab=await b.newPage({offline:true});
          const reportErrors=await guard(tab,null);
          await tab.goto('data:text/html;charset=utf-8,'+encodeURIComponent(raw));
          assert.equal(await tab.locator('h1').innerText(),'多模态观察报告');
          assert.ok(await tab.locator('tbody tr').count()>1);
          assert.ok(raw.includes('分支神经网络')&&raw.includes('同档观察比例'));
          assert.deepEqual(reportErrors,[]);
          assert.equal(await tab.evaluate(()=>window.captureCalls),0);
          await tab.close();
       }
     }
   }
   assert.deepEqual(errors,[]);
   console.log('PASS: timing of full prediction windows and actual HTML, CSV and JSON downloads');
   console.log(JSON.stringify(r));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
