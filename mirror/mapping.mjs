import {solve,neutral,safeChannels,clamp,filter} from '../kinematics.mjs';
import {extractHead,orientation} from '../neck.mjs';
const pairs=[16,17,24,25];
const bound=(v,a,b)=>Math.max(a,Math.min(b,v));
export function measure(c){
  const [turn,nod,tilt]=orientation(c);
  return [
    .5*(c[3]+c[11]),c[0],Math.max(.5*(c[2]+c[10]),.5*(c[20]+c[28])),
    c[13],c[5],Math.max(.5*(c[6]+c[14]),.5*(c[7]+c[15])),
    turn,nod,tilt
  ];
}
export const metrics=[
  ['Smile','smile'],['Jaw open','jaw'],['Lip pucker','lips'],['Left blink','eye'],['Right blink','eye'],['Brow lift','brow'],
  ['Turn','turn',30],['Nod','nod',14],['Tilt','tilt',13]
];
const ease=t=>t*t*(3-2*t);
function mid(values){const a=values.sort((x,y)=>x-y);return a[Math.floor(a.length/2)]}
// Each recording retains the original anatomic sides. Mirroring affects only pixels.
export class Mapping {
  zero=null;rest=null;history=[];target=neutral();lastValid=-Infinity;
  valid=false;locked=false;follow=true;expression=1;smoothing=1;
  reset(){this.zero=null;this.rest=null;this.history=[];this.target=neutral();this.valid=false;this.lastValid=-Infinity;}
  input(sample,now){
    if(!sample?.ok){this.valid=false;this.history=[];return false;}
    const raw=sample.scores;
    const angles=extractHead(raw);
    if(!angles){this.valid=false;return false;}
    if(!this.zero)this.zero=angles.slice();
    this.valid=true;this.lastValid=now;
    const c=solve(raw,this.zero);
    this.history.push({now,angles,c});
    this.history=this.history.filter(p=>now-p.now<1000);
    this.target=this.scale(c);
    return true;
  }
  scale(c){
    return safeChannels(c.map((t,i)=>{
      if(i>=32)return this.follow?t:.5;
      if(pairs.includes(i))return clamp(.5+(t-(this.rest?.[i]??.5))*this.expression);
      let r=this.rest?.[i]??0;
      const offset=Math.min(r,i===5||i===13?.22:.32);
      const u=Math.max(0,(t-offset)/(1-offset));
      return clamp(u*this.expression);
    }));
  }
  centre(now){
    const h=this.history.filter(p=>now-p.now<850);
    if(!this.valid||h.length<3||now-h.at(-1).now>375)return 'Keep your face in view for a second, then try again.';
    const zero=h[0].angles.map((_,i)=>mid(h.map(p=>p.angles[i])));
    const baseline=h[0].c.map((_,i)=>mid(h.map(p=>p.c[i])));
    if(Math.max(...[0,3,11,5,13,2,10].map(i=>baseline[i]))>.48)return 'Relax your mouth and look ahead with both eyes open.';
    if(h.some(p=>p.angles.some((v,i)=>Math.abs(v-zero[i])>6)))return 'Hold your head still and try again.';
    this.rest=baseline;this.zero=zero;this.target=neutral();this.history=[];
    return '';
  }
  smooth(prev,now,dt){
    const elapsed=now-this.lastValid;
    // Ignore isolated weak detections. After 140 ms, release to rest without a frozen pose.
    const hold=this.valid?315:140;
    if(elapsed>hold){
      const k=ease(bound((elapsed-hold)/350,0,1));
      const rest=neutral();
      return safeChannels(prev.map((v,i)=>v+(rest[i]-v)*k));
    }
    const cur=filter(prev,this.target,dt/this.smoothing);
    if(!this.follow)cur.fill(.5,32);
    return safeChannels(cur);
  }
}
// A movement check is based on motion relative to each step's beginning.
// It reports threshold crossings, never a score for biological realism.
export const steps=[
  ['Smile','Lift both corners of your mouth.',c=>.5*(c[3]+c[11]),.4],
  ['Open your mouth','Say “ah” with your jaw open.',c=>c[0],.36],
  ['Pucker your lips','Make a small “oo” shape.',c=>Math.max(.5*(c[2]+c[10]),.5*(c[20]+c[28])),.38],
  ['Blink','Slowly close both eyes together.',c=>Math.min(c[5],c[13]),.38],
  ['Raise your brows','Look straight ahead and lift your eyebrows.',c=>Math.max(.5*(c[6]+c[14]),.5*(c[7]+c[15])),.24],
  ['Turn your head','Look a little left or right.',c=>Math.abs(orientation(c)[0]),10],
  ['Nod','Dip your chin gently.',c=>Math.abs(orientation(c)[1]),5]
];
export class Check {
  index=0;results=[];peak=0;progress=0;armed=false;at=0;since=0;due=0;
  constructor(count=steps.length){this.count=count}
  get current(){return steps[this.index]}
  get done(){return this.index>=this.count}
  feed(now,c,ok){
    if(this.done||now<this.due)return false;
    if(!ok){this.since=0;return false;}
    const [, ,fn,threshold]=this.current;
    const v=fn(c);
    if(!this.armed){
      if(v>threshold*.72){this.at=0;return false;}
      if(!this.at)this.at=now;
      if(now-this.at<90)return false;
      this.armed=true;
    }
    this.peak=Math.max(this.peak,v);this.progress=clamp(v/threshold);
    if(v<threshold){this.since=0;return false}
    if(!this.since)this.since=now;
    if(now-this.since>=(this.index===3?0:100)){this.finish(now,true);return true}
    return false;
  }
  finish(now,pass){
    if(this.done)return;
    this.results.push({name:this.current[0],peak:this.peak,pass});
    this.index++;this.at=this.since=this.peak=this.progress=0;this.armed=false;this.due=now+360;
  }
}
