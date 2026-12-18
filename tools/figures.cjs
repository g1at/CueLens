'use strict';
// Offline SVG figures. The cover uses the canonical mesh shipped with MediaPipe,
// never the landmarks of a participant. Results are read from the frozen reports.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'..'));
const benchmark=require('../research/benchmark.json'),models=require('../models.json');
const study=benchmark.modes.idFull,model=models.idFull;
const out='docs/figures';
fs.mkdirSync(out,{recursive:true});
const mint='#62e6c1',blue='#8dbaff',amber='#ffbf83',paper='#f3f8ff',dim='#a7b9cc',line='#334557';
const fixed=x=>Number(x.toFixed(1)),escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const t=(x,y,str,size=20,color=paper,weight=400,anchor='start',more='')=>
  '<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+color+'" font-weight="'+weight+'" text-anchor="'+anchor+'" '+more+'>'+escape(str)+'</text>';
const l=(x,y,X,Y,col=line,w=1,more='')=>'<path d="M'+x+' '+y+'L'+X+' '+Y+'" fill="none" stroke="'+col+'" stroke-width="'+w+'" '+more+'/>';
const dot=(x,y,r=4,c=mint,more='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" '+more+'/>';
const box=(x,y,w,h,fill,stroke='none',r=12)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'" stroke="'+stroke+'"/>';
function write(file,title,W,H,body){
 const xml='<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" role="img" aria-labelledby="title">\n<title id="title">'+escape(title)+'</title>\n'+
 '<g font-family="Inter, Segoe UI, Arial, sans-serif">'+box(0,0,W,H,'#0d1621','none',18)+'\n'+body+'\n</g></svg>\n';
 fs.writeFileSync(out+'/'+file+'.svg',xml);
}
function mesh(){
 // Read the uncompressed protobuf in the pinned Face Landmarker bundle.
 const buf=fs.readFileSync('assets/face.task'),key='geometry_pipeline_metadata_landmarks.binarypb';
 const n=buf.indexOf(key);
 assert.ok(n>30&&buf.readUInt32LE(n-30)===0x04034b50&&buf.readUInt16LE(n-22)===0);
 let i=n+key.length+buf.readUInt16LE(n-2);
 function next(){let v=0,s=0,b;do{b=buf[i++];v+=(b&127)*2**s;s+=7}while(b&128);return v}
 assert.equal(next(),10);const size=next(),end=i+size;
 const verts=[],tri=[];
 while(i<end){
   const tag=next();
   if(tag===29){verts.push(buf.readFloatLE(i));i+=4}
   else if(tag===32)tri.push(next());
   else if(tag===8||tag===16)next();
   else throw new Error('Unexpected face geometry');
 }
 assert.equal(verts.length,468*5);
 const pts=[],edges=new Map();
 for(let v=0;v<verts.length;v+=5){
   const [x,y,z]=verts.slice(v,v+3);
   const theta=-.51,xx=x*Math.cos(theta)+z*Math.sin(theta),zz=z*Math.cos(theta)-x*Math.sin(theta);
   pts.push([fixed(1034+xx*17.4),fixed(185-y*17.4),zz]);
 }
 for(let k=0;k<tri.length;k+=3){
   for(let j=0;j<3;j++){
     const a=tri[k+j],b=tri[k+(j+1)%3];
     edges.set(Math.min(a,b)*500+Math.max(a,b),[a,b]);
   }
 }
 let body='';
 const groups=Array.from({length:7},()=>[]);
 for(const [a,b] of edges.values()){
    const [x,y,z]=pts[a],[u,v,w]=pts[b];
    groups[Math.min(6,Math.max(0,Math.round((z+w)*.39)))].push('M'+x+' '+y+'L'+u+' '+v);
 }
 groups.forEach((d,j)=>body+='<path fill="none" stroke="url(#wire)" stroke-width="1.02" opacity="'+(.17+j*.099).toFixed(2)+'" d="'+d.join('')+'"/>\n');
 pts.forEach(([x,y,z],j)=>{if(z>1.85)body+=dot(x,y,j%6?1.05:1.95,j%6?'#7be4d4':'#c0ffee','opacity=".75"')});
 for(const j of [1,263,291,334,152,234]){
   const [x,y]=pts[j];body+=dot(x,y,5,'none','stroke="#94f5d9" stroke-width="1.1"')+dot(x,y,2.1,paper);
 }
 return body;
}
function cover(){
 let x='<defs><radialGradient id="light" cx="74%" cy="50%" r="53%"><stop stop-color="#154344"/><stop offset="1" stop-color="#0d1621"/></radialGradient><linearGradient id="wire"><stop stop-color="#9cffe3"/><stop offset=".62" stop-color="#64e9c6"/><stop offset="1" stop-color="#68a8f2"/></linearGradient></defs>\n';
 x+=box(0,0,1360,384,'url(#light)','none',18);
 for(let i=630;i<1340;i+=24)for(let j=24;j<375;j+=24)x+=dot(i,j,.85,'#83c2d8','opacity=".28"');
 for(const r of [149,178])x+=dot(1012,191,r,'none','stroke="#4b8688" opacity=".6" stroke-dasharray="'+(r===178?'3 6':'1 5')+'"');
 for(let angle=0;angle<360;angle+=5){
  const a=angle*Math.PI/180,d=Math.cos(a),s=Math.sin(a);
  x+=l(fixed(1012+161*d),fixed(191+161*s),fixed(1012+(angle%30?165:173)*d),fixed(191+(angle%30?165:173)*s),'#417975',1.5);
 }
 const wave=fs.readFileSync('tests/fixtures/speech.pcm');
 for(let k=0;k<220;k++){
  const a=640+k*3;
  if(a>848&&a<1175)continue;
  let peak=0;for(let j=0;j<280;j++)peak=Math.max(peak,Math.abs(wave.readInt16LE(2*(k*305+j))));
  const h=1+(peak/16500)**1.4*52;
  x+=l(a,fixed(191-h),a,fixed(191+h),a<855?mint:blue,1.7,'opacity=".60"');
 }
 x+=mesh();
 x+=box(75,64,52,52,mint,'none',15)+'<path d="M84 90h7l4-12 7 25 6-29 4.5 16h7" fill="none" stroke="#112522" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"/>';
 x+=t(148,97,'MULTIMODAL SIGNAL ANALYSIS',18,mint,650,'start','letter-spacing="3.2"');
 x+=t(68,231,'CueLens',122,paper,700,'start','letter-spacing="-6"');
 x+=t(77,289,'Beyond Words. Into Signals.',33,'#bfd1e2',400);
 x+=l(78,330,125,330,mint,3)+t(145,336,'LOCAL INFERENCE     /     REPRODUCIBLE RESEARCH',15,dim,600,'start','letter-spacing="1.4"');
 write('cover','CueLens · Multimodal signal analysis. Canonical MediaPipe mesh and synthesized signal.',1360,384,x);
}
function pipeline(){
 const m=model.nn.parts[0].nets[0],v=m.visual.length,a=m.audio.length;
 assert.deepEqual([v,a,m.visual[0].length,m.audio[0].length,m.joint.length,m.joint[0].length,m.hidden[0].length],[53,26,16,24,40,16,8]);
 let x='<defs><marker id="end" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#aac4da"/></marker></defs>';
 const flow=d=>'<path d="'+d+'" fill="none" stroke="#aac4da" stroke-width="2" stroke-linejoin="round" marker-end="url(#end)"/>';
 const card=(x,y,w,h,head,sub,col,back)=>box(x,y,w,h,back,col,12)+t(x+w/2,y+h/2-5,head,24,paper,600,'middle')+t(x+w/2,y+h/2+25,sub,18,col,500,'middle');
 x+=t(42,55,'Full-input classifier',32,paper,650)+t(1272,52,'53 VISUAL  +  26 ACOUSTIC',17,mint,650,'end','letter-spacing="1.5"');
 x+=l(42,82,1272,82);
 x+=t(43,128,'01   WINDOW FEATURES',16,dim,600)+t(361,128,'02   TWO BRANCHES',16,dim,600)+t(669,128,'03   FUSION',16,dim,600)+t(1036,128,'04   ENSEMBLE',16,dim,600);
 x+=card(42,160,258,94,'Face, gaze & body',v+' features',mint,'#10332f')+card(42,286,258,94,'MFCC dynamics',a+' features',blue,'#162942');
 x+=card(361,160,230,94,'Visual MLP','53 → 16   ·   tanh',mint,'#10332f')+card(361,286,230,94,'Audio MLP','26 → 24   ·   tanh',blue,'#162942');
 x+=flow('M300 207H354')+flow('M300 333H354')+flow('M591 207H622V247H661')+flow('M591 333H622V293H661');
 x+=card(669,216,253,108,'Concatenate','40 → 16 → 8 → 1',amber,'#37291f');
 x+=flow('M922 270H954')+dot(974,270,19,'#1c2e3f','stroke="#a9c4d9" stroke-width="1.5"')+t(974,278,'+',25,paper,500,'middle')+flow('M993 270H1029');
 x+=card(1036,216,236,108,'Mean of 3 logits','Calibrated sigmoid',mint,'#10332f');
 x+='<path d="M331 207V435H974V296" fill="none" stroke="#aac4da" stroke-width="2" stroke-dasharray="7 6" marker-end="url(#end)"/>'+dot(331,207,4,paper)+dot(331,333,4,paper);
 x+=box(450,415,401,36,'#0d1621')+t(650,442,'Linear skip from all 79 features',20,dim,500,'middle');
 x+=flow('M1154 324V370')+t(1154,402,'P(Y = 1 | x)',26,mint,650,'middle');
 x+=t(42,487,'Each member has 2,392 parameters. Calibration is fitted on held-out training participants.',19,dim);
 write('architecture','Full signal network. Visual and acoustic feature branches feed a shared MLP and a linear skip, followed by three-model averaging and calibration.',1314,520,x);
}
function validation(){
 let x=t(42,52,'Does the neural model improve accuracy?',31,paper,650)+t(1270,51,'871 CLIPS   /   153 SPEAKERS',17,mint,600,'end','letter-spacing="1.4"');
 const delta=n=>(n>0?'+':'')+(n*100).toFixed(2).replace('-','−'),X=n=>fixed(345+(n*100+2)*92);
 x+=l(42,80,1272,80);
 x+=t(42,122,'Held out',21,dim,600)+t(345,122,'Difference in accuracy (percentage points)',21,dim,500)+t(1256,122,'Estimate  [95% CI]',20,dim,600,'end');
 for(let v=-2;v<=4;v++){
  const xx=X(v/100);
  x+=l(xx,148,xx,351,v===0?'#edf4fc':line,v===0?2:1,v===0?'stroke-dasharray="5 5"':'')+
      t(xx,380,(v>0?'+':'')+v,19,v===0?paper:dim,500,'middle');
 }
 for(const [i,q] of ['people','questions'].entries()){
  const row=study.paired[q].dense,hi=X(row.acc95[1]),lo=X(row.acc95[0]),px=X(row.accDelta);
  const y=195+i*104,c=i?blue:mint;
  const baseline=study.summary[q].linear,nn=study.summary[q].dense;
  x+=t(42,y-3,i?'Speakers + questions':'Speakers',22,paper,600)+t(42,y+27,(100*baseline.accuracy).toFixed(2)+'%  →  '+(100*nn.accuracy).toFixed(2)+'%',20,dim);
  x+=l(lo,y,hi,y,c,4)+l(lo,y-11,lo,y+11,c,3)+l(hi,y-11,hi,y+11,c,3)+dot(px,y,10,c,'stroke="#0d1621" stroke-width="3"');
  x+=t(1256,y+8,delta(row.accDelta)+'  ['+row.acc95.map(delta).join(', ')+']',22,c,600,'end');
 }
 x+=l(42,408,1272,408)+t(42,448,'Branch network minus logistic regression. Paired bootstrap over speakers, '+benchmark.bootstrap.toLocaleString('en-US')+' resamples.',20,dim);
 write('validation','Paired accuracy differences. Both confidence intervals include zero.',1314,480,x);
}
function calibration(){
 const bins=model.metrics.bins,W=1314,H=562;
 assert.equal(bins.reduce((n,b)=>n+b.n,0),model.metrics.n);
 let x=t(42,52,'Calibration on held-out speakers',31,paper,650)+t(1272,50,'FULL INPUT   /   BRANCH NETWORK',17,mint,600,'end','letter-spacing="1"')+l(42,80,1272,80);
 x+=t(43,124,'Observed fraction with Y = 1',21,dim,600)+t(742,124,'Clips per predicted interval',21,dim,600);
 const X=v=>fixed(105+v*501),Y=v=>fixed(456-v*300);
 for(let i=0;i<=5;i++){
  const n=i*.2;
  x+=l(X(0),Y(n),X(1),Y(n))+l(X(n),Y(0),X(n),Y(1));
  x+=t(89,Y(n)+6,(i*20)+'%',17,dim,400,'end')+t(X(n),487,(i*20)+'%',17,dim,400,'middle');
 }
 x+=l(X(0),Y(0),X(1),Y(1),'#a7bfd5',2,'stroke-dasharray="6 6"');
 x+=l(678,111,678,510,line);
 const max=200;
 for(let n=0;n<=max;n+=50){
   const y=456-n*1.4;
   x+=l(770,y,1260,y)+t(753,y+6,n,17,dim,400,'end');
 }
 for(let i=0;i<10;i++){
   const b=bins.find(b=>b.bin===i);
   const n=b?.n||0,h=1.4*n,xx=770+i*49+7;
   const c=n<30?amber:mint;
   if(b)x+=dot(X(b.p),Y(b.observed),8,c,'stroke="#0d1621" stroke-width="2"');
   if(h)x+=box(xx,fixed(456-h),35,fixed(h),c,'none',Math.min(h/2,5));
   x+=t(xx+17.5,fixed(444-h),n,17,n?paper:dim,500,'middle')+t(xx-7,487,i*10+'',16,dim,400,'middle');
 }
 x+=t(1260,487,100,16,dim,400,'middle')+t(358,530,'Mean prediction in each bin',19,dim,400,'middle');
 x+=dot(831,525,6,mint)+t(848,532,'n ≥ 30',18,dim)+dot(963,525,6,amber)+t(980,532,'n < 30',18,dim)+t(1258,532,'Bin edges (%)',18,dim,400,'end');
 write('calibration','Reliability diagram and counts in ten percentage point bins. Amber indicates fewer than 30 examples.',W,H,x);
}
cover();pipeline();validation();calibration();
console.log('Rendered CueLens figures from packaged inputs.');
