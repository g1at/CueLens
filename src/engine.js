'use strict';
// One dedicated worker per tracker. Only geometry and measurements leave this worker.
let task,kind,stamp=0;
const pack=p=>p.map(v=>[v.x,v.y,v.z,v.visibility ?? 1]);
async function setup(d) {
  kind=d.kind;
  const {FaceLandmarker,PoseLandmarker}=self.exports;
  self.Module={wasmBinary:d.wasm};
  const opts={baseOptions:{modelAssetBuffer:d.buffer,delegate:'CPU'},runningMode:'VIDEO'};
  const files={wasmLoaderPath:'',wasmBinaryPath:'vision_wasm_internal.wasm'};
  if(kind==='face'){
    task=await FaceLandmarker.createFromOptions(files,{...opts,numFaces:2,minFaceDetectionConfidence:0.54,
      minFacePresenceConfidence:0.55,minTrackingConfidence:0.5,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true});
    self.postMessage({ready:true,edges:FaceLandmarker.FACE_LANDMARKS_TESSELATION.map(v=>[v.start,v.end]),
      contours:FaceLandmarker.FACE_LANDMARKS_CONTOURS.map(v=>[v.start,v.end])});
  }else{
    task=await PoseLandmarker.createFromOptions(files,{...opts,numPoses:1,minPoseDetectionConfidence:0.55,minTrackingConfidence:0.55});
    self.postMessage({ready:true});
  }
}
self.onmessage=async ({data:d})=>{
  try {
    if(d.kind){await setup(d);return}
    const {frame,t,seq,token}=d;
    stamp=Math.max(stamp+1,d.stamp);
    const result=task.detectForVideo(frame,stamp);
    let o={t,seq,token};
    if(kind==='pose')o.p=result.landmarks[0]?pack(result.landmarks[0]):null;
    else {
      const faces=result.faceLandmarks;
      o.n=faces.length;
      if(faces.length===1){
        o.f=pack(faces[0]);
        o.m=result.facialTransformationMatrixes[0]?.data;
        const scores=Object.fromEntries(result.faceBlendshapes[0].categories.map(v=>[v.categoryName,v.score]));
        o.eyes=[scores.eyeBlinkLeft,scores.eyeBlinkRight];
        const pair=k=>((scores[k+'Left']||0)+(scores[k+'Right']||0))/2;
        o.actions=[scores.browInnerUp,pair('browOuterUp'),pair('browDown'),pair('eyeWide'),pair('eyeSquint'),pair('noseSneer'),pair('mouthPress'),pair('mouthSmile'),pair('mouthFrown'),scores.mouthPucker,pair('cheekSquint')];
      }
    }
    if(kind==='face'){
      o.image=frame;
      self.postMessage(o,[frame]);
    }else self.postMessage(o);
  }catch(e){self.postMessage({error:e.message||String(e),seq:d.seq,token:d.token})}
  finally{d.frame?.close()}
};
