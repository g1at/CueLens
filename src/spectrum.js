'use strict';
// Streaming, on-device 16 kHz speech descriptors. A 128 ms signal buffer is
// enough; the rolling window stores feature frames, never a playable recording.
const STUDY_WINDOW=8;
const spectralTools=(()=>{
  const N=2048,rate=16000,nMel=128;
  const fft=new RadixTransform(N);
  const win=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));
  // Slaney's piecewise linear/log scale and area-normalized triangular filters.
  const melTop=15+27*Math.log(8)/Math.log(6.4);
  function freq(m){return m>=15?1000*Math.exp((m-15)*Math.log(6.4)/27):m*200/3}
  const f=Array.from({length:nMel+2},(_,j)=>freq(j*melTop/(nMel+1)));
  const filters=Array.from({length:nMel},(_,i)=>{
    const start=Math.floor(f[i]*N/rate)+1,stop=Math.ceil(f[i+2]*N/rate),w=[];
    for(let j=start;j<stop&&j<=N/2;j++){
      const hz=j*rate/N;
      w.push(Math.max(0,Math.min((hz-f[i])/(f[i+1]-f[i]),(f[i+2]-hz)/(f[i+2]-f[i+1])))*2/(f[i+2]-f[i]));
    }
    return {start,w};
  });
  const basis=Array.from({length:13},(_,j)=>Float64Array.from({length:nMel},(_,b)=>Math.sqrt((j?2:1)/nMel)*Math.cos(Math.PI*j*(b+.5)/nMel)));
  const re=new Float64Array(N),im=new Float64Array(N),sq=new Float64Array(N/2+1);
  function compute(x,t){
    let z=0;im.fill(0);
    for(let i=0;i<N;i++){
      re[i]=x[i]*win[i];
      if(i&&(x[i]<-1e-10)!==(x[i-1]<-1e-10))z++;
    }
    fft.run(re,im);
    let sum=0,a=0,b=0,roll=0;
    for(let i=0;i<=N/2;i++){
      sq[i]=re[i]*re[i]+im[i]*im[i];
      const m=Math.sqrt(sq[i]);sum+=m;a+=m*i;b+=m*i*i;
    }
    if(sum>1e-12){
      a/=sum;b/=sum;
      let acc=0;
      for(let i=0;i<=N/2;i++){acc+=Math.sqrt(sq[i]);if(acc>=sum*.85){roll=i;break}}
    }
    const db=new Float32Array(nMel);let peak=-100;
    for(let i=0;i<nMel;i++){
      const {w,start}=filters[i];let pow=0;
      for(let j=0;j<w.length;j++)pow+=w[j]*sq[start+j];
      db[i]=10*Math.log10(Math.max(pow,1e-10));if(db[i]>peak)peak=db[i];
    }
    return {t,db,peak,zcr:z/N,spectral_centroid:a*rate/N,spectral_bandwidth:Math.sqrt(Math.max(0,b-a*a))*rate/N,spectral_rolloff:roll*rate/N};
  }
  function stats(list){
    if(!list.length)return {m:0,s:0};
    const m=list.reduce((a,b)=>a+b,0)/list.length;
    return {m,s:Math.sqrt(list.reduce((a,b)=>a+(b-m)**2,0)/list.length)};
  }
  function describe(frames,blocks){
    if(frames.length<9||!blocks.length)return null;
    const low=Math.max(...frames.map(x=>x.peak))-80;
    const out={};
    for(let j=0;j<13;j++){
      const coef=basis[j];
      const values=frames.map(({db})=>{
        let x=0;for(let k=0;k<nMel;k++)x+=coef[k]*Math.max(db[k],low);return x;
      });
      const d1=[],d2=[];
      for(let i=0;i<values.length;i++){
        const center=Math.min(Math.max(i,4),values.length-5);
        let a=0,b=0;
        for(let t=-4;t<=4;t++){
          const v=values[center+t];
          a+=t*v;b+=(3*t*t-20)*v;
        }
        d1.push(a/60);d2.push(b/462);
      }
      for(const [k,s] of [[1,values],[3,d1],[5,d2]])out['c'+j+'s'+k]=Math.log1p(stats(s).s);
    }
    for(const part of ['spectral_centroid','spectral_bandwidth','spectral_rolloff','zcr']){
      const {m,s}=stats(frames.map(x=>x[part]));out[part+'Rel']=s/Math.max(.00001,m);
    }
    const pauses=[];
    let n=0;
    for(const b of blocks){if(b.quiet)n++;else{if(n>=4)pauses.push(n*.05);n=0}}
    if(n>=4)pauses.push(n*.05);
    const sec=blocks.length*.05,st=stats(pauses);
    out.pause_ratio=pauses.reduce((p,q)=>p+q,0)/sec;
    out.pause_frequency=pauses.length/sec;
    out.avg_pause_duration=st.m;
    out.longest_pause_duration=Math.max(0,...pauses);
    out.pause_variability=st.m>0?st.s/st.m:0;
    return out;
  }
  return {compute,describe,stats};
})();
class AcousticWindow{
  constructor(filter=true){this.filter=filter?new VoiceFilter(this):null;this.pcm=new Float32Array(2048);this.reset()}
  reset(){
    this.filter?.reset();
    this.pcm.fill(0);this.used=1024;this.frames=[];this.blocks=[];this.voice=[];
    this.count=0;this.energy=0;this.last=null;this.clock=null;this.decim=0;this.sum=0;
  }
  input(t,x){if(this.filter)this.filter.sample(t,x);else this.accept(t,x)}
  accept(t,x){
    this.pcm[this.used++]=x;this.energy+=x*x;
    if(++this.count===800){
      this.blocks.push({t,quiet:this.energy/800<1e-5});
      this.count=0;this.energy=0;
    }
    if(this.used===2048){
      this.frames.push(spectralTools.compute(this.pcm,t-.064));
      this.pcm.copyWithin(0,512);this.used-=512;
    }
  }
  observe(t,x,fs,clock,a){
    const dt=this.last==null?0:t-this.last;
    const elapsed=this.clock==null?0:clock-this.clock;
    if(dt<-.01||dt>.32||elapsed<0||elapsed>.32)this.reset();
    const duration=this.clock==null?.032:elapsed;
    this.clock=clock;this.last=t;
    const n=Math.min(x.length,Math.max(0,Math.round(duration*fs)));
    if(!n)return;
    if(fs===16000){
      for(let i=x.length-n;i<x.length;i++)this.input(t-(x.length-i-1)/fs,x[i]);
    }else{
      // Area resampling for systems that do not support a 16 kHz context.
      const ratio=fs/16000;
      for(let i=x.length-n;i<x.length;i++){
        let left=1;
        while(left>1e-7){
          const take=Math.min(left,ratio-this.decim);
          this.sum+=x[i]*take;this.decim+=take;left-=take;
          if(this.decim>ratio-1e-7){
            this.input(t-(x.length-i-1+left)/fs,this.sum/ratio);
            this.sum=0;this.decim=0;
          }
        }
      }
    }
    this.voice.push({t,hz:a.db> -58&&a.periodicity>.8?a.pitch:null});
    for(const rows of [this.frames,this.blocks,this.voice])while(rows.length&&rows[0].t<t-STUDY_WINDOW-.6)rows.shift();
  }
  at(t){
    if(!this.frames.length||this.last<t-.32)return {status:'等待音频'};
    const range=v=>v.t>t-STUDY_WINDOW&&v.t<=t+1e-7;
    const frames=this.frames.filter(v=>v.t>=t-STUDY_WINDOW-1e-7&&v.t<=t+1e-7),blocks=this.blocks.filter(range).slice(-160),voice=this.voice.filter(range);
    if(frames.length<91||blocks.length<58)return {status:'正在采集声音'};
    const voiced=voice.filter(v=>Number.isFinite(v.hz));
    if(voiced.length<12||voiced.length<.055*voice.length||t-voiced.at(-1).t>1.8)return {status:'等待清晰语音'};
    const hz=spectralTools.stats(voiced.map(v=>v.hz));
    const spread=spectralTools.stats(frames.map(v=>v.spectral_centroid));
    if(spread.m<300||spread.s<45||hz.s<.6)return {status:'周期音缺少语音变化'};
    const vector=spectralTools.describe(frames,blocks);
    if(!vector||!Object.values(vector).every(Number.isFinite))return {status:'声音不足'};
    return {status:'声音已接入',vector,seconds:blocks.length*.05};
  }
}
const studyVoice=new AcousticWindow();
