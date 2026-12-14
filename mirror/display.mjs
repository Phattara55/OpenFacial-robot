import {metrics,measure} from './mapping.mjs';
import {neckDescriptors,orientation} from '../neck.mjs';
import {angles,deg} from '../kinematics.mjs';
export const $=id=>document.getElementById(id),all=sel=>[...document.querySelectorAll(sel)];
export const icon=name=>'<svg aria-hidden="true" class="ico"><use href="#i-'+name+'"/></svg>';
export const time=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
export const pressed=(el,value)=>el.setAttribute('aria-pressed',String(!!value));
export function mark(el,name,label){
  if(el.dataset.icon===name&&el.title===label)return;
  el.dataset.icon=name;el.innerHTML=icon(name);el.title=label;el.setAttribute('aria-label',label);
}
export function showRange(el){
  el.style.setProperty('--percent',(el.value-el.min)/(el.max-el.min)*100+'%');
}
export function status(s,mode='',speed=0){
  if($('status').textContent!==s)$('status').textContent=s;
  if($('tracking').dataset.mode!==mode)$('tracking').dataset.mode=mode;
  const fps=speed>0?Math.round(speed)+' fps':'';
  if($('fps').textContent!==fps)$('fps').textContent=fps;
}
let hiding=0;
export function toast(s,delay=2600){
  const p=$('toast');p.textContent=s;p.hidden=false;
  clearTimeout(hiding);hiding=setTimeout(()=>p.hidden=true,delay);
}
export function notice(s=''){
  $('noticeText').textContent=s;$('notice').hidden=!s;
}
export function meterBoard(layout){
  const rows=metrics.map(([name,ico,max],i)=>{
    const panel=document.createElement('div');panel.className='meter';panel.id='measure'+i;
    panel.innerHTML='<div class="reading">'+icon(ico)+'<span>'+name+'</span><output>0%</output></div><div class="progress"><b></b></div>';
    $(max?'angles':'summary').append(panel);
    return {value:panel.querySelector('output'),bar:panel.querySelector('b'),max};
  });
  const controls=[...layout,...neckDescriptors];
  const numbers=[];
  for(const i of [...Array.from({length:8},(_,j)=>[j,j+8]).flat(),...Array.from({length:8},(_,j)=>[j+16,j+24]).flat(),32,33,34]){
    const cfg=controls[i];
    const row=document.createElement('div');row.className='detailRow';
    row.innerHTML='<code>'+cfg.board+cfg.gpio+'</code><span>'+cfg.name+'</span><b></b>';
    if(i>=32)row.querySelector('code').textContent=['Z','X','Y'][i-32];
    numbers[i]=row.querySelector('b');$('fullList').append(row);
  }
  const set=(el,t)=>{if(el.textContent!==t)el.textContent=t};
  return c=>{
    measure(c).forEach((v,i)=>{
      const {value,bar,max}=rows[i],f=max?v/max:v;
      set(value,Math.round(max?v:100*v)+(max?'°':'%'));
      bar.style.transform='scaleX('+f.toFixed(3)+')';
    });
    if(!$('allValues').open)return;
    const neck=orientation(c),gaze=[...angles(c,-1),...angles(c,1)].map(n=>n/deg);
    numbers.forEach((b,i)=>{
      const e=[16,17,24,25].indexOf(i);
      set(b,e>=0?Math.round(gaze[e])+'°':i>=32?Math.round(neck[i-32])+'°':Math.round(100*c[i])+'%');
    });
  };
}
const rings=[
  [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109,10],
  [70,63,105,66,107],[336,296,334,293,300],
  [33,160,158,133,153,144,33],[362,385,387,263,373,380,362],
  [168,197,5,1],[98,97,2,326,327],
  [61,40,37,0,267,270,291,321,314,17,84,91,61],[78,81,13,311,308,402,14,178,78],
  [50,101,205,187],[280,330,425,411]
];
const dotIds=[...new Set(rings.flat())];
const bound=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
export class CameraView {
  constructor(){
    this.canvas=$('source');this.ctx=this.canvas.getContext('2d',{alpha:false});
    this.follow=true;this.points=true;this.reset();
  }
  reset(){this.cx=this.cy=null;this.xy=null;this.step=0;this.last=-1;this.redraw=true;}
  resize(){
    const ratio=Math.min(2,devicePixelRatio||1);
    const w=Math.round(this.canvas.clientWidth*ratio),h=Math.round(this.canvas.clientHeight*ratio);
    if(w&&h){this.canvas.width=w;this.canvas.height=h;this.redraw=true;}
  }
  update(xy){this.xy=xy;this.redraw=true;this.step++;}
  paint(media){
    if(media.readyState<2||!media.videoWidth)return;
    if(!this.redraw&&this.last===media.currentTime)return;
    this.last=media.currentTime;this.redraw=false;
    const {ctx,canvas,xy}=this,{width:w,height:h}=canvas;
    const W=media.videoWidth,H=media.videoHeight;
    if(!w||!h)return;
    let u=.5,v=.5;
    if(xy&&this.follow){
      const x=(xy[2*234]+xy[2*454])*.5,y=(xy[2*10+1]+xy[2*152+1])*.5;
      if(this.cx==null){this.cx=x;this.cy=y;}
      // Follow large shifts gently, without chasing tiny expressions.
      const drift=d=>Math.sign(d)*Math.max(0,Math.abs(d)-.038)*.14;
      this.cx+=drift(x-this.cx);this.cy+=drift(y-this.cy);
      u=this.cx;v=this.cy;
    }else if(this.follow&&this.cx!=null){u=this.cx;v=this.cy;}
    const s=Math.max(w/W,h/H);
    const sx=bound(u*W-w/(2*s),0,W-w/s),sy=bound(v*H-h/(2*s),0,H-h/s);
    ctx.drawImage(media,sx,sy,w/s,h/s,0,0,w,h);
    this.visibleBox=[sx/W,sy/H,w/s/W,h/s/H];
    if(!xy||!this.points)return;
    const X=i=>(xy[2*i]*W-sx)*s,Y=i=>(xy[2*i+1]*H-sy)*s;
    const ratio=w/Math.max(1,this.canvas.clientWidth);
    const unit=ratio*bound(w/ratio/445,.7,1.23);
    ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
    ctx.shadowColor='#2b1e4460';ctx.shadowBlur=1.4*unit;
    ctx.beginPath();
    for(const row of rings.slice(0,-2)){
      ctx.moveTo(X(row[0]),Y(row[0]));
      for(const i of row.slice(1))ctx.lineTo(X(i),Y(i));
    }
    ctx.strokeStyle='rgba(255,255,255,.45)';ctx.lineWidth=.95*unit;ctx.stroke();
    ctx.beginPath();
    for(const i of dotIds){const x=X(i),y=Y(i),r=unit*(i===1||i===13||i===14?1.75:1.42);ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,2*Math.PI);}
    ctx.fillStyle='rgba(255,255,255,.92)';ctx.fill();
    for(const i of [468,473]){
      ctx.beginPath();ctx.arc(X(i),Y(i),2.6*unit,0,2*Math.PI);ctx.lineWidth=unit;ctx.strokeStyle='#fff';ctx.stroke();
    }
    ctx.restore();
  }
}
// Replay uses a wire diagram generated from the saved action values alone.
export function plotTake(canvas,c){
  const g=canvas.getContext('2d'),{width:w,height:h}=canvas;
  const k=Math.min(w/345,h/390);
  g.save();g.fillStyle='#e9e7f5';g.fillRect(0,0,w,h);g.translate(w/2,h*.5);g.scale(k,k);
  g.strokeStyle='#7761bb';g.fillStyle='#7053c9';g.lineWidth=2;g.lineCap='round';
  const [yaw,nod,tilt]=orientation(c);g.rotate(tilt*Math.PI/180);
  function line(...points){
    g.beginPath();points.forEach(([x,y],i)=>{if(i)g.lineTo(x,y);else g.moveTo(x,y)});g.stroke();
    for(const [x,y]of points){g.beginPath();g.arc(x,y,2.65,0,Math.PI*2);g.fill();}
  }
  const arc=(n,F)=>Array.from({length:n+1},(_,i)=>F(i/n*Math.PI*2));
  line(...arc(32,a=>[105*Math.sin(a)*(1-.14*Math.cos(a)),125*Math.cos(a)+19*c[0]*Math.max(0,Math.cos(a))]));
  g.translate(yaw*1.5,nod*1.5);
  for(const s of [-1,1]){
    const i=s<0?0:8,bx=44*s,by=-53;
    line([bx+s*23,by-13*c[i+7]],[bx,by-5-12*c[i+7]],[bx-s*19,by+4-16*c[i+6]+9*c[i+22]]);
    line(...arc(10,a=>[bx+23*Math.cos(a),-26+10*(1-c[i+5])*Math.sin(a)]));
    if(c[i+5]<.84){const [az,el]=angles(c,s);g.beginPath();g.arc(bx+az*19,-26-el*24,4,0,Math.PI*2);g.fill()}
  }
  line([-10,17],[0,21],[10,17]);
  line(...arc(20,a=>{
    const s=Math.cos(a),t=Math.sin(a),i=s>0?8:0;
    return [(42+c[i+3]*9+c[i+19]*7-c[i+2]*17)*s,61-18*c[i+3]*s*s+12*c[i+18]*s*s+t*(4+(t>0?27*c[0]+7*c[8]:9*c[i+1]))];
  }));g.restore();
}
