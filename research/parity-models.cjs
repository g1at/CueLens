'use strict';
// Verify the exact browser equations on a stream of public derived vectors.
// No sample-level values are printed or written to disk.
const vm=require('node:vm'),fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
const dir=path.join(__dirname,"../src");
const source=fs.readFileSync(path.join(dir,'inference.js'),'utf8');
const {evaluateClassifier,selectPrediction}=vm.runInNewContext('const finite=Number.isFinite;\n'+source+'\n;({evaluateClassifier,selectPrediction})');
const {key,model,vectors,targets,voice,body,arms}=JSON.parse(fs.readFileSync(0,'utf8'));
let max=0,accepted=0;
for(let i=0;i<vectors.length;i++){
  const x=Object.fromEntries(model.keys.map((k,j)=>[k,vectors[i][j]]));
  const m=evaluateClassifier(model,x);
  assert.strictEqual(m.missing,0);
  max=Math.max(max,Math.abs(m.prob-targets[i]));
  const visual=key==='idAudio'?null:{vector:x,seconds:8,body,arms};
  const audio=voice?{vector:x,seconds:8}:{};
  const r=selectPrediction(9,visual,audio,{[key]:model});
  if(r.studyModel){
    assert.equal(key,r.studyModel);
    assert.ok(Math.abs(m.prob-r.experimentProbability)<1e-12);
    accepted++;
  }else assert.equal(r.studyStatus,'信号超出训练范围');
}
assert.ok(max<1e-8);
process.stdout.write(JSON.stringify({n:vectors.length,accepted,maxError:max}));
