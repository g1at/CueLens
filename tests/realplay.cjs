'use strict';
const {chromium}=require('playwright-core'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'), {guard}=require('./videocheck.cjs');
async function main(){
 const channel=process.argv[3]||'msedge',b=await chromium.launch({channel,headless:true});
 try{
   const p=await b.newPage({offline:true,viewport:{width:1420,height:950}});
   const errors=await guard(p,null);
   await p.goto(pathToFileURL(path.resolve(process.argv[4]||'CueLens.html')).href);
   await p.waitForFunction(()=>sessionReady&&row);
   await p.click('#advisorButton');await p.check('#compareLive');await p.click('#apiSave');
   await p.evaluate(()=>{
     const f=predictWindow;window.stats=[];
     const measureReal=measure;
     window.measureIssues={};window.instrumentCounts={shoulders:0,wrists:0,total:0};
     measure=function(d,p,w,h){
       const r=measureReal(d,p,w,h);
       if(sourceType==='file'){
        window.instrumentCounts.total++;
        if(r.issue)window.measureIssues[r.issue]=(window.measureIssues[r.issue]||0)+1;
        if(r.shoulder)window.instrumentCounts.shoulders++;
        if(p&&[13,14,15,16].every(i=>p[i][3]>.58&&p[i][0]>0&&p[i][0]<1&&p[i][1]>0&&p[i][1]<1))window.instrumentCounts.wrists++;
       }
       return r;
     }
     predictWindow=function(t){
       const t0=performance.now(),r=f(t),dt=performance.now()-t0;
       if(finite(r.experimentProbability)){
          window.stats.push({t,dt,k:r.studyModel,valid:finite(r.oldProbability)&&finite(r.challengerProbability)&&
             (r.studyModel==='idFull'?r.studyEngine==='dense'&&r.experimentProbability===r.challengerProbability:
             r.studyEngine==='linear'&&r.experimentProbability===r.oldProbability)});
       }
       return r;
     };
   });
   await p.setInputFiles('#file',path.resolve(process.argv[2]));
   await p.waitForFunction(()=>sourceType==='file'&&video.currentTime>.2&&video.duration);
   const d=await p.evaluate(()=>video.duration);
   await p.waitForFunction(()=>video.ended,null,{timeout:Math.ceil(d*1350+16000)});
   await p.waitForTimeout(350);
   const m=await p.evaluate(()=>{
     const s=window.stats,rows=[...tracker.samples.values()],dt=s.map(w=>w.dt),delta=s.slice(1).map((w,i)=>w.t-s[i].t);
     const counts={};
     for(const row of s)counts[row.k]=(counts[row.k]||0)+1;
     return {duration:video.duration,played:video.currentTime,width:video.videoWidth,height:video.videoHeight,
       tracked:rows.filter(r=>!r.issue).length,pitch:rows.filter(r=>finite(r.pitchHz)).length,rows:rows.length,
       windows:s.length,counts,issues:window.measureIssues,rawFrames:window.instrumentCounts,valid:s.every(w=>w.valid),first:s[0]?.t,medianMs:quantile(dt,.5),p95Ms:quantile(dt,.95),
       medianGap:quantile(delta,.5),p95Gap:quantile(delta,.95),capture:window.captureCalls,apiCalls:review.count};
   });
   console.log(channel,JSON.stringify(m));assert.deepEqual(errors,[]);assert.equal(m.capture,0);assert.equal(m.apiCalls,0);
   assert.equal(m.played,m.duration);assert.ok(m.valid&&m.windows>=2&&m.pitch>10&&m.tracked>20);
   if(process.argv[5]==='full')assert.ok(m.counts.idFull>=2);
   console.log('PASS: offline playback to the end. No overrides on inputs, no media capture, network or per-person scores collected.');
 }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
