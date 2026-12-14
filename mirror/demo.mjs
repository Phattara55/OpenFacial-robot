// Scripted controller poses. The demo contains no captured faces, recordings or landmarks.
import {neutral,safeChannels,clamp} from '../kinematics.mjs';
import {orientation,setNeck} from '../neck.mjs';

const smooth=x=>x*x*(3-2*x);
const smile={3:.72,11:.76,4:.53,12:.6,7:.24,15:.29,23:.13,31:.18};
const ah={0:.86,1:.67,9:.67,8:.88};
const ee={0:.26,1:.5,9:.5,8:.19,19:.84,27:.84,3:.27,11:.27};
const oo={0:.47,1:.21,9:.21,8:.5,2:.86,10:.86,20:.75,28:.75};
const seal={21:.74,29:.74};
const brows={6:.82,7:.81,14:.82,15:.81};
// [seconds, controls, yaw, nod, tilt] with independently timed blinks below.
const cues=[
  [0,smile,-5,1,-3], [.65,{...smile,7:.66,15:.53},0,0,0],
  [1.52,{...smile,0:.23,1:.35,9:.32,8:.18,7:.52,15:.68},14,-3,4],
  [2.12,{...smile,0:.03,13:1,31:.67},14,-1,6],
  [2.36,smile,13,0,6], [2.94,{},2,0,0],
  [3.23,seal,1,1,0],[3.65,ah,0,-4,-2],[4,ah,0,-4,-2],
  [4.51,ee,0,1,0],[4.81,ee,1,2,0],[5.26,oo,2,1,0],
  [5.74,oo,2,1,0],[6.16,seal,1,3,1],[6.45,{},1,3,1],
  [6.9,{...brows,0:.19,8:.22,16:.2,24:.8},-3,-3,0],
  [7.64,{...brows,0:.33,1:.3,8:.25,9:.3},-22,-5,-6],
  [8.38,{22:.38,30:.47,18:.46,26:.32,16:.69,24:.31},-19,3,-6],
  [9.2,{22:.5,30:.46,18:.42,26:.41},12,5,5],
  [9.9,{6:.5,14:.58,19:.28,27:.37},16,6,3],
  [10.45,{...smile,0:.12,8:.09},7,1,1],
  [10.94,{...smile,...ah,0:.68,23:.39,31:.36},4,-8,-4],
  [11.21,{...smile,0:.22,8:.2,1:.21,9:.21},2,2,-3],
  [11.43,{...smile,0:.56,8:.56,1:.6,9:.6},2,-4,-2],
  [11.92,smile,0,8,0],[12.52,{3:.25,11:.3,4:.23,12:.28},-2,0,0],
  [13,{},-3,2,-2],[13.88,smile,-5,1,-3],[14,smile,-5,1,-3]
].map(([sec,actions,...rotation])=>[sec,setNeck(Object.assign(neutral(),actions),rotation)]);
export function demoFrames(){
  return Array.from({length:421},(_,i)=>{
    const s=i/30;
    let j=1;
    while(cues[j][0]<s)j++;
    const [start,a]=cues[j-1],[end,b]=cues[j];
    const k=smooth(clamp((s-start)/(end-start)));
    const c=a.map((x,h)=>x*(1-k)+b[h]*k);
    for(const t of [1.04,3.04,6.56,8.84,10.18,12.85]){
      const amount=smooth(clamp(1-Math.abs(s-t)/(s<t?.095:.17)));
      c[5]=Math.max(c[5],amount);c[13]=Math.max(c[13],amount);
    }
    return {ms:Math.round(1000*s),ok:1,c:safeChannels(c)};
  });
}

