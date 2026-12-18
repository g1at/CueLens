'use strict';
// The bundled camera sample ends at the shoulders. Append synthetic joint
// coordinates just before measurement. Leave the tracker, estimators,
// probability calculations, signal selection, and display code unchanged.
const {chromium}=require('playwright-core');
const path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
  process.chdir(require('node:path').resolve(__dirname,'..'));
  const b=await chromium.launch({channel:process.argv[3]||'chrome',headless:true,
    args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',
      '--use-file-for-fake-video-capture='+path.resolve('tests/fixtures/cam.mjpeg'),
      '--use-file-for-fake-audio-capture='+path.resolve('tests/fixtures/fixtureSpeech.wav')]});
  try{
    const p=await b.newPage({offline:true,viewport:{width:1340,height:900}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    p.on('dialog',d=>d.accept());
    await p.goto(pathToFileURL(path.resolve(process.argv[2]||'CueLens.html')).href);
    await p.waitForFunction(()=>sourceType==='demo'&&sessionReady&&row);
    await p.evaluate(()=>{
      window.testWristVisible=true;
      window.testIrisVisible=true;
      const original=measure;
      measure=function(d,p,w,h){
        if(sourceType==='camera'&&!window.testIrisVisible&&d.f?.[473]){
          d.f[468]=[0,0,0,0];d.f[473]=[0,0,0,0];
        }
        if(sourceType==='camera'&&p?.[11]&&p[12]){
          const sx=Math.abs(p[11][0]-p[12][0]),sy=sx*w/h;
          for(let i=0;i<2;i++){
            const [x,y]=p[11+i],sign=i?-1:1,a=d.t*2.4+i*.8;
            p[13+i]=[x+sx*(.052*sign+.018*Math.sin(a)), y+sy*(.215+.016*Math.cos(a)),0,.98];
            p[15+i]=[x+sx*(-.245*sign+.034*Math.cos(a)), y+sy*(.012+.028*Math.sin(a)),0,
              (!i||window.testWristVisible) ? .97:.05];
          }
        }
        return original(d,p,w,h);
      };
    });
    async function expectModel(key){
      try{
        await p.waitForFunction(k=>row?.studyModel===k&&Number.isFinite(row.experimentProbability)&&
          $('modelDetail').textContent===MODEL_NAMES[k]&&$('probabilityPanel').classList.contains('predicted'),
          key,{timeout:16000});
      }catch(e){
        console.error(await p.evaluate(()=>({t:row?.t,signal:row?.studyStatus,selected:row?.studyModel,
          arms:studyImage.buffer.filter(v=>finite(v.wristRY)).length,frames:studyImage.buffer.length,
          audio:!!studyVoice.at(row?.t).vector})),errors);
        throw e;
      }
      console.log('observed',key,await p.evaluate(k=>trained[k].keys.length,key),'features');
    }
    await p.click('#cameraAV');await expectModel('idFull');
    await p.evaluate(()=>{window.testWristVisible=false});
    await expectModel('idFusion');
    await p.evaluate(()=>{window.testWristVisible=true});
    await expectModel('idFull');
    await p.click('#audioAction');await expectModel('idMotion');
    await p.evaluate(()=>{window.testWristVisible=false});
    await expectModel('idVisual');
    const changed=await p.evaluate(()=>{window.testIrisVisible=false;return video.currentTime});
    await p.waitForFunction(t=>video.currentTime>t+8.5&&row&&!row.issue&&!row.studyModel&&
      !Number.isFinite(row.experimentProbability)&&!$('probabilityPanel').classList.contains('predicted'),
      changed,{timeout:14000});
    await p.click('#audioAction');await expectModel('idAudio');
    await p.evaluate(()=>{window.testWristVisible=true;window.testIrisVisible=true});
    await expectModel('idFull');
    await p.click('#camera');
    await p.waitForFunction(()=>endedCam&&!mic&&!stream);
    assert.deepEqual(errors,[]);
    console.log('PASS: simulated arm motion, wrist and iris visibility loss, recovery and audio removal');
  }finally{await b.close()}
})();
