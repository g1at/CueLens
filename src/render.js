'use strict';
const glyph={
  crop:'<path d="M6 3v13a2 2 0 0 0 2 2h13M3 6h13a2 2 0 0 1 2 2v13"/>',
  display:'<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-4 0h8m-6-14v6l5-3z"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/>',
  face:'<path d="M5 10V7a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v5a8 9 0 0 1-7 10 8 9 0 0 1-7-10zM8 10h.7m6.6 0h.7M9 16q3 2 6 0"/>',
  film:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4M7 12h10"/>',
  camera:'<rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-4v12l-6-4"/>',
  demo:'<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m10 9 5 3-5 3z"/>',
  folder:'<path d="M3 8V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v2M3 8v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2l1-7H6l-2 8"/>',
  shield:'<path d="M12 2 4 5v6c0 5 3 9 8 11 5-2 8-6 8-11V5zM9 12l2 2 4-5"/>',
  help:'<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4.8 2.4C12.7 12 12 12.6 12 14m0 3h.01"/>',
  info:'<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6m0-10v.2"/>',
  settings:'<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.6"/><circle cx="8.5" cy="17" r="2.6"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  scan:'<path d="M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3M3 16v3q0 2 2 2h3m8 0h3q2 0 2-2v-3M4 12h16"/>',
  expand:'<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/>',
  play:'<path d="M6 4Q6 3 7 3.5L20 11q1.7 1 0 2L7 20.5Q6 21 6 20z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="4" stroke-linecap="butt"/>',
  stop:'<rect x="5" y="5" width="14" height="14" fill="currentColor" rx="1.5"/>',
  mute:'<path d="M11 4 5 9H2v6h3l6 5zM16 9l6 6m-6 0 6-6"/>',
  sound:'<path d="M11 4 5 9H2v6h3l6 5zM15 8q4 4 0 8m3-11q7 7 0 14"/>',
  mirror:'<path d="M12 2v20M8 5 2 18h6zm8 0 6 13h-6z"/>',
  pulse:'<path d="M2 12h5l3-9 4 18 3-9h5"/>',
  refresh:'<path d="M3 5v6h6M3 11a9 9 0 1 1 2 7"/>',
  eye:'<path d="M1.8 12S5.4 5 12 5s10.2 7 10.2 7S18.6 19 12 19 1.8 12 1.8 12z"/><circle cx="12" cy="12" r="3"/>',
  head:'<path d="M10 21v-3H7q-1 0-1-1v-4H3l3-5c1-7 13-7.5 14 1 0 4-3 6-3 8v4M11 8l3 2-3 2"/>',
  mouth:'<path d="M2 12q2-1 6-4 2-1.5 4 0 2-1.5 4 0 4 3 6 4-3 6-10 6T2 12Zm0 0q4 1 10 1t10-1"/>',
  body:'<path d="M3 20v-1q0-5 9-5t9 5v1"/><circle cx="12" cy="7" r="4"/>',
  chart:'<path d="M3 4v16h18M6 14l5-6 4 4 6-7"/>',
  list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h1m-1 6h1m-1 6h1" stroke-width="2"/>',
  flag:'<path d="M5 21V4q4-2 7 0t8 0v10q-4 2-8 0t-7 0"/>',
  edit:'<path d="M4 20l1-5L17 3l4 4L9 19zM14 6l4 4"/>',
  close:'<path d="M5 5l14 14M5 19 19 5"/>',
  arrow:'<path d="m9 6 6 6-6 6"/>',
  file:'<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 13h8m-8 4h6"/>'
};
function svg(k){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'+glyph[k]+'</svg>'}
function icon(k){return '<i>'+svg(k)+'</i>'}
for(const i of document.querySelectorAll('[data-i]'))i.innerHTML=svg(i.dataset.i);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function pen(canvas){
  const w=canvas.clientWidth,h=canvas.clientHeight,s=Math.min(2,devicePixelRatio||1);
  if(canvas.width!==Math.round(w*s)||canvas.height!==Math.round(h*s)){canvas.width=w*s;canvas.height=h*s}
  const c=canvas.getContext('2d');
  c.setTransform(s,0,0,s,0,0);c.clearRect(0,0,w,h);c.lineCap='round';c.lineJoin='round';
  return {c,w,h};
}
function segments(c,points,pairs,style,thick){
  c.beginPath();c.strokeStyle=style;c.lineWidth=thick;
  for(const [a,b] of pairs){
    c.moveTo(points[a][0],points[a][1]);c.lineTo(points[b][0],points[b][1]);
  }
  c.stroke();
}
function circles(c,points,color,r=1){
  c.fillStyle=color;c.beginPath();
  for(const p of points){c.moveTo(p[0]+r,p[1]);c.arc(p[0],p[1],r,0,6.284)}
  c.fill();
}
function rectFor(points){
  const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
  return {l:Math.min(...x),r:Math.max(...x),t:Math.min(...y),b:Math.max(...y)};
}
function drawTracks(){
  const {c,w,h}=pen($('overlay'));
  const f=geometry?.f,p=geometry?.p;
  const vw=analysisRegion?.w||video.videoWidth,vh=analysisRegion?.h||video.videoHeight;
  const mini=pen($('portrait')),a=mini.c;
  const cx=mini.w*.49,cy=mini.h*.49,r=mini.h*.41;
  a.lineWidth=.7;
  for(const n of [1,1.23,1.48]){
    a.beginPath();a.strokeStyle='#6cf2d21c';a.arc(cx,cy,r*n,0,6.284);a.stroke();
  }
  if(!vw||!f||!faceEngine)return;
  const zoom=Math.min(w/vw,h/vh),rw=vw*zoom,rh=vh*zoom;
  const map=([x,y])=>[(w-rw)/2+(mirrored?1-x:x)*rw,(h-rh)/2+y*rh];
  const points=f.map(map);
  const box=rectFor(points),scale=mini.h*.795/Math.max(1,box.b-box.t,box.r-box.l);
  const dots=points.map(([x,y])=>[cx+(x-(box.l+box.r)/2)*scale,cy+(y-(box.t+box.b)/2)*scale]);
  segments(a,dots,faceEngine.edges,'#7fecd026',.53);
  segments(a,dots,faceEngine.contours,'#80f4d497',.83);
  circles(a,dots,'#9dffe190',.65);
  if(!layer)return;
  if(layer===2)segments(c,points,faceEngine.edges,'#8cffdd3b',.58);
  const k=clamp(w/780,.75,1.5);
  segments(c,points,faceEngine.contours,'#83ffdaab',k*.92);
  circles(c,[1,33,133,263,362,61,291,468,473].map(i=>points[i]),'#bcffed',k*1.65);
  const d=9*k,l=16*k;
  c.strokeStyle='#7affd6';c.lineWidth=2*k;c.beginPath();
  for(const x of [-1,1])for(const y of [-1,1]){
    const xx=(x<0?box.l:box.r)+x*d,yy=(y<0?box.t:box.b)+y*d;
    c.moveTo(xx-x*l,yy);c.lineTo(xx,yy);c.lineTo(xx,yy-y*l);
  }
  c.stroke();
  if(p){
    const body=p.map(map);
    const seen=i=>p[i][3]>.65&&p[i][0]>0&&p[i][0]<1&&p[i][1]>0&&p[i][1]<1;
    const bones=[[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24]].filter(([i,j])=>seen(i)&&seen(j));
    c.setLineDash([5,4]);segments(c,body,bones,'#9ed2ffce',1.5*k);c.setLineDash([]);
    const joints=Array.from(new Set(bones.flat()),i=>body[i]);
    circles(c,joints,'#102d4a99',5*k);circles(c,joints,'#b5ddff',3*k);
  }
}
