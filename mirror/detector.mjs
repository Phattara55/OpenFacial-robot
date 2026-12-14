// MediaPipe data stay inside this tab and its dedicated worker.
const file=path=>new URL('../vendor/'+path,import.meta.url).href;
// Load only the published model bytes. No frame, token or filename leaves the device.
const modelSource='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const expected='64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';
async function readModel(offline){
  const url=offline?file('face_landmarker.task'):modelSource;
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'force-cache'});
  if(!response.ok)throw Error('Face tracker download failed');
  const bytes=new Uint8Array(await response.arrayBuffer());
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(Array.from(hash,v=>v.toString(16).padStart(2,'0')).join('')!==expected)throw Error('Unexpected model version');
  return bytes;
}
export async function detector(offline=new URL(location.href).searchParams.has('offline')){
  const {FaceLandmarker,FilesetResolver}=await import(file('vision_bundle.mjs'));
  const wasm=await FilesetResolver.forVisionTasks(file('wasm'));
  const model=await FaceLandmarker.createFromOptions(wasm,{
    baseOptions:{modelAssetBuffer:await readModel(offline),delegate:'CPU'},
    runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true,
    minFaceDetectionConfidence:.53,minFacePresenceConfidence:.5,minTrackingConfidence:.5
  });
  let last=0;
  return {
    read(image,ms){
      const result=model.detectForVideo(image,last=Math.max(last+1,Math.round(ms)));
      const pts=result.faceLandmarks?.[0],matrix=result.facialTransformationMatrixes?.[0]?.data;
      const weights=result.faceBlendshapes?.[0]?.categories;
      if(!pts||pts.length!==478||!weights?.length||!matrix||matrix.length!==16)return {ok:0};
      const aspect=(image.videoHeight||image.height)/(image.videoWidth||image.width);
      const dist=(a,b)=>Math.hypot(pts[a].x-pts[b].x,(pts[a].y-pts[b].y)*aspect,pts[a].z-pts[b].z);
      const span=dist(33,263);
      if(!Number.isFinite(span)||span<.025)return {ok:0};
      const scores={ok:1};
      for(const b of weights)scores[b.categoryName]=b.score;
      const deg=180/Math.PI;
      scores.yaw=Math.atan2(matrix[8],matrix[10])*deg;
      scores.pitch=Math.asin(Math.max(-1,Math.min(1,-matrix[9])))*deg;
      scores.roll=Math.atan2(matrix[1],matrix[0])*deg;
      scores.lipGap=dist(13,14)/span;
      scores.lipSpan=dist(61,291)/span;
      if(!Object.values(scores).every(Number.isFinite))return {ok:0};
      const xy=new Float32Array(956);
      for(let i=0;i<478;i++){xy[2*i]=pts[i].x;xy[2*i+1]=pts[i].y;}
      return {ok:1,scores,xy,span};
    },
    close(){model.close()}
  };
}
