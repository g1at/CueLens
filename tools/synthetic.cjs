'use strict';
// Generate non-verbal test vowels. No recording, text-to-speech service or speaker model.
// Requires FFmpeg only when regenerating the checked-in fixtures.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
process.chdir(path.resolve(__dirname,'..'));
const rate=16000,TAU=Math.PI*2;
let seed=89335;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const vowels=[[750,1150,2700],[470,1760,2450],[270,2260,3000],[500,870,2420],[300,980,2450],[630,1520,2470]];
const pcm=Buffer.alloc(52*rate*2);
const bell=(x,m,s)=>Math.exp(-.5*((x-m)/s)**2);
let start=0;
for(let i=0;start<52;i++){
 const a=vowels[i%6],b=vowels[(i*5+3)%6];
 const duration=.18+.22*rand(),gain=.55+.35*rand(),base=142+38*Math.sin(i*.77)+36*rand();
 const slope=(rand()-.5)*54;
 let phase=0;
 const first=Math.round(start*rate),length=Math.min(Math.floor(duration*rate),pcm.length/2-first);
 for(let j=0;j<length;j++){
   const t=j/rate,u=t/duration,d=.5-.5*Math.cos(Math.PI*u);
   const f0=base+slope*(u-.5)+9*Math.sin(TAU*(u*.83))+.5*Math.sin(19*t);
   phase+=TAU*f0/rate;
   const m=a.map((v,k)=>v+(b[k]-v)*d);
   let v=0,w=0;
   for(let k=1;k<=34;k++){
     const f=k*f0;
     if(f>7200)break;
     const amp=(.85*bell(f,m[0],100)+.38*bell(f,m[1],135)+.18*bell(f,m[2],170)+.075*bell(f,3650,380)+.35/k)/Math.sqrt(k);
     v+=amp*Math.sin(phase*k+.14*k*k);w+=amp;
   }
   const env=Math.min(1,u*10,(1-u)*6);
   const y=gain*env*(v/w+(.004+.1*bell(u,.08,.05))*(rand()-.5));
   pcm.writeInt16LE(Math.round(25500*y),2*(first+j));
 }
 start+=duration+(i%7===6?.33:.01+.055*rand());
}
const run=(seconds,args)=>cp.execFileSync(process.env.FFMPEG||'ffmpeg',['-v','error','-y',...args],{input:pcm.subarray(0,rate*2*seconds),stdio:['pipe','inherit','inherit']});
const input=['-f','s16le','-ar','16000','-ac','1','-i','pipe:0'];
fs.writeFileSync('tests/fixtures/speech.pcm',pcm.subarray(0,8*rate*2));
run(14,[...input,'-ar','44100','-c:a','pcm_s16le','tests/fixtures/fixtureSpeech.wav']);
run(51,['-i','tests/fixtures/silent.mp4',...input,'-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','56k','-movflags','+faststart','assets/demo.mp4']);
