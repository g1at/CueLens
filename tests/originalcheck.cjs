'use strict';
// Optional test with an independently recorded unscripted monologue, not
// in the package or training set. No screenshots or person-level scores.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const {guard}=require('./videocheck.cjs');
const {start}=require('../bridge.cjs');
async function run(){
 const file=path.resolve(process.argv[2]||'CueLens.html');
 const film=path.resolve(process.argv[3]||'public-monologue.mp4');
 const md5=crypto.createHash('md5');
 for await(const x of fs.createReadStream(film))md5.update(x);
 assert.equal(md5.digest('hex'),'d3cd3170492f360744f6c63a5819217f');
 const providers=JSON.parse(fs.readFileSync('providers.json','utf8')).filter(p=>p.protocol==='local');
 const {server,origin}=await start({file,providers,env:{},fetchFn:()=>{throw Error('No external services')}});
 let b;
 try{
   b=await chromium.launch({channel:'chrome',headless:true});
   const page=await b.newPage({viewport:{width:1280,height:950}});
   const errors=await guard(page,origin);
   await page.goto(origin);
   await page.waitForFunction(()=>sessionReady&&row);
   await page.setInputFiles('#file',film);
   await page.waitForFunction(()=>sessionReady&&sourceType==='file'&&video.duration>0);
   await page.click('#advisorButton');
   await page.selectOption('#providerPick','reference');
   await page.selectOption('#apiGap','3');
   await page.check('#apiConsent');await page.check('#compareLive');
   await page.click('#apiSave');
   await page.waitForFunction(()=>video.ended||video.currentTime>=60,null,{timeout:96000});
   await page.waitForTimeout(350);
   const r=await page.evaluate(()=>{
     const rows=[...tracker.samples.values()].sort((a,b)=>a.t-b.t);
     const preds=rows.filter(s=>finite(s.experimentProbability)),n=new Set(preds.map(a=>a.studyAt)).size;
     return {seconds:video.duration,played:video.currentTime,width:video.videoWidth,height:video.videoHeight,
       samples:rows.length,tracked:rows.filter(s=>!s.issue).length,pitch:rows.filter(s=>finite(s.pitchHz)).length,
       distinctWindows:n,firstWindow:preds.at(0)?.studyAt,used:[...new Set(preds.map(s=>s.studyModel))],
       paired:preds.filter(s=>finite(s.oldProbability)&&finite(s.challengerProbability)).length,
       allowed:preds.length,referenceCalls:review.count,callErrors:review.errors,hardware:window.captureCalls};
   });
   console.log(r);
   assert.ok(r.pitch>4&&r.distinctWindows>=2&&r.paired===r.allowed&&r.used.some(k=>['idFull','idFusion','idFaceSpeech'].includes(k)));
   assert.ok(r.referenceCalls>0&&!r.callErrors);assert.equal(r.hardware,0);assert.deepEqual(errors,[]);
   console.log('PASS: original speech playback without hardware capture, private metadata or external calls');
 }finally{await b?.close();server.closeAllConnections();server.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
