'use strict';
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const pad=n=>String(n).padStart(2,'0');
const fmt=t=>!Number.isFinite(t)?'--:--':(t>=3600?pad(Math.floor(t/3600))+':':'')+pad(Math.floor(t/60)%60)+':'+pad(Math.floor(t)%60);
const precise=t=>fmt(t)+'.'+Math.floor(t*10)%10;
const dec=(v,n=1)=>Number.isFinite(v)?v.toFixed(n):'—';
const degrees=180/Math.PI;
function quantile(values,f=.5){
  const a=values.filter(Number.isFinite).sort((x,y)=>x-y);
  if(!a.length)return null;
  const i=(a.length-1)*f;
  return a[Math.floor(i)]+(i%1)*(a[Math.ceil(i)]-a[Math.floor(i)]);
}
const len=(p,q,r)=>Math.hypot((p[0]-q[0])*r,p[1]-q[1]);
function measure(face,pose,w,h){
  if(!face.n)return {issue:'未检测到人脸'};
  if(face.n>1)return {issue:'检测到多人'};
  const {f,m,eyes}=face,r=w/h;
  if(!m||!eyes||!f?.length||!m.every(Number.isFinite))return {issue:'跟踪不稳定'};
  const width=Math.max(len(f[234],f[454],r),len(f[1],f[234],r),len(f[1],f[454],r));
  if(width*h<55||len(f[10],f[152],r)*h<74)return {issue:'人脸过小'};
  if([10,152,33,263,1,61,291].some(i=>f[i][0]<.002||f[i][0]>.998||f[i][1]<.002||f[i][1]>.998))
    return {issue:'人脸超出画面'};
  const yaw=Math.atan2(m[8],m[10])*degrees;
  const pitch=Math.atan2(-m[9],Math.hypot(m[8],m[10]))*degrees;
  const roll=Math.atan2(m[1],m[5])*degrees;
  if(Math.abs(yaw)>72||Math.abs(pitch)>54||Math.abs(roll)>82)return {issue:'面部角度过大'};
  const nearFront=Math.abs(yaw)<36&&Math.abs(pitch)<29;
  const lips=nearFront?clamp(100*len(f[13],f[14],r)/Math.max(.01,len(f[61],f[291],r)),0,160):null;
  const closed=nearFront&&eyes.every(Number.isFinite)?Math.min(...eyes):null;
  let shoulder=null;
  if(pose){
    const a=pose[11],b=pose[12],span=len(a,b,r);
    if([a,b].every(p=>p[3]>.65&&p[0]>0&&p[0]<1&&p[1]>0&&p[1]<1)
      &&span>.11&&Math.abs((a[0]+b[0])*.5-f[1][0])*r<.85*span&&(a[1]+b[1])/2>f[1][1])
      shoulder={x:(a[0]+b[0])*r*.5,y:(a[1]+b[1])*.5,span};
  }
  return {yaw,pitch,roll,lips,closed,shoulder};
}
const trackInfo={
  yaw:['左右转头','#61e6c1','°'],pitch:['抬头低头','#77b7ff','°'],roll:['头部侧倾','#b49aff','°'],
  lips:['唇部开合','#ffb577','%'],shift:['肩部位移','#89b6ff','%'],blink:['眨眼','#c9a6ff','次'],
  long:['持续闭眼','#c9a6ff','秒'],mark:['问题标记','#f5d680',''],base:['校准完成','#61e6c1',''],
  lost:['跟踪中断','#a4b0b9',''],reset:['重新校准','#a4b0b9','']
};
const sensitivity={low:1.45,normal:1,high:.72};
const basesec=3.5;
class Tracker {
  constructor(onEvent=()=>{}){
    this.onEvent=onEvent;
    this.samples=new Map();
    this.events=[];
    this.id=0;
    this.segment=0;
    this.level='normal';
    this.autoReset=true;
    this.reset();
  }
  reset(){
    this.anchor=null;this.calib=[];this.shoulders=[];
    this.progress=0;this.unsteady=false;
    this.discontinuity();
  }
  discontinuity(){
    this.latches={};this.cool={};this.eyeStart=null;this.wasOpen=false;
    this.previous=null;this.badSince=null;this.last=null;this.smooth=null;this.lost=false;
    if(!this.anchor){this.calib=[];this.progress=0;this.unsteady=false}
    this.shoulders=[];
  }
  add(t,key,label=trackInfo[key][0],detail=''){
    const margin=key==='blink'?.18:key==='base'||key==='reset'?.12:1.25;
    const a=this.events;
    let i=a.length;
    while(i>0&&a[i-1].t>t)i--;
    if(key!=='mark'){
      for(let j=i-1;j>=0&&a[j].t>=t-margin;j--)if(a[j].key===key)return;
      for(let j=i;j<a.length&&a[j].t<=t+margin;j++)if(a[j].key===key)return;
    }
    const event={id:++this.id,t,key,label,detail};
    a.splice(i,0,event);this.onEvent(event);
    return event;
  }
  capture(t,x){
    if(Math.abs(x.yaw)>32||Math.abs(x.pitch)>30||Math.abs(x.roll)>25){
      this.calib=[];this.progress=0;this.unsteady=true;return;
    }
    this.calib.push({...x,t});
    while(this.calib.length>1&&this.calib[1].t<=t-basesec)this.calib.shift();
    this.progress=clamp((t-this.calib[0].t)/basesec,0,1);
    if(this.progress<.999||this.calib.length<7)return;
    const b={};
    for(const key of ['yaw','pitch','roll','lips']){
      const a=this.calib.map(v=>v[key]);b[key]=quantile(a)??0;
      if(key!=='lips'&&quantile(a,.9)-quantile(a,.1)>15){
        this.unsteady=true;this.progress=.98;return;
      }
    }
    this.anchor=b;this.segment++;this.progress=1;this.unsteady=false;
    this.shoulders=this.calib.filter(v=>v.shoulder).map(v=>({...v.shoulder,t:v.t}));
    this.calib=[];this.add(t,'base','参考姿态已建立','第 '+this.segment+' 段');
  }
  shift(t,s){
    if(!s||!this.anchor)return null;
    const b=this.anchor;
    if(!b.span){
      this.shoulders.push({...s,t});
      if(this.shoulders.length<4||t-this.shoulders[0].t<.75)return null;
      for(const k of ['x','y','span'])b[k]=quantile(this.shoulders.map(v=>v[k]));
      this.shoulders=[];
    }
    return 100*Math.hypot(s.x-b.x,s.y-b.y)/b.span;
  }
  blink(t,value){
    if(value===null){this.wasOpen=false;this.eyeStart=null;return}
    if(value>.46&&this.wasOpen&&this.eyeStart===null)this.eyeStart=t;
    if(value<.25){
      if(this.eyeStart!==null){
        const duration=t-this.eyeStart;
        if(duration>=.032&&duration<=.55)this.add(this.eyeStart,'blink','眨眼',dec(duration,2)+' 秒');
        else if(duration>.55)this.add(this.eyeStart,'long','持续闭眼',dec(duration,1)+' 秒');
        this.eyeStart=null;
      }
      this.wasOpen=true;
    }
  }
  test(t,k,v,limit,label,active){
    const a=Math.abs(v),factor=sensitivity[this.level];
    const threshold=limit*factor;
    if(v===null||a<threshold*.68||this.latches[k]?.sign!==Math.sign(v))delete this.latches[k];
    if(v===null||a<threshold)return;
    const latch=this.latches[k]??={t,sign:Math.sign(v),fired:false};
    active.push({key:k,label,strength:a/threshold});
    if(t-latch.t<(k==='lips'?.15:.12))return;
    if(!latch.fired&&t-(this.cool[k]??-10)>(k==='lips'?2.5:1.1)){
      this.add(t,k,label,dec(a)+trackInfo[k][2]);
      latch.fired=true;this.cool[k]=t;
    }
  }
  feed(t,x){
    const gap=this.last===null?0:t-this.last;
    if(gap<0||gap>.75)this.discontinuity();
    if(gap>.25){this.eyeStart=null;this.wasOpen=false}
    this.last=t;
    const row={t,state:'',segment:this.segment,level:this.level};
    if(x.issue){
      row.state=x.issue;row.issue=true;this.badSince??=t;
      this.eyeStart=null;this.wasOpen=false;this.latches={};this.smooth=null;
      if(t-this.badSince>.45&&!this.anchor){this.calib=[];this.progress=0}
      if(t-this.badSince>.65&&!this.lost&&this.previous){
        this.add(this.badSince,'lost',x.issue);this.lost=true;
      }
      if(this.autoReset&&this.anchor&&t-this.badSince>2.5){
        this.reset();this.add(t,'reset','等待重新校准','跟踪中断');
      }
    }else{
      this.previous=true;this.badSince=null;this.lost=false;
      if(!this.anchor)this.capture(t,x);
      this.blink(t,x.closed);
      row.closed=x.closed===null?null:x.closed*100;
      row.lips=x.lips;
      row.segment=this.segment;
      if(this.anchor){
        const a=this.anchor;
        const y={yaw:x.yaw-a.yaw,pitch:x.pitch-a.pitch,roll:x.roll-a.roll,shift:this.shift(t,x.shoulder)};
        for(const k of Object.keys(y)){
          const old=this.smooth?.[k];
          row[k]=old==null||y[k]===null?y[k]:old+(y[k]-old)*(1-Math.exp(-Math.max(.01,gap)/.085));
        }
        this.smooth=row;
        const active=[];
        this.test(t,'yaw',row.yaw,15,'左右转头',active);
        this.test(t,'pitch',row.pitch,12,row.pitch>0?'低头':'抬头',active);
        this.test(t,'roll',row.roll,13,'头部侧倾',active);
        this.test(t,'shift',row.shift,10,'肩部移动',active);
        this.test(t,'lips',row.lips,Math.max(a.lips+15,22),'嘴部张开',active);
        if(this.eyeStart!==null&&t-this.eyeStart>.55)active.push({key:'long',label:'持续闭眼',strength:1});
        active.sort((p,q)=>q.strength-p.strength);
        row.active=active.map(v=>v.label);
        row.state=active[0]?.label||'姿态平稳';
        row.primary=active[0]?.key;
        row.head=Math.max(Math.abs(row.yaw),Math.abs(row.pitch),Math.abs(row.roll));
      }else{row.state='采集参考姿态';row.calibrating=true}
    }
    this.samples.set(Math.floor(t*10+.00001),row);
    return row;
  }
  recentBlinks(t){
    let n=0;
    for(let i=this.events.length-1;i>=0;i--){
      const ev=this.events[i];if(ev.t<t-30)break;
      if(ev.t<=t&&ev.key==='blink')n++;
    }
    return n;
  }
  range(from,to){
    const out=[];
    for(let i=Math.max(0,Math.floor(from*10));i<=Math.floor(to*10+.00001);i++){
      const s=this.samples.get(i);if(s&&s.t<=to+.001)out.push(s)
    }
    return out;
  }
}