// A second, independent view of the deforming front shell. Vertices are in metres.
// Accumulate only the active displacement fields, then project in camera space.
const cache=new WeakMap();
function prepare(skin){
  const {attributes,morphAttributes}=skin.geometry;
  const rest=attributes.position.array;
  const target=morphAttributes.position.map(p=>p.array);
  const xyz=new Float32Array(rest.length),groups=Array.from({length:8},()=>[]);
  for(let i=0;i<rest.length;i+=3){
    const x=Math.abs(rest[i]*1000),z=rest[i+2]*1000,depth=-1000*rest[i+1];
    const mouth=x<26&&Math.abs(z-59-2.45*(x/27)**1.7)<1.6;
    const brow=x>13&&x<51&&Math.abs(z-142-2.7*Math.cos((x-29)/12)+.06*(x-28))<1.3;
    const eye=Math.abs(Math.hypot((x-31.5)/13.6,(z-123.5-.105*(x-31.5))/5)-1)<.18;
    const along=x<11&&Math.abs(z-81)<1.8;
    const level=Math.round(clamp((depth-37)/52)*5);
    groups[mouth||eye||brow?7:along?6:level].push(i);
  }
  const item={rest,xyz,target,groups};
  cache.set(skin,item);return item;
}
const ink=['#595a98','#736cbd','#9d8ce5','#b9acff','#c8d9ff','#a9f7ff','#aee6ff','#f7ffff'];
export function paintDemo(canvas,c,skin,points){
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  if(!w||!h)return;
  const {rest,xyz,target,groups}=cache.get(skin)||prepare(skin);
  xyz.set(rest);
  skin.morphTargetInfluences.forEach((weight,j)=>{
    if(weight<.0001)return;
    const v=target[j];
    for(let i=0;i<xyz.length;i++)xyz[i]+=weight*v[i];
  });
  const scale=Math.min(w/186,h/239),ox=w/2,oy=h*.5;
  const grad=ctx.createRadialGradient(ox,oy*.93,scale*10,ox,oy,Math.max(w,h)*.78);
  grad.addColorStop(0,'#3e3b83');grad.addColorStop(.65,'#242346');grad.addColorStop(1,'#16152b');
  ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
  const [yaw,pitch,roll]=orientation(c).map(v=>Math.PI*v/180);
  const a=Math.cos(yaw),b=Math.sin(yaw),d=Math.cos(pitch),e=Math.sin(pitch),f=Math.cos(roll),g=Math.sin(roll);
  const project=(x,y,z)=>{
    const X=x*f+z*g,Z=z*f-x*g,Y=y*d-Z*e;
    const k=scale*550/(550+X*b+Y*a+63);
    return [ox+k*(X*a-Y*b),oy-k*(Z*d+y*e),k];
  };
  if(points){
    ctx.fillStyle='#b3aafa34';
    const step=scale*11;
    for(let x=ox%step;x<w;x+=step)for(let y=oy%step;y<h;y+=step)ctx.fillRect(x,y,scale*.6,scale*.6);
    ctx.beginPath();
    for(const s of [-1,1])for(const t of [-1,1]){
      const x=ox+76*scale*s,y=oy+95*scale*t;
      ctx.moveTo(x-s*8*scale,y);ctx.lineTo(x,y);ctx.lineTo(x,y-t*8*scale);
    }
    ctx.lineWidth=scale*.52;ctx.strokeStyle='#bfbfff95';ctx.stroke();
  }
  for(let j=0;j<groups.length;j++){
    const indices=groups[j],light=j>5&&points;
    ctx.fillStyle=ink[light?j:Math.min(5,j)];
    ctx.globalAlpha=light?.99:.75;
    const width=light?1.02:.53+.039*j;
    ctx.beginPath();
    for(let u=0;u<indices.length;u++){
      const i=indices[u],x=xyz[i]*1000,y=xyz[i+1]*1000+12,z=xyz[i+2]*1000-106;
      // Preserve a fine, regular outline in the denser mouth and eyelid regions.
      if(!light&&u%2&&(z< -31||Math.abs(z-18)<13))continue;
      const [px,py,k]=project(x,y,z);
      const r=Math.max(.56,k*width*.51);
      ctx.moveTo(px+r,py);ctx.arc(px,py,r,0,Math.PI*2);
    }
    ctx.fill();
  }
  ctx.globalAlpha=1;
  for(const s of [-1,1]){
    const h=s>0?8:0,open=1-c[h+5];
    if(open<.12)continue;
    const [x,y,k]=project(s*(31.5-(c[h+16]-.5)*12),-56,17.5+5*(c[h+17]-.5));
    ctx.beginPath();ctx.ellipse(x,y,k*3.5,k*3.6*open,0,0,Math.PI*2);
    ctx.lineWidth=k*.61;ctx.strokeStyle='#a0f1ff';ctx.stroke();
    ctx.beginPath();ctx.arc(x-k,y-k*open,k*.71,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();
  }
}
