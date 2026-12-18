'use strict';
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.join(__dirname,"../src");
const source=fs.readFileSync(path.join(dir,'inference.js'),'utf8');
const {evaluateClassifier,selectPrediction}=vm.runInNewContext('const finite=Number.isFinite;\n'+source+'\n;({evaluateClassifier,selectPrediction})');
const {key,model,x,seq,targets,voice,body,arms}=JSON.parse(fs.readFileSync(0,'utf8'));
const errors={oldProb:0,altProb:0,prob:0};
let accepted=0;
for(let i=0;i<x.length;i++){
 const vector=Object.fromEntries(model.keys.map((k,j)=>[k,x[i][j]]));
 const z=evaluateClassifier(model,vector,seq[i]);
 assert.equal(z.missing,0);
 for(const k of Object.keys(errors)){
   assert.ok(Number.isFinite(z[k]));
   errors[k]=Math.max(errors[k],Math.abs(z[k]-targets[k][i]));
 }
 const a=key==='idAudio'?null:{vector,seconds:8,body,arms,series:seq[i]};
 const b=voice?{vector,seconds:8}:{};
 const pred=selectPrediction(9,a,b,{[key]:model});
 if(pred.studyModel){
   assert.equal(key,pred.studyModel);
   assert.equal(z.prob,pred.experimentProbability);
   assert.equal(z.altProb,pred.challengerProbability);
   assert.equal(z.oldProb,pred.oldProbability);
   accepted++;
 }else assert.equal(pred.studyStatus,'信号超出训练范围');
}
const maxError=Math.max(...Object.values(errors));
assert.ok(maxError<1.e-7);
process.stdout.write(JSON.stringify({n:x.length,accepted,maxError,errors}));
