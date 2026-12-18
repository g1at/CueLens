'use strict';
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=path.join(__dirname,"../src");
const code=['tracking.js','kinematics.js'].map(f=>fs.readFileSync(path.join(source,f),'utf8')).join('\n');
const {ImageWindow,imageDescriptor,keys,nFace,nBody}=vm.runInThisContext('(function(){'+code+'\nreturn {ImageWindow,imageDescriptor,keys:IMAGE_KEYS,nFace:FIELDS_FACE.length,nBody:FIELDS_BODY.length};})()');
const points=JSON.parse(process.argv[2]);
const bytes=fs.readFileSync(0),rowSize=2+points.length*2;
const buffer=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
if(buffer.length%rowSize)throw Error('Invalid feature block length');
const windows={};
let prev=-1,window=null,records=[];
function save(){
 if(!records.length)return;
 const end=records.at(-1).t;
 const at=Math.min(end,end*.5+4);
 const calc=t=>imageDescriptor(records,t,8);
 const face=records.filter(v=>Number.isFinite(v.turn)).length;
 const gaze=records.filter(v=>Number.isFinite(v.ix)).length;
 const pose=records.filter(v=>Number.isFinite(v.noseX)).length;
 const center=calc(at);
 windows[prev]={length:end,frames:records.length,face,gaze,pose,center,first:calc(Math.min(end,8)),last:calc(end),early:calc(Math.min(end,4))};
}
for(let offset=0;offset<buffer.length;offset+=rowSize){
  const index=buffer[offset],t=buffer[offset+1];
  if(index!==prev){save();window=new ImageWindow();records=[];prev=index}
  const f=[],p=[];
  for(let i=0;i<points.length;i++){
    const j=offset+2+i*2;
    if(points[i]<478)f[points[i]]=[buffer[j],buffer[j+1]];
    else p[points[i]-478]=[buffer[j],buffer[j+1]];
  }
  window.feed(t,f,p,16/9);
  const row=window.buffer.at(-1);
  const bin=Math.floor(row.t*10+.00001);
  if(records.length&&Math.floor(records.at(-1).t*10+.00001)===bin)records[records.length-1]=row;
  else records.push(row);
}
save();
process.stdout.write(JSON.stringify({keys,nFace,nBody,windows}));
