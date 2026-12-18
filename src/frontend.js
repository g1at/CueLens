'use strict';
// Shared radix-2 FFT. Kept local so a file:// launch never fetches a signal library.
class RadixTransform{
  constructor(n){
    this.size=n;
    this.index=new Uint16Array(n);
    this.cos=new Float64Array(n/2);this.sin=new Float64Array(n/2);
    const bits=Math.log2(n);
    for(let i=0;i<n;i++){
      let j=i,k=0;
      for(let b=0;b<bits;b++){k=(k<<1)|(j&1);j>>=1}
      this.index[i]=k;
      if(i<n/2){
        const a=2*Math.PI*i/n;this.cos[i]=Math.cos(a);this.sin[i]=-Math.sin(a);
      }
    }
  }
  run(re,im){
    const N=this.size;
    for(let i=1;i<N;i++){
      const j=this.index[i];
      if(i<j){
        const t=re[j],s=im[j];
        re[j]=re[i];im[j]=im[i];re[i]=t;im[i]=s;
      }
    }
    for(let step=2;step<=N;step*=2){
      const jump=N/step,half=step>>1;
      for(let start=0;start<N;start+=step){
        for(let ix=0;ix<half;ix++){
          const l=start+ix,r=l+half,c=this.cos[ix*jump],s=this.sin[ix*jump];
          const u=c*re[r]-s*im[r],v=c*im[r]+s*re[r];
          re[r]=re[l]-u;im[r]=im[l]-v;re[l]+=u;im[l]+=v;
        }
      }
    }
  }
}
// Constant-Q sections, 16 kHz mono input. Approximate the research recording
// chain, not the sound the user hears. Playback/microphone monitoring bypass it.
class Section{
  constructor(kind,hz,q,gainDB=0){
    const w=2*Math.PI*hz/16000,c=Math.cos(w),a=Math.sin(w)/(2*q),g=10**(gainDB/40);
    const d=1+(kind==='peak'?a/g:a);
    this.a1=-2*c/d;this.a2=2/d-1;
    if(kind==='peak'){
      this.b0=(1+a*g)/d;this.b1=-2*c/d;this.b2=(1-a*g)/d;
    }else{
      const sign=kind==='high'?-1:1;
      this.b0=(1-sign*c)/(2*d);this.b1=2*sign*this.b0;this.b2=this.b0;
    }
    this.reset();
  }
  reset(){this.z1=this.z2=0}
  sample(x){
    const y=x*this.b0+this.z1;
    this.z1=x*this.b1-y*this.a1+this.z2;this.z2=x*this.b2-y*this.a2;
    return y;
  }
}
const taper=Float64Array.from({length:512},(_,i)=>Math.sin(Math.PI*(i+.5)/512)**2);
class VoiceFilter{
  constructor(receiver){
    this.sink=receiver;
    this.hi=new Section('high',80,.707);
    this.lo=new Section('low',3000,.707);
    this.peak=new Section('peak',1000,5,3);
    this.data=new Float64Array(512);this.tail=new Float64Array(256);
    this.reset();
  }
  reset(){
    this.hi.reset();this.lo.reset();this.peak.reset();
    this.data.fill(0);this.tail.fill(0);this.used=256;this.started=false;
  }
  sample(t,x){
    this.data[this.used++]=this.lo.sample(this.hi.sample(x))*3;
    if(this.used<512)return;
    // Smooth attenuation over 32 ms blocks with 50% overlap and a 12 dB
    // attenuation limit. This is a time-domain approximation only. Exact
    // FFmpeg spectral denoising is not available on unprocessed webcam audio.
    const threshold=this.floorPower??Math.pow(10,-25/20);
    let total=0;
    for(let i=0;i<512;i++)total+=this.data[i]*this.data[i]/512;
    const gain=.251188643+.748811357*total/(threshold*threshold+total+1e-12);
    for(let i=0;i<256;i++){
      if(this.started){
        const v=this.peak.sample(this.tail[i]+this.data[i]*taper[i]*gain);
        this.sink.accept(t-(511-i)/16000,Math.min(32767,Math.max(-32768,Math.round(32768*v)))/32768);
      }
      this.tail[i]=this.data[i+256]*taper[i+256]*gain;
    }
    this.started=true;this.data.copyWithin(0,256);this.used=256;
  }
}
