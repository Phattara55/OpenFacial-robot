/* OpenFacial S32. 32 normalized actions. Semantic gaze is converted to two cord lengths
   before servo drive. Units are millimetres and radians throughout this module. */
import {setNeck,deltaHead,extractHead} from './neck.mjs';
export const deg=Math.PI/180;
export const clamp=x=>Number.isFinite(x)?Math.min(1,Math.max(0,x)):0;
const norm=(v,lo,hi)=>clamp((v-lo)/(hi-lo));
const eyeIds=[16,17,24,25,32,33,34];
export const neutral=()=>Array.from({length:35},(_,i)=>eyeIds.includes(i)?.5:0);
export function safeChannels(data,priority=-1){
  const c=neutral().map((n,i)=>Number.isFinite(data?.[i])?clamp(data[i]):n);
  function choose(a,b) {
    const left=Math.max(...a.map(i=>c[i])),right=Math.max(...b.map(i=>c[i]));
    if(left>0&&right>0){
      const zero=a.includes(priority)?b:b.includes(priority)?a:left>right?b:a;
      for(const i of zero)c[i]=0;
    }
  }
  for (const j of [0,8]) {
    choose([j+2,j+20],[j+3,j+19]); // inward/outward
    choose([j+3],[j+18]);          // up/down
    choose([j+6],[j+22]);          // raise/knit
  }
  if([21,29].includes(priority)&&c[priority]>0)c[0]=c[1]=c[8]=c[9]=0;
  if(c[0]>.05||Math.max(c[1],c[8],c[9])>.06)c[21]=c[29]=0;
  return c;
}
export function solve(raw,zero=null){
  if(!raw?.ok)return neutral();
  const v=k=>clamp(raw[k]),c=neutral();
  const hasGap=Number.isFinite(raw.lipGap),lipGap=v('lipGap');
  const wide=hasGap?norm(v('lipSpan'),.495,.642):0;
  const jaw=norm(v('jawOpen'),.012,.438);
  const seal=Math.max(v('mouthClose'),.83*(v('mouthPressLeft')+v('mouthPressRight')));
  const purse=norm(Math.max(v('mouthPucker'),v('mouthFunnel')*1.22),.16,.87);
  const aperture=(hasGap?.26*jaw+.74*norm(lipGap,.012,.24):jaw)*(1-.9*clamp(seal));
  c[0]=aperture;
  c[8]=clamp(.83*aperture+.50*(v('mouthLowerDownLeft')+v('mouthLowerDownRight')))*(1-seal*.8);
  const left=v('eyeLookOutLeft')-v('eyeLookInLeft');
  const right=v('eyeLookInRight')-v('eyeLookOutRight');
  const both=.5*(left+right);
  for(const [i,s,sign] of [[0,'Right',-1],[8,'Left',1]]){
    const sm=norm(v('mouthSmile'+s),.045,.78);
    const lat=v('mouthStretch'+s);
    const o=i+16;
    const squint=norm(v('eyeSquint'+s),.145,.82);
    const press=norm(v('mouthPress'+s),.07,.84);
    const narrow=hasGap?norm(.52-v('lipSpan'),.005,.105):0;
    const round=clamp(Math.max(purse,.68*narrow)*(1-.84*sm));
    const stretch=clamp(1.3*lat+.56*wide*(1-sm)+.15*sm+.11*aperture);
    c[i+1]=clamp(.73*aperture+1.35*v('mouthUpperUp'+s)+.12*round)*(1-seal*.82);
    c[i+2]=round;
    c[i+3]=sm*(1-round);
    c[i+4]=clamp(.71*sm+.46*v('cheekSquint'+s)+.18*squint);
    c[i+5]=norm(v('eyeBlink'+s),.13,.62);
    c[i+6]=clamp((v('browInnerUp')-.16-.3*v('browDown'+s))/.59);
    c[i+7]=norm(v('browOuterUp'+s),.105,.70);
    const yaw=.90*both+.10*(i?left:right);
    const up=(v('eyeLookUp'+s)-v('eyeLookDown'+s)+.017)*(1-c[i+5]);
    c[o]=.5-sign*.5*Math.max(-1,Math.min(1,(Math.sign(yaw)*Math.max(0,Math.abs(yaw)-.060))/.706));
    c[o+1]=.5+.5*Math.max(-1,Math.min(1,up/.65));
    c[o+2]=norm(v('mouthFrown'+s),.026,.71);
    c[o+3]=stretch*(1-round);
    c[o+4]=clamp(.87*round+.38*v('mouthRollLower'));
    c[o+5]=Math.max(press,norm(v('mouthClose'),.05,.85));
    c[o+6]=norm(v('browDown'+s),.065,.66);
    c[o+7]=clamp(.72*squint+.23*sm+.13*c[i+5]);
  }
  return safeChannels(setNeck(c,deltaHead(raw,zero)));
}
export function filter(last,next,dt){
  return next.map((v,i)=>{
    const tau=i>=32?.083:(i===5||i===13)?.018:eyeIds.includes(i)?.036:(i%8>=4&&i<16?.068:.034);
    return clamp(last[i]+(v-last[i])*(1-Math.exp(-Math.min(.12,Math.max(0,dt))/tau)));
  });
}
function pose(p={},l={},r={}){
  const c=neutral();
  for(const [k,v] of Object.entries(p)){c[+k]=v;if(+k!==0&&+k!==8)c[+k+8]=v;}
  for(const [k,v] of Object.entries(l))c[+k+8]=v;
  for(const [k,v] of Object.entries(r))c[+k]=v;
  return safeChannels(c);
}
export const PRESETS={
  'Rest':neutral(),
  'Smile':pose({1:.10,3:.92,4:.82,6:.08,7:.1,19:.1,23:.35}),
  'Laugh':pose({0:.76,1:.76,3:.97,4:.92,5:.28,7:.32,8:.51,19:.34,23:.72}),
  'Frown':pose({6:.64,18:.98,23:.12,17:.36}),
  'Ah':pose({0:.98,1:.76,3:.08,4:.05,6:.28,7:.22,8:.92,19:.11}),
  'Ee':pose({0:.27,1:.86,3:.52,4:.40,6:.1,7:.14,8:.44,19:.94}),
  'Oo':pose({0:.24,1:.18,2:1,6:.13,7:.13,8:.18,20:.97}),
  'M B P':pose({2:.12,20:.11,21:1}),
  'Blink':pose({5:1,23:.24}),
  'Wink':pose({1:.08,3:.33},{7:.76,3:.22},{3:.82,4:.81,5:1,23:.7}),
  'Surprise':setNeck(pose({0:.68,1:.22,2:.39,6:.98,7:.98,8:.38,17:.67,20:.34}),[0,-8,0]),
  'Glance':setNeck(pose({3:.21,17:.68},{16:.045,7:.45},{16:.955}),[19,-5,-6]),
  'Concern':setNeck(pose({6:.86,18:.51,17:.68,7:.08},{6:.54,18:.34}),[-3,4,9]),
  'Anger':pose({22:1,23:.81,18:.59,21:.47,17:.42}),
  'F V':pose({0:.07,1:.82,20:.39,19:0,4:.14}),
  'Squint':pose({5:.32,22:.28,23:.95,4:.48})
};
export function sampleSeries(raw){
  // A file can use look-ahead. Average the two smoothing directions to
  // preserve vowel and blink timing. Live devices use a causal filter.
  const zero=extractHead(raw.frames.find(f=>f.ok));
  const targets=raw.frames.map(v=>solve(v,zero));
  function smooth(values){
    let last;
    return values.map((q,i)=>last=i?filter(last,q,1/raw.fps):q);
  }
  const fwd=smooth(targets),back=smooth(targets.slice().reverse()).reverse();
  return raw.frames.map((v,i)=>{
    const q=i===0||i===targets.length-1?targets[i]:fwd[i].map((x,k)=>{
      const t=k>=32?.06:k===5||k===13?.62:.28;
      return t*targets[i][k]+(1-t)*.5*(x+back[i][k]);
    });
    return {ms:v.ms,ok:v.ok,c:(v.ok?safeChannels(q):neutral()).map(x=>Number(x.toFixed(5)))};
  });
}
export function seriesAt(frames,ms){
  let a=0,b=frames.length-1;
  if(b<0)return neutral();
  if(ms<=frames[0].ms)return frames[0].c;
  if(ms>=frames[b].ms)return frames[b].c;
  while(b-a>1){const m=(a+b)>>1;if(frames[m].ms>ms)b=m;else a=m;}
  const t=clamp((ms-frames[a].ms)/Math.max(1,frames[b].ms-frames[a].ms));
  return safeChannels(frames[a].c.map((v,i)=>v+t*(frames[b].c[i]-v)));
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
export function jawPoint([x,y,z],r){
  const co=Math.cos(r),si=Math.sin(r);
  return [x,-14+(y+14)*co-(z-87)*si,87+(y+14)*si+(z-87)*co];
}
export const eyeCenter=s=>[31.5*s,-51.8,123.6];
export function eyePoint([x,y,z],s,yaw,elevation){
  const c=eyeCenter(s),u=x-c[0],v=y-c[1],w=z-c[2];
  const X=u*Math.cos(yaw)-v*Math.sin(yaw),Y=u*Math.sin(yaw)+v*Math.cos(yaw);
  return [X+c[0],c[1]+Y*Math.cos(elevation)+w*Math.sin(elevation),c[2]+w*Math.cos(elevation)-Y*Math.sin(elevation)];
}
export function angles(c,s){
  const i=s>0?24:16;
  return [-s*(2*c[i]-1)*28*deg,(2*c[i+1]-1)*12*deg];
}
function pullLUT(max,fn){
  const n=256,end=fn(max),arr=[0];
  for(let j=1;j<n;j++){
    let lo=0,hi=max;
    for(let k=0;k<22;k++){const m=(lo+hi)*.5;if(fn(m)<end*j/n)lo=m;else hi=m;}
    arr.push(.5*(lo+hi));
  }
  arr.push(max);
  return t=>{const v=n*clamp(t),a=Math.floor(v);return a===n?max:arr[a]+(v-a)*(arr[a+1]-arr[a])};
}
const ja=[-44,-11,61],jg=[-44,0,62];
export const jawAngle=pullLUT(13.5*deg,t=>dist(ja,jg)-dist(jawPoint(ja,t),jg));
const lp=[44.9,-42.8,120.05],lg=[46.62,-38.8,133.6];
export const lidAngle=pullLUT(44*deg,t=>dist(lp,lg)-dist(eyePoint(lp,1,0,-t),lg));
export const headers=layout=>['time_ms','tracked',...layout.slice(0,32).map(d=>d.board+String(d.gpio).padStart(2,'0')+'_'+d.name.replaceAll(' ','_')),'neck_yaw','neck_nod','neck_tilt'];
export function csv(frames,layout){
  return [headers(layout).join(','),...frames.map(f=>[f.ms,f.ok,...f.c.map(v=>v.toFixed(5))].join(','))].join('\r\n')+'\r\n';
}
export function parseMotion(data,layout){
  const lines=data.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  if(lines.shift()!==headers(layout).join(','))throw Error('Choose a compatible 35-channel motion CSV.');
  if(!lines.length||lines.length>12000)throw Error('Use 1–12,000 recorded frames.');
  let last=-1;
  return lines.map((line,i)=>{
    const cells=line.split(',');
    if(cells.length!==37||cells.some(v=>!/^\d+(?:\.\d+)?$/.test(v)))throw Error('Invalid data on row '+(i+2)+'.');
    const [ms,ok,...c]=cells.map(Number);
    if(!Number.isInteger(ms)||ms<=last||ms>300000||!(ok===0||ok===1)||c.some(v=>v<0||v>1))throw Error('Check time or range on row '+(i+2)+'.');
    last=ms;return {ms:Math.round(ms),ok,c:ok?safeChannels(c):neutral()};
  });
}
