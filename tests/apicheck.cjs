'use strict';
// Loopback-only client and upstream test doubles. The live OpenAI service and
// user credentials are never accessed. A real reference classifier runs locally.
const {chromium}=require('playwright-core'),fs=require('node:fs'),http=require('node:http');
const assert=require('node:assert/strict'),path=require('node:path');
const {start,config,interpret}=require('../bridge.cjs');
const {guard}=require('./videocheck.cjs');
process.chdir(require('node:path').resolve(__dirname,'..'));
async function main(){
 const calls=[],external=[];
 const target=http.createServer(async(req,res)=>{
   const blocks=[];for await(const data of req)blocks.push(data);
   const body=JSON.parse(Buffer.concat(blocks));
   calls.push({url:req.url,body,auth:req.headers.authorization});
   const obj=JSON.stringify({class:'insufficient',note:'测试服务已收到脱敏数值。'});
   let reply;
   if(req.url==='/chat')reply={choices:[{message:{content:obj},finish_reason:'stop'}]};
   if(req.url==='/responses')reply={status:'completed',output:[{type:'message',content:[{type:'output_text',text:obj}]}]};
   if(req.url==='/custom')reply={probability:.321,note:'<i>测试文本</i>'};
   if(req.url==='/error'){res.writeHead(429);res.end('dummy internal message');return}
   if(req.url==='/slow'){await new Promise(resolve=>setTimeout(resolve,3000));reply={probability:.65,note:'stale'};}
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify(reply));
 });
 await new Promise((r,j)=>{target.once('error',j);target.listen(0,'127.0.0.1',r)});
 const base='http://127.0.0.1:'+target.address().port;
 const local=JSON.parse(fs.readFileSync('providers.json','utf8'));
 const providers=[local[0],local[1],...['responses','chat','custom','error','slow'].map(id=>({
   id,protocol:['responses','chat'].includes(id)?id:'features',
   name:'测试 '+id,url:base+'/'+id,model:'local-test',keyEnv:'GUANWEI_TEST_KEY'}))];
 const env={GUANWEI_TEST_KEY:'only-a-fixture-key'};
 assert.throws(()=>config([{...local[1],url:base+'/responses'}],env));
 assert.throws(()=>interpret('features',{probability:1.34},{}));
 assert.throws(()=>interpret('responses',{status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]},{}));
 assert.equal(interpret('chat',{choices:[{message:{content:'{"class":"closer_true","note":"x"}'}}]},
   {reference:{binCount:0,observed:null,experimentScore:.21}}).class,'insufficient');
 const {origin,server}=await start({file:path.resolve(process.argv[2]||'CueLens.html'),providers,env,fetchFn:(url,opts)=>{
   if(url.origin!==base){external.push(url.origin);throw Error('non-test URL')}
   return fetch(url,opts);
 }});
 let b;
 try{
  b=await chromium.launch({channel:process.argv[3]||'chrome',headless:true});
  const p=await b.newPage({viewport:{width:1440,height:980}});
  const errors=await guard(p,origin);
  const ev=f=>p.evaluate(f),click=k=>p.click('#'+k),wait=f=>p.waitForFunction(f),shot=k=>p.screenshot({path:'api-'+k+'.png',fullPage:true});
  try{
   await p.goto(origin);await wait(()=>sessionReady&&!!row&&sourceType==='demo');
   assert.equal(await ev(()=>bridgeInfo.services[1].ready),false);
   assert.ok(!await ev(()=>document.documentElement.innerHTML.includes('only-a-fixture-key')));
   await click('advisorButton');await p.selectOption('#providerPick','responses');
   assert.ok(await p.isDisabled('#apiConsent'));await click('apiCancel');
   await p.setInputFiles('#file',path.resolve('assets/demo.mp4'));
   await wait(()=>sourceType==='file'&&row?.studyModel==='idFusion');
   await ev(()=>tracker.add(video.currentTime,'mark','PRIVATE-DO-NOT-SEND'));
   assert.equal(calls.length,0);
   async function enable(id,first=false){
     await click('advisorButton');
     await p.selectOption('#providerPick',id);
     await p.selectOption('#apiGap','3');await p.selectOption('#apiLimit','1');
     if(first){
       await click('apiSave');assert.ok(await ev(()=>$('dialog').open&&$('apiError').textContent.includes('确认')));
       await p.check('#compareLive');
     }
     await p.check('#apiConsent');
     if(id==='responses'){
       await shot('choices');
       await p.setViewportSize({width:360,height:850});
       assert.ok(await ev(()=>$('inside').scrollWidth<=$('inside').clientWidth+1));
       await shot('narrow');await p.setViewportSize({width:1440,height:980});
     }
     await click('apiSave');assert.ok(await ev(()=>!!review.mode));
   }
   await enable('reference',true);
   await wait(()=>$('apiResult').textContent.includes('本机接口用旧版回归'));
   assert.ok(await ev(()=>{
     const sample=tracker.range(0,video.currentTime).find(r=>r.studyAt===review.displayed);
     return !!sample&&$('apiResult').textContent.includes(pct(sample.oldProbability));
   }));
   await shot('reference');await click('apiStop');
   assert.ok(await ev(()=>!review.mode&&!$('apiResult').textContent));
   for(const id of ['responses','chat','custom','error']){
     await enable(id);
     await wait(()=>review.count===1&&!review.pending);
     const info=await ev(()=>$('apiResult').innerText);
     assert.equal(calls.at(-1)?.url,'/'+id,info);
     if(id==='error')assert.ok(info.includes('429')&&!info.includes('dummy'));
     else if(id==='custom'){
       assert.ok(info.includes('32.1%')&&info.includes('<i>')&&!await ev(()=>$('apiResult').children.length));
       await p.waitForTimeout(3300);
       assert.equal(calls.filter(c=>c.url==='/custom').length,1);
     }else assert.ok(info.includes('依据不足')&&info.includes('测试服务'));
     await click('apiStop');
   }
   await enable('reference');
   await wait(()=>$('apiResult').textContent.includes('本机接口用旧版回归'));
   await click('framing');await click('frameBody');await click('frameApply');
   await wait(()=>analysisRegion&&video.currentTime>3.5&&row?.studyModel);
   assert.ok(await ev(()=>!review.mode&&$('apiReview').hidden&&!$('apiResult').textContent&&tracker.events.some(e=>e.key==='mark')));
   await enable('slow');await wait(()=>review.count===1&&!!review.pending);
   await p.waitForTimeout(250);await p.setInputFiles('#file',path.resolve('tests/fixtures/silent.mp4'));
   await wait(()=>sourceName==='silent.mp4'&&video.currentTime>4.7&&row?.studyModel);
   assert.ok(await ev(()=>!review.mode&&$('apiReview').hidden&&!$('apiResult').textContent&&finite(row?.experimentProbability)));
   assert.equal(calls.length,5);
   for(const c of calls){
     const doc=JSON.stringify(c.body);
     assert.equal(c.auth,'Bearer only-a-fixture-key');
     for(const secret of ['PRIVATE-DO-NOT-SEND','demo.mp4','only-a-fixture-key','data:video','blob:','landmarks','"series"','"sourceName"','"token"','"framing"','"sourceWidth"'])assert.ok(!doc.includes(secret),secret);
     const record=c.url==='/responses'?JSON.parse(c.body.input):c.url==='/chat'?JSON.parse(c.body.messages.at(-1).content):c.body;
     assert.ok(record.schema==='guanwei/1'&&Object.values(record.features).every(Number.isFinite));
     if(c.url==='/responses'){
       assert.equal(c.body.store,false);assert.equal(c.body.text.format.type,'json_schema');assert.equal(c.body.text.format.strict,true);
     }
     if(c.url==='/custom')assert.ok(!record.reference&&!record.local);
   }
   assert.equal(await ev(()=>window.captureCalls),0);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   assert.ok(await ev(()=>!JSON.stringify(snapshot()).includes(bridgeInfo.token)));
   console.log('PASS: loopback reference, mock Responses, Chat Completions and JSON on video. Opt-in, request cap, no personal metadata, 429, source replacement, no hardware or cloud calls.');
  }catch(e){
   console.log('API test state',await ev(()=>({source:sourceName,time:video.currentTime,current:review.mode?.service?.id,reading:$('apiResult').textContent,issue:row?.issue,status:row?.studyStatus,count:review.count})),calls.map(c=>c.url),errors);
   await shot('error');throw e;
  }
 }finally{
  try{await b?.close()}finally{
   for(const s of [target,server]){s.closeAllConnections();s.close()}
  }
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
