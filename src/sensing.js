'use strict';
const facialNames=['内眉抬起','外眉抬起','眉部下压','眼睑上提','眼周收缩','鼻翼收缩','双唇压紧','嘴角上提','嘴角下压','双唇前突','脸颊抬起'];
const dimensions=['faceMove','gaze','bodyMove','voiceMove'];
const dimensionLabels=['面部','眼动','肢体','声音'];
Object.assign(trackInfo,{
 faceMove:['面部变化','#61e6c1',''],gaze:['虹膜偏移','#c9a6ff','%'],bodyMove:['肢体变化','#89b6ff',''],voiceMove:['声音变化','#ffb577',''],
 eyeMove:['眼动变化','#c9a6ff',''],mix:['综合变化','#69e6c3',''],pitchHz:['基频','#ffb577',' Hz'],volume:['响度','#8ecbff',' dBFS'],
 toneSlope:['短时升降','#92cfff',' 半音'],toneRange:['音高跨度','#fade90',' 半音'],pitchDelta:['音高偏移','#ffb577',' 半音'],arm:['手臂位移','#88ccf5','%'],pause:['低声间隔','#ffbe83','秒'],
 gazeX:['虹膜水平偏移','#be9eff','%'],gazeY:['虹膜垂直偏移','#7bbdff','%'],shortMove:['短时面部动作','#61e6c1','秒'],
 brow:['眉部变化','#64e6c5',''],cheek:['眼周及鼻翼','#bb9dff',''],corner:['唇部变化','#f7bc86',''],tilt:['肩线角度','#8dc2ff','°']
});
function irisLocation(f,ratio){
  if(!f||f.length<478)return null;
  function eye(a,b,center,top,bot){
    const dx=(f[b][0]-f[a][0])*ratio,dy=f[b][1]-f[a][1],n=dx*dx+dy*dy;
    if(n<1e-6||len(f[top],f[bot],ratio)/Math.sqrt(n)<.115)return null;
    const x=(f[center][0]-f[a][0])*ratio,y=f[center][1]-f[a][1];
    const u=(dx*x+dy*y)/n,v=(dx*y-dy*x)/n;
    return u>.06&&u<.94&&Math.abs(v)<.37?[u,v]:null;
  }
  const left=eye(33,133,468,159,145),right=eye(362,263,473,386,374);
  if(!left||!right||Math.abs(left[0]-right[0])>.32)return null;
  return [(left[0]+right[0])/2,(left[1]+right[1])/2];
}
function limbPosition(p,ratio){
  if(!p)return null;
  const a=p[11],b=p[12],span=len(a,b,ratio);
  if(span<.08)return null;
  const joint=k=>{
    const v=p[k];
    if(!v||v[3]<.72||v[0]<.01||v[0]>.99||v[1]<.01||v[1]>.99)return null;
    return [((v[0]-(a[0]+b[0])/2)*ratio)/span,(v[1]-(a[1]+b[1])/2)/span];
  };
  return {points:[13,14,15,16].map(joint),tilt:Math.atan2(a[1]-b[1],(a[0]-b[0])*ratio)*degrees};
}
const finite=Number.isFinite;
const magnitude=(x,lo,hi)=>100*clamp((Math.abs(x)-lo)/(hi-lo),0,1);
function combine(v){
  const a=v.filter(finite);
  if(a.length<2)return null;
  return Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);
}
class Sensors{
  constructor(){this.reset()}
  reset(){
    this.anchor=null;this.init=[];this.faceInit=[];this.eyeInit=[];this.bodyInit=[];
    this.segment=null;this.breakStream();
  }
  breakStream(){
    this.history=[];this.last=null;this.brief=[];this.cool={};this.held={};this.smooth={};
    this.lastPause=null;this.lastAction=null;this.lastEye=null;
    if(this.anchor===null){this.init=[];this.eyeInit=[];this.faceInit=[];this.bodyInit=[]}
  }
  moving(k,v,dt,decay=.16){
    if(!finite(v)){delete this.smooth[k];return null}
    const was=this.smooth[k];return this.smooth[k]=was==null?v:was+(v-was)*(1-Math.exp(-dt/decay));
  }
  raise(tr,r,key,yes,name,text,hold=.18,gap=2.7){
    if(!yes){delete this.held[key];return}
    const start=this.held[key]??={at:r.t,done:false};
    if(!start.done&&r.t-start.at>=hold&&r.t-(this.cool[key]??-60)>gap){
      tr.add(r.t,key,name,text);this.cool[key]=r.t;start.done=true;
    }
  }
  calibrate(d,iris,limb,r){
    if(!this.anchor&&r.calibrating&&this.segment!==null&&this.segment!==r.segment)this.reset();
    if(!this.anchor)this.init.push(r.t);
    if(!this.anchor?.actions&&d)this.faceInit.push(d);
    if(!this.anchor?.eye&&iris)this.eyeInit.push(iris);
    if(this.anchor?.tilt==null&&limb)this.bodyInit.push(limb.tilt);
    for(const list of [this.faceInit,this.eyeInit,this.bodyInit,this.init])if(list.length>120)list.shift();
    if(r.calibrating)return;
    this.anchor??={};this.segment=r.segment;
    if(!this.anchor.actions&&this.faceInit.length>=7){
      this.anchor.actions=facialNames.map((_,i)=>quantile(this.faceInit.map(x=>x[i])));this.faceInit=[];
    }
    if(!this.anchor.eye&&this.eyeInit.length>=7){
      this.anchor.eye=[0,1].map(i=>quantile(this.eyeInit.map(x=>x[i])));this.eyeInit=[];
    }
    if(this.anchor.tilt==null&&this.bodyInit.length>=4){this.anchor.tilt=quantile(this.bodyInit);this.bodyInit=[]}
  }
  face(r,acts,dt,tr){
    if(!acts||!this.anchor?.actions){this.brief=[];this.lastAction=null;delete this.held.faceMove;delete this.smooth.face;return}
    const delta=acts.map((v,i)=>Math.abs(v-this.anchor.actions[i])*100);
    const peak=Math.max(...delta),k=delta.indexOf(peak);
    r.brow=Math.max(...delta.slice(0,3));r.cheek=Math.max(delta[3],delta[4],delta[5],delta[10]);r.corner=Math.max(...delta.slice(6,10));
    r.faceMove=this.moving('face',magnitude(peak,2,43),dt,.09);
    r.expression=peak>=7?facialNames[k]+(acts[k]<this.anchor.actions[k]?'减弱':''):'局部变化小';
    r.actionPeak=peak;
    const step=r.t-(this.lastAction??r.t);this.lastAction=r.t;
    this.raise(tr,r,'faceMove',peak>=21,r.expression,'系数变化 '+dec(peak,0),.14);
    if(r.lowDetail||step>.068||!(step>0)||r.head>10){this.brief=[];return}
    for(let i=0;i<delta.length;i++){
      if(i===6||i===9||r.closed>22&&(i===3||i===4||i===10)){this.brief[i]=null;continue}
      const v=100*(acts[i]-this.anchor.actions[i]),armed=this.brief[i];
      if(!armed&&v>13)this.brief[i]={t:r.t,peak:v,n:1};
      if(armed){
        armed.n++;armed.peak=Math.max(armed.peak,v);
        const dur=r.t-armed.t;
        if(v<6){
          if(dur>=.065&&dur<=.50&&armed.n>=3&&armed.peak>16&&r.t-(this.cool.shortMove??-10)>.65){
            tr.add(armed.t,'shortMove',facialNames[i]+'后回落',Math.round(1000*dur)+' ms');
            this.cool.shortMove=r.t;
          }
          this.brief[i]=null;
        }
      }
    }
  }
  eyes(r,iris,dt,tr){
    if(!iris||!this.anchor?.eye){
      this.lastEye=null;delete this.held.gaze;this.smooth.ix=this.smooth.iy=null;return
    }
    const raw=iris.map((v,i)=>100*(v-this.anchor.eye[i]));
    r.gazeX=this.moving('ix',raw[0],dt,.11);r.gazeY=this.moving('iy',raw[1],dt,.11);
    r.gaze=Math.hypot(r.gazeX,r.gazeY);
    r.eyeMove=magnitude(r.gaze,2,18);
    r.gazeText=r.gaze<5?'接近参考位置':Math.abs(r.gazeX)>Math.abs(r.gazeY)?'水平偏移':'垂直偏移';
    this.raise(tr,r,'gaze',r.gaze>8.5,'虹膜'+r.gazeText,dec(r.gaze)+'% 眼宽',.22);
  }
  body(r,limb,tr){
    if(!this.anchor||!finite(r.head))return;
    const past=this.history.find(z=>r.t-z.t<=.62&&r.t-z.t>=.26&&z.limb);
    const distances=[];
    if(limb&&past){
      for(let i=0;i<4;i++){
        const j=limb.points[i],k=past.limb.points[i];
        if(j&&k)distances.push(100*Math.hypot(j[0]-k[0],j[1]-k[1]));
      }
    }
    r.arm=distances.length?Math.max(...distances):null;
    r.tilt=limb&&this.anchor.tilt!=null?Math.abs(limb.tilt-this.anchor.tilt):null;
    r.bodyMove=!limb?null:Math.max(magnitude(r.head,3,32),magnitude(r.shift??0,2,19),magnitude(r.tilt??0,2,14),magnitude(r.arm??0,6,55));
    r.bodyText=!limb?'未跟踪到双肩':r.arm>=18?'手臂移动':r.shift>=9?'肩部位移':r.tilt>6?'肩线倾斜':r.head>=10?'头部偏转':r.shift!=null?'头肩变化小':'等待肩部参考';
    this.raise(tr,r,'arm',r.arm>=28,'手臂移动',dec(r.arm)+'% 肩宽',.13);
    this.history.push({t:r.t,limb});while(this.history.length&&this.history[0].t<r.t-.7)this.history.shift();
  }
  audio(r,a,tr){
    if(!a)return;
    Object.assign(r,{pitchHz:a.pitch,volume:a.volume,pitchDelta:a.pitchDelta,toneRange:a.toneRange,toneSlope:a.toneSlope,
      soundLabel:a.soundLabel,quiet:a.quiet,baselineHz:a.baseHz});
    if(a.pitchDelta!=null){
      r.voiceMove=Math.max(magnitude(a.pitchDelta,1.2,9),magnitude(a.toneSlope||0,1.5,8),magnitude(a.volumeDelta||0,5,19)*.8);
      this.raise(tr,r,'voiceMove',Math.abs(a.pitchDelta)>4.7,a.pitchDelta>0?'音高上升':'音高下降',dec(a.pitch)+' Hz',.15);
    }else delete this.held.voiceMove;
    this.raise(tr,r,'pause',a.quiet>=.55&&!!a.baseHz,'低声间隔','超过 0.55 秒',.02,2.8);
  }
  feed(r,d,p,m,ratio,a,tr){
    if(r.issue){
      this.breakStream();if(!tr.anchor){this.reset();if(typeof speech!=='undefined')speech.reset()}return;
    }
    if(this.last!=null&&(r.t-this.last>.45||r.t<this.last))this.breakStream();
    const dt=clamp(r.t-(this.last??r.t-.06),.012,.3);this.last=r.t;
    if(r.calibrating&&this.anchor)this.reset();
    const frontal=Math.abs(m.yaw)<31&&Math.abs(m.pitch)<25&&Math.abs(m.roll)<28;
    const acts=frontal&&d.actions?.every(finite)?d.actions:null;
    const iris=frontal&&Math.abs(m.yaw)<22&&Math.abs(m.pitch)<17&&Math.max(...d.eyes)<.29?irisLocation(d.f,ratio):null;
    const limb=m.shoulder?limbPosition(p,ratio):null;
    this.calibrate(acts,iris,limb,r);
    this.audio(r,a,tr);
    if(r.calibrating)return;
    this.face(r,acts,dt,tr);this.eyes(r,iris,dt,tr);this.body(r,limb,tr);
    const values=[r.faceMove,r.eyeMove,r.bodyMove,r.voiceMove];
    const names=dimensionLabels.filter((_,i)=>finite(values[i]));
    r.channels=names.length;r.available=names.join('、');
    r.mix=combine(values);
    if(!finite(r.mix))return;
    const ranked=values.map((v,i)=>({v,k:dimensionLabels[i]})).filter(x=>x.v>31).sort((a,b)=>b.v-a.v);
    r.reasons=ranked.map(x=>x.k).join('、');
    this.raise(tr,r,'mix',ranked.length>=2&&r.mix>=46,'多项变化',r.reasons,.22,3);
  }
}
const sensors=new Sensors();
