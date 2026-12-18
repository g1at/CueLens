'use strict';
const fs=require('node:fs'),vm=require('node:vm');
const code=['tracking.js','acoustic.js','frontend.js','spectrum.js'].map(x=>fs.readFileSync(__dirname+'/../src/'+x,'utf8')).join('\n');
const {a,w}=vm.runInNewContext(code+'\n;({a:analyzeWave,w:new AcousticWindow(' + (process.argv.includes('--live')?'true':'false') + ')})');
const data=fs.readFileSync(process.argv[2]||__dirname+'/fixtures/speech.pcm');
const x=Float32Array.from(new Int16Array(data.buffer,data.byteOffset,data.length/2),v=>v/32768);
const fsample=16000;
for(let i=512;i<=x.length;i+=512){
 const frame=x.subarray(Math.max(0,i-4096),i);
 w.observe(i/fsample,frame,fsample,i/fsample,a(frame,fsample));
}
const result=w.at(x.length/fsample);
if(!result.vector)throw Error(result.status);
process.stdout.write(JSON.stringify(result.vector));
