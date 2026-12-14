/* Kinematics shared between the actual N series drive envelope and browser preview. */
const d=Math.PI/180;
const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
export const limits=[30,14,13];
export const neckCenter=[0,33,0];
export const neckDescriptors=limits.map((angle,i)=>({id:32+i,name:['Turn','Nod','Tilt'][i],board:'C',gpio:i,angle,centered:true}));
export function orientation(c){return limits.map((v,i)=>v*(2*(c[i+32]??.5)-1));}
export function setNeck(c,values){for(let i=0;i<3;i++)c[32+i]=clamp(.5+.5*(Number.isFinite(values[i])?values[i]:0)/limits[i],0,1);return c;}
export function extractHead(raw){
  if(!raw?.ok||!['yaw','pitch','roll'].every(k=>Number.isFinite(raw[k])))return null;
  return [raw.yaw,raw.pitch,-raw.roll];
}
export function deltaHead(raw,zero){
  const now=extractHead(raw);
  return now&&zero?now.map((v,i)=>((v-zero[i]+540)%360)-180):[0,0,0];
}
export function posePoint(point,yaw,pitch,roll){
  const [x,y,z]=point,w=yaw*d,a=pitch*d,b=roll*d;
  const X=x*Math.cos(b)+z*Math.sin(b),Z=z*Math.cos(b)-x*Math.sin(b);
  const Y=y*Math.cos(a)-Z*Math.sin(a);
  return [X*Math.cos(w)-Y*Math.sin(w),Y*Math.cos(w)+X*Math.sin(w),Z*Math.cos(a)+y*Math.sin(a)];
}
export function crank(s,p,r){
  const top=posePoint([45*s,-36,34],0,p,r);
  const point=a=>[s*(70-25*Math.cos(a)),-36,-53+25*Math.sin(a)];
  const f=([x,y,z])=>Math.hypot(top[0]-x,top[1]-y,top[2]-z)-87;
  let lo=-59.5*d,hi=-lo;
  if(f(point(lo))<0||f(point(hi))>0)throw new Error('Neck outside linkage range');
  for(let i=0;i<26;i++){const m=(lo+hi)*.5;if(f(point(m))>0)lo=m;else hi=m;}
  const a=(lo+hi)*.5;
  return {theta:a/d,top,bottom:point(a)};
}
export function neckDrive(c){
  const [w,p,r]=orientation(c);
  const right=crank(-1,p,r).theta,left=crank(1,p,r).theta;
  return [.5+w/60,.5+right/110,.5-left/110].map(v=>clamp(v,0,1));
}
