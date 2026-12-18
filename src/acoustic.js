'use strict';
// Short frames of local PCM. The pitch estimator uses a normalized difference
// curve, the first sufficiently periodic trough, and sub-sample interpolation.
function analyzeWave(pcm,fs){
  const step=Math.max(1,Math.floor(fs/10000)),rate=fs/step;
  const n=Math.min(Math.floor(pcm.length/step),Math.round(rate*.070)),x=new Float32Array(n);
  const start=pcm.length-step*n;
  let dc=0,power=0;
  for(let i=0;i<n;i++){
    let v=0;
    for(let k=0;k<step;k++)v+=pcm[start+i*step+k];
    x[i]=v/step;dc+=x[i];
  }
  dc/=n;
  for(let i=0;i<n;i++){x[i]-=dc;power+=x[i]*x[i]}
  const db=10*Math.log10(Math.max(1e-12,power/n));
  const low=Math.floor(rate/410),high=Math.min(Math.ceil(rate/68),Math.floor(n/2)-1);
  if(db< -65||high<=low)return {db,pitch:null,periodicity:0};
  const curve=new Float32Array(high+2);curve[0]=1;
  let sum=0;
  for(let p=1;p<=high+1;p++){
    let d=0;
    for(let j=0;j<n-high-1;j++){const delta=x[j]-x[j+p];d+=delta*delta}
    sum+=d;curve[p]=sum>1e-10?d*p/sum:1;
  }
  let picked=0;
  for(let p=low;p<=high;p++){
    if(curve[p]<.19&&curve[p]<=curve[p-1]&&curve[p]<curve[p+1]){picked=p;break}
  }
  if(!picked)return {db,pitch:null,periodicity:0};
  const a=curve[picked-1],b=curve[picked],c=curve[picked+1];
  const d=(a-c)/(2*(a-2*b+c)||1);
  const pitch=rate/(picked+clamp(d,-.5,.5));
  return {db,pitch:pitch<68||pitch>410?null:pitch,periodicity:1-b};
}
const semis=(f,g)=>12*Math.log2(f/g);
class Prosody {
  constructor(){this.reset()}
  reset(){
    this.list=[];this.last=null;this.since=null;this.lastVoice=null;this.noise=-61;
    this.base=null;this.baseDb=null;this.centers=[];this.levels=[];this.hadSound=false;
    this.pauseArmed=false;this.pause=null;this.maxDb=-120;
  }
  update(t,a){
    if(this.last!=null&&t<this.last-.01)this.reset();
    if(this.last!=null&&t-this.last<.022)return;
    this.since??=t;this.last=t;this.maxDb=Math.max(this.maxDb,a.db);
    if(a.db>-76)this.hadSound=true;
    const db=a.db;
    const voiced=a.pitch!=null&&db>Math.max(-58,this.noise+7)&&a.periodicity>.8;
    if(!voiced&&db< -35)this.noise=this.noise*.98+Math.min(-45,Math.max(db,-75))*.02;
    this.list.push({t,db,p:voiced?a.pitch:null});
    while(this.list.length&&t-this.list[0].t>4)this.list.shift();
    if(voiced){
      if(this.lastVoice!=null&&this.pauseArmed&&t-this.lastVoice>=.45&&t-this.lastVoice<=4)this.pause={t,seconds:t-this.lastVoice};
      this.lastVoice=t;this.pauseArmed=false;
      if(!this.base){
        this.centers.push(a.pitch);this.levels.push(db);
        if(this.centers.length>=28){
          this.base=quantile(this.centers);this.baseDb=quantile(this.levels);
        }
      }
    }else if(this.lastVoice!==null&&t-this.lastVoice>.29&&db<Math.min(-30,(this.baseDb??-24)-11))this.pauseArmed=true;
  }
  read(t){
    if(!this.list.length||Math.abs(this.last-t)>.38)return null;
    const f=this.list.filter(v=>v.t>=t-.23&&v.t<=t+.14);
    const current=f.filter(v=>v.t>=t-.10);
    const db=quantile(current.map(v=>v.db));
    const p=db!=null&&db> -57&&current.some(v=>v.p!=null)?quantile(f.map(v=>v.p)):null;
    if(db===null)return null;
    const voiced=this.list.filter(v=>v.t>=t-2&&v.p!=null),past=voiced.filter(v=>v.t<=t-.22&&v.t>=t-.65);
    const hist=voiced.map(v=>v.p);
    const range=hist.length>=5?semis(quantile(hist,.9),quantile(hist,.1)):null;
    const slope=p&&past.length>=2?semis(p,quantile(past.map(v=>v.p))):null;
    const delta=this.base&&p?semis(p,this.base):null;
    const quiet=this.lastVoice!==null&&this.pauseArmed?t-this.lastVoice:0;
    return {pitch:p,volume:Math.max(-96,db),pitchDelta:delta,toneRange:range,toneSlope:slope,
      quiet,baseHz:this.base,volumeDelta:this.baseDb!=null&&p?(quantile(f.filter(v=>v.p).map(v=>v.db))-this.baseDb):null,
      soundLabel:p?(slope==null?'有声音高':slope>1.7?'音调上扬':slope< -1.7?'音调下降':'音调平缓'):quiet>.4?'低声间隔':db< -58?'静音':'音高不清'};
  }
}
