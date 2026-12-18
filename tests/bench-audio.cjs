'use strict';
// Optional calibration check for the device-side approximation, using only a
// local synthetic voice. Requires FFmpeg on PATH (or set FFMPEG to its path).
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
process.chdir(require('node:path').resolve(__dirname,'..'));
const program=['tracking.js','frontend.js','spectrum.js'].map(k=>fs.readFileSync('src/'+k,'utf8')).join('\n');
const {AcousticWindow,spectralTools}=vm.runInThisContext('(function(){'+program+'\nreturn {AcousticWindow,spectralTools};})()');
const model=JSON.parse(fs.readFileSync('models.json','utf8')).idAudio;
const ff=process.env.FFMPEG||'ffmpeg';
const command='highpass=f=80,lowpass=f=3000,volume=3.0,afftdn=nf=-25,equalizer=f=1000:width_type=h:width=200:g=3';
const src=fs.readFileSync('tests/fixtures/speech.pcm'),base=new Int16Array(src.buffer,src.byteOffset,src.length/2);
let seed=508;
const uniform=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*2-1;
const mean=x=>x.reduce((s,v)=>s+v,0)/x.length;
const delta=(z,ref)=>Math.sqrt(mean(z.map((v,i)=>(v-ref[i])**2)));
function describe(data,enabled,noise){
 const w=new AcousticWindow(enabled);if(enabled&&noise!==null)w.filter.floorPower=noise;
 for(let i=0;i<data.length;i++)w.input(i/16000,data[i]/32768);
 const xx=spectralTools.describe(w.frames.slice(0,246),w.blocks.slice(0,158));
 return model.keys.map((k,i)=>(xx[k]-model.mean[i])/model.sd[i]);
}
function ffmpeg(v){
 const res=cp.spawnSync(ff,['-hide_banner','-loglevel','error','-f','s16le','-ar','16000','-ac','1','-i','pipe:0','-af',command,'-ar','16000','-ac','1','-f','s16le','pipe:1'],{input:Buffer.from(v.buffer),windowsHide:true});
 if(res.status!==0)throw res.error||Error(res.stderr.toString());
 return new Int16Array(res.stdout.buffer,res.stdout.byteOffset,res.stdout.byteLength/2);
}
const levels=['raw',null];
const results=levels.map(()=>[]);
for(const [gain,noise] of [[1,0],[.25,0],[.1,.00035],[.3,.0015],[.7,.005],[.05,.001],[1,.02],[.5,0]]){
 const v=Int16Array.from(base,s=>Math.round(s*gain+uniform()*32768*noise));
 const target=describe(ffmpeg(v),false);
 const row=levels.map((level,i)=>{
  const err=delta(describe(v,level!=='raw',level),target);results[i].push(err);return err.toFixed(3);
 });
 console.log({gain,noise},row.join(' '));
}
console.log('input: raw, filtered');
console.log('average standardized error',results.map(v=>mean(v).toFixed(3)).join(' '));
if(mean(results[1])>=mean(results[0]))throw Error('The front end did not improve the mean synthetic test error');
