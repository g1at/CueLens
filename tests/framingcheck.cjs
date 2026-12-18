'use strict';
// Local video fixtures only. Do not activate a camera or microphone.
const {chromium}=require('playwright-core'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{guard}=require('./videocheck.cjs');
async function test(){
  const realHands=process.argv[4];
  const source=path.resolve(realHands||'assets/demo.mp4');
  const b=await chromium.launch({channel:process.argv[3]||'chrome',headless:true});
  try{
    const page=await b.newPage({offline:true,viewport:{width:1366,height:950}});
    const errors=await guard(page,null);
    const ev=f=>page.evaluate(f),wait=f=>page.waitForFunction(f),click=k=>page.click('#'+k);
    await page.goto(pathToFileURL(path.resolve(process.argv[2]||'CueLens.html')).href);
    await wait(()=>sourceType==='demo'&&sessionReady&&row);
    assert.ok(await page.isHidden('#framing'));
    await page.setInputFiles('#file',source);
    await wait(()=>sourceType==='file'&&video.currentTime>1&&row);
    await click('mark');await page.fill('#question','保留这个标记');await click('save');
    await click('framing');await click('frameBody');
    assert.ok(await ev(()=>video.paused));
    if(process.env.GW_SHOTS)await page.locator('#dialog').screenshot({path:'framing-preview.png'});
    const first=await page.locator('#frameSize').innerText();
    await click('frameApply');
    await wait(()=>!!analysisRegion&&video.currentTime>.3&&!video.paused&&!$('sync').hidden);
    assert.ok(await ev(()=>!review.mode&&tracker.events.filter(e=>e.key==='mark'&&e.label==='保留这个标记').length===1));
    if(realHands)await wait(()=>video.ended);
    else await wait(()=>video.currentTime>4);
    const data=await ev(()=>{
      const rows=[...tracker.samples.values()],m=new Map();
      for(const r of rows)if(finite(r.studyAt))m.set(r.studyAt,r);
      const a=[...m.values()];
      return {region:analysisRegion,played:video.currentTime,rows:rows.length,tracked:rows.filter(r=>!r.issue).length,
        pitch:rows.filter(r=>finite(r.pitchHz)).length,windows:a.length,models:[...new Set(a.map(r=>r.studyModel))],
        low:rows.filter(r=>r.lowDetail).length,limited:a.filter(r=>r.lowDetail).every(r=>r.studyQuality.includes('原片细节有限')),
        full:a.filter(r=>r.studyModel==='idFull').length,valid:a.every(r=>finite(r.challengerProbability)&&finite(r.oldProbability)&&
        (r.studyModel==='idFull'?r.studyEngine==='dense'&&r.challengerProbability===r.experimentProbability:r.oldProbability===r.experimentProbability)),
        sensor:window.captureCalls,advice:review.count,reason:row?.state};
    });
    console.log('Framed playback',JSON.stringify(data));
    assert.ok(data.valid&&data.limited);assert.equal(data.sensor,0);assert.equal(data.advice,0);
    if(data.low)assert.ok(await ev(()=>reportHTML(snapshot()).includes('原片细节有限')));
    if(realHands)assert.ok(data.full>=2);
    assert.ok(await ev(()=>{
      const snap=snapshot();
      return snap.framing.w===analysisRegion.w&&snap.framing.sourceWidth===video.videoWidth&&
        makeCSV(snap).includes('取景左端')&&reportHTML(snap).includes('视频取景');
    }));
    await click('show');await click('show');
    assert.ok(await ev(()=>layer===0&&!$('sync').hidden&&$('screen').classList.contains('framed')));
    await click('framing');await click('frameAll');await click('frameCancel');
    await wait(()=>!$('dialog').open);
    assert.ok(await ev(()=>!!analysisRegion));
    await click('framing');assert.equal(await page.locator('#frameSize').innerText(),first);
    await click('frameAll');
    const rect=await page.locator('#frameCanvas').boundingBox();
    const drag=async(x,y,x2,y2)=>{
      const f=(u,v)=>page.mouse.move(rect.x+u*rect.width,rect.y+v*rect.height,{steps:6});
      await f(x,y);await page.mouse.down();await f(x2,y2);await page.mouse.up();
    };
    await drag(.05,.04,.67,.84);await drag(.35,.45,.46,.50);
    await page.focus('#frameCanvas');await page.keyboard.press('Shift+ArrowRight');
    await click('frameApply');await wait(()=>!!analysisRegion&&analysisRegion.x>=video.videoWidth*.15&&video.currentTime>.4);
    assert.ok(await ev(()=>Math.abs(analysisRegion.w/video.videoWidth-.62)<.012&&Math.abs(analysisRegion.h/video.videoHeight-.8)<.012));
    await click('framing');
    for(const width of [1366,768,390,320]){
      await page.setViewportSize({width,height:780});
      if(width===320&&process.env.GW_SHOTS)await page.locator('#dialog').screenshot({path:'framing-narrow.png'});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const dim=await ev(()=>[innerWidth,document.documentElement.scrollWidth,$('inside').scrollWidth,$('inside').clientWidth,$('frameCanvas').clientWidth]);
      assert.ok(dim[2]<=dim[3]+2&&dim[1]<=dim[0],JSON.stringify(dim));
    }
    await click('frameAll');await click('frameApply');
    await wait(()=>!analysisRegion&&video.currentTime>.3&&!$('dialog').open);
    assert.ok(await ev(()=>!snapshot().framing&&!$('screen').classList.contains('framed')&&$('sync').hidden&&tracker.events.some(e=>e.key==='mark')));
    if(realHands){
      await wait(()=>video.currentTime>4);
      const wide=await ev(()=>({t:video.currentTime,readings:tracker.samples.size,predictions:[...tracker.samples.values()].filter(r=>finite(r.experimentProbability)).length}));
      console.log('Original field of view',wide);
    }
    await click('framing');await click('frameBody');await click('frameApply');
    await wait(()=>!!analysisRegion&&video.currentTime>.3&&!video.paused);
    await page.setInputFiles('#file',path.resolve('tests/fixtures/blank.mp4'));
    await wait(()=>sourceName==='blank.mp4'&&video.currentTime>.35&&row);
    assert.ok(await ev(()=>!analysisRegion&&!tracker.events.some(r=>r.key==='mark')&&!!row.issue&&!finite(row.experimentProbability)));
    assert.equal(await ev(()=>window.captureCalls),0);assert.deepEqual(errors,[]);
    console.log('PASS: framing, cancel, resize, drag, replay, annotations, exports, clear on file change, 320px layout and no network or capture');
  }finally{await b.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
