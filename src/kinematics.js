'use strict';
// Same canonical coordinate extraction used for the public research data and
// the in-browser tracker. Only changes (ranges and differences) enter the model.
const FACE_KEYS=['lid','ix','iy','brow','browDiff','lips','mouth','corner','turn','nod','roll'];
const BODY_KEYS=['noseX','noseY','shoulder','distance','side'];
const ARM_KEYS=['elbowLX','elbowLY','elbowRX','elbowRY','wristLX','wristLY','wristRX','wristRY'];
const PULSE_KEYS=['brow','browDiff','corner','lips','lid'];
const pairKeys=keys=>keys.flatMap(k=>[k+'Range',k+'Step']);
const FIELDS_FACE=[...pairKeys(FACE_KEYS),...PULSE_KEYS.map(k=>k+'Pulse')];
const FIELDS_BODY=[...FIELDS_FACE,...pairKeys(BODY_KEYS)];
const IMAGE_KEYS=[...FIELDS_BODY,...pairKeys(ARM_KEYS)];
// Fixed 12-bin trajectory for the temporal branch. Centre each channel on
// its own clip. Do not pass identity, absolute position, time or frame count.
function trajectory(rolling,keys){
  const out=Array.from({length:12},()=>[]);
  for(const key of keys){
    const valid=rolling.filter(v=>Number.isFinite(v[key]));
    const first=valid[0].t,span=valid.at(-1).t-first;
    const cells=new Float64Array(12),count=new Uint16Array(12);
    for(const row of valid){
      const i=Math.min(11,Math.floor((row.t-first)*12/span));
      cells[i]+=row[key];count[i]++;
    }
    for(let i=0;i<12;i++)if(count[i])cells[i]/=count[i];
    for(let i=0;i<12;i++)if(!count[i]){
      let a=i-1,b=i+1;
      while(a>0&&!count[a])a--;
      while(b<11&&!count[b])b++;
      cells[i]=cells[a]+(cells[b]-cells[a])*(i-a)/(b-a);
    }
    const centre=cells.reduce((s,x)=>s+x,0)/12;
    const factor=key==='roll'||key==='shoulder'?15:60;
    for(let i=0;i<12;i++)out[i].push(Math.asinh((cells[i]-centre)*factor));
  }
  return out;
}
function geometricFrame(t,f,p,ratio){
  const rows={t};
  function good(a){
    return !!a&&Number.isFinite(a[0])&&Number.isFinite(a[1])&&a[0]>.002&&a[0]<.998&&a[1]>.002&&a[1]<.998;
  }
  function basis(a,b){
    if(!good(a)||!good(b))return;
    const dx=(b[0]-a[0])*ratio,dy=b[1]-a[1];
    const L=Math.hypot(dx,dy);
    if(L<.008)return;
    const x=dx/L,y=dy/L,m=(a[0]+b[0])*ratio/2,n=(a[1]+b[1])/2;
    return {L,x,y,angle:Math.atan2(y,x),m,n,
      u:r=>((r[0]*ratio-m)*x+(r[1]-n)*y)/L,
      v:r=>((r[1]-n)*x-(r[0]*ratio-m)*y)/L};
  }
  const shoulder=p&&basis(p[12],p[11]);
  let body;
  if(shoulder&&shoulder.L>.085&&good(p[0])){
    const a=shoulder.u(p[0]),b=shoulder.v(p[0]);
    if(Math.abs(a)<.74&&b> -1.7&&b<-.06){
      body=shoulder;
      rows.noseX=a;rows.noseY=b;
      rows.shoulder=shoulder.angle;
      rows.distance=Math.log(shoulder.L);
      rows.sx=shoulder.m;rows.sy=shoulder.n;rows.span=shoulder.L;
      // In the live tracker require actual arm visibility. The released CSV
      // does not supply visibility scores, so also check joint proportions.
      const visible=(r)=>good(r)&&(r[3]===undefined||r[3]>.58);
      if([13,14,15,16].every(i=>visible(p[i]))){
        const segments=[[13,11],[14,12],[15,13],[16,14]];
        if(segments.every(([i,j])=>{
          const d=Math.hypot(shoulder.u(p[i])-shoulder.u(p[j]),shoulder.v(p[i])-shoulder.v(p[j]));
          return d>.105&&d<1.38;
        })){
          for(let i=0;i<4;i++){
            rows[ARM_KEYS[2*i]]=shoulder.u(p[13+i]);
            rows[ARM_KEYS[2*i+1]]=shoulder.v(p[13+i]);
          }
        }
      }
    }
  }
  if(!f||![33,133,263,362,1,10,152,61,291,13,14,105,334,145,159,374,386].every(i=>good(f[i])))return rows;
  const e=basis(f[33],f[263]);
  if(!e||e.L<.037||e.v(f[10])>-.18||e.v(f[152])<.58)return rows;
  // Distinguish an inverted or sideways detection from actual head movement.
  if(body&&body.x*e.x+body.y*e.y<Math.cos(.58))return rows;
  const height=e.v(f[152])-e.v(f[10]),turn=e.u(f[1]),nod=e.v(f[1]);
  if(height<1.28||height>2.85||Math.abs(turn)>.31||nod<.045||nod>.78)return rows;
  const aperture=e.v(f[14])-e.v(f[13]),width=e.u(f[291])-e.u(f[61]);
  if(width<.165||width>.94||aperture<-.05||aperture>.57)return rows;
  const browL=-e.v(f[105]),browR=-e.v(f[334]);
  const left=basis(f[33],f[133]),right=basis(f[362],f[263]);
  if(!left||!right||left.L/e.L<.135||right.L/e.L<.135||left.L/e.L>.47||right.L/e.L>.47)return rows;
  const lidL=left.v(f[145])-left.v(f[159]),lidR=right.v(f[374])-right.v(f[386]);
  const lid=(lidL+lidR)/2;
  if(!(lid>=-.08&&lid<.78))return rows;
  Object.assign(rows,{lid,brow:(browL+browR)/2,browDiff:browL-browR,lips:Math.max(0,aperture),mouth:width,
    corner:(e.v(f[13])+e.v(f[14])-e.v(f[61])-e.v(f[291]))/2,turn,nod,roll:e.angle});
  if(good(f[468])&&good(f[473])&&Math.min(lidL,lidR)>.105&&Math.abs(turn)<.24){
    const x1=left.u(f[468]),x2=right.u(f[473]),y1=left.v(f[468]),y2=right.v(f[473]);
    if(Math.abs(x1-x2)<.29&&Math.max(Math.abs(x1),Math.abs(x2))<.45&&Math.max(Math.abs(y1),Math.abs(y2))<.30){
      rows.ix=(x1+x2)*.5;rows.iy=(y1+y2)*.5;
    }
  }
  return rows;
}
function geometryChannel(raw,at,windowSeconds,pose){
  const used=raw.filter(r=>Number.isFinite(pose?r.noseX:r.turn));
  const total=raw.length;
  if(!total||used.length<14||used.length<total*.55||at-used.at(-1).t>.42||used.at(-1).t-used[0].t<2.55)return null;
  if(used.some((r,i)=>i&&r.t-used[i-1].t>1.20))return null;
  const gaze=used.filter(r=>Number.isFinite(r.ix));
  if(!pose&&(gaze.length<9||gaze.length<used.length*.32))return null;
  const validBody=pose?used:[];
  const body=pose&&used.length>=total*.65;
  if(pose&&!body)return null;
  const validArms=validBody.filter(r=>Number.isFinite(r.wristRY));
  let arms=body&&validArms.length>=14&&validArms.length>=used.length*.65&&at-validArms.at(-1).t<.45;
  // Translate the shoulder centre into a relative sideways offset in units of
  // shoulder width. Rotation discontinuities at +/- pi are unwrapped locally.
  const first=validBody[0],theta=first?.shoulder||0;
  const unwrap=(x,o)=>Math.atan2(Math.sin(x-o),Math.cos(x-o));
  const rolling=used.map(v=>{
    const u={...v};
    if(!pose)u.roll=unwrap(v.roll,used[0].roll);
    if(pose){
      u.shoulder=unwrap(v.shoulder,theta);
      u.side=((v.sx-first.sx)*Math.cos(theta)+(v.sy-first.sy)*Math.sin(theta))/first.span;
    }
    return u;
  });
  const vector={};
  for(const key of (pose?[...BODY_KEYS,...ARM_KEYS]:FACE_KEYS)){
    if(!arms&&ARM_KEYS.includes(key))break;
    const vals=[],steps=[];
    let last=null;
    for(const row of rolling){
      if(!Number.isFinite(row[key]))continue;
      vals.push(row[key]);
      if(last&&row.t-last.t>=.07&&row.t-last.t<=.26){
        steps.push(Math.abs(row[key]-last[key])*Math.sqrt(.1/(row.t-last.t)));
      }
      last=row;
    }
    if(vals.length<8||steps.length<4){
      if(!ARM_KEYS.includes(key))return null;
      arms=false;break;
    }
    const factor=key==='roll'||key==='shoulder'?15:60;
    vector[key+'Range']=Math.log1p(factor*Math.max(0,quantile(vals,.9)-quantile(vals,.1)));
    vector[key+'Step']=Math.log1p(factor*quantile(steps,.65));
  }
  // A brief excursion must return toward both neighboring observations.
  // This measures a local motion, without assigning an emotion or an intent.
  if(!pose)for(const key of PULSE_KEYS){
    const pulses=[];
    for(let i=1;i<used.length-1;i++){
      const mid=used[i];let a=i-1,b=i+1;
      while(a>0&&mid.t-used[a].t<.15)a--;
      while(b<used.length-1&&used[b].t-mid.t<.15)b++;
      const x=mid.t-used[a].t,y=used[b].t-mid.t;
      if(x<.085||y<.085||x>.29||y>.29||x+y>.52)continue;
      const rise=mid[key]-used[a][key],fall=mid[key]-used[b][key];
      pulses.push(rise*fall>0?Math.min(Math.abs(rise),Math.abs(fall)):0);
    }
    if(pulses.length<5)return null;
    vector[key+'Pulse']=Math.log1p(60*quantile(pulses,.90));
  }
  if(!arms&&body)for(const k of ARM_KEYS){delete vector[k+'Step'];delete vector[k+'Range']}
  const series=trajectory(rolling,pose?[...BODY_KEYS,...(arms?ARM_KEYS:[])]:FACE_KEYS);
  return {vector,series,eyes:!pose,body,arms,seconds:Math.min(windowSeconds,at-used[0].t+.1),count:used.length};
}
function imageDescriptor(samples,at,windowSeconds=8){
  const raw=samples.filter(r=>r.t>=at-windowSeconds&&r.t<=at+.03);
  // Mask the two landmark sources independently. Losing an eye landmark
  // must not turn shoulder movement into a spurious jump or a missing value.
  const face=geometryChannel(raw,at,windowSeconds,false);
  const pose=geometryChannel(raw,at,windowSeconds,true);
  if(!pose)return face;
  if(!face)return pose;
  return {...face,body:true,arms:pose.arms,vector:{...face.vector,...pose.vector},
    series:face.series.map((v,i)=>v.concat(pose.series[i])),
    seconds:Math.min(face.seconds,pose.seconds)};
}
class ImageWindow{
  constructor(){this.reset()}
  reset(){this.buffer=[];this.bin=-1}
  feed(t,f,p,ratio){
    const index=Math.floor(t*10+1.e-5);
    if(this.buffer.length&&(t<this.buffer.at(-1).t||t-this.buffer.at(-1).t>.58))this.reset();
    const sample=geometricFrame(t,f,p,ratio);
    if(this.bin===index)this.buffer[this.buffer.length-1]=sample;
    else this.buffer.push(sample);
    this.bin=index;
    while(this.buffer.length&&t-this.buffer[0].t>8.3)this.buffer.shift();
  }
  at(t){return imageDescriptor(this.buffer,t)}
}
const studyImage=new ImageWindow();
