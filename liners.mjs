/* Soft inner surfaces. Locate the trimmed apertures on the manufactured
   mesh once, then evaluate their actual moving edge for every pose. */
import * as T from 'three';
const sat=n=>Math.min(1,Math.max(0,n));
const step=n=>sat(n)**2*(3-2*sat(n));
const mix=(a,b,t)=>a+(b-a)*t;
// The neutral mouth is narrower than a typical edge of the simplified mesh.
// Limit the lookup to the intended side of the lip seam even when the closest
// vertex in Euclidean distance belongs to the opposite, moving lip.
const seam=x=>58.5+2.45*(Math.abs(x)/27)**1.7+.38*Math.exp(-((x/4.5)**2));
function anchors(geo,curve,radius=1.55,lips=false){
  const p=geo.attributes.position,delta=geo.morphAttributes.position;
  const points=curve.map(([x,z],i)=>({x,z,side:i<curve.length/2?1:-1,i:-1,q:Infinity}));
  const bins=new Map();
  for(let j=0;j<points.length;j++){
    const {x}=points[j];
    for(let t=Math.floor(x-radius);t<=Math.floor(x+radius);t++){
      if(!bins.has(t))bins.set(t,[]);
      bins.get(t).push(points[j]);
    }
  }
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)*1000,bin=bins.get(Math.floor(x));if(!bin)continue;
    const z=p.getZ(i)*1000;
    if(Math.abs(z-bin[0].z)>14)continue;
    for(const a of bin){
      if(lips&&(z-seam(x))*a.side<.23)continue;
      const dist=(x-a.x)**2+(z-a.z)**2;
      if(dist>radius*radius)continue;
      const q=dist+.038*p.getY(i)*1000;
      if(q<a.q){a.q=q;a.i=i;}
    }
  }
  const lookup=points.map(({x,z,i})=>{
    if(i===-1)throw Error('Soft trim outside mesh');
    const fields=delta.map(e=>[e.getX(i),e.getY(i),e.getZ(i)]);
    return (ch)=>{
      let u=x/1000,v=p.getY(i),w=z/1000;
      for(let k=0;k<fields.length;k++){
        const f=ch[k];
        if(f>0){const d=fields[k];u+=d[0]*f;v+=d[1]*f;w+=d[2]*f;}
      }
      return [u*1000,v*1000,w*1000];
    };
  });
  return ch=>lookup.map(fn=>fn(ch));
}
function strip(n,h){
  const g=new T.BufferGeometry(),attr=()=>new T.BufferAttribute(new Float32Array(n*h*3),3).setUsage(T.DynamicDrawUsage);
  const v=attr(),tint=attr();g.setAttribute('position',v);g.setAttribute('color',tint);
  const faces=[];
  for(let i=0;i<n;i++)for(let j=1;j<h;j++){
    const a=i*h+j,b=(i+1)%n*h+j;faces.push(a-1,b-1,b,b,a,a-1);
  }
  g.setIndex(faces);
  const mesh=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  mesh.frustumCulled=false;
  return {mesh,set(i,j,x,y,z,c){
    v.setXYZ(i*h+j,.001*x,.001*y,.001*z);tint.setXYZ(i*h+j,c.r,c.g,c.b);
  },done(){v.needsUpdate=tint.needsUpdate=true}};
}
function lipLining(geo){
  const n=176,h=11,M=strip(n,h);
  const curve=Array.from({length:n},(_,i)=>{
    const t=i/n*Math.PI*2,x=23.65*Math.cos(t);
    return [x,58.5+2.45*(Math.abs(x)/27)**1.7+.38*Math.exp(-((x/4.5)**2))+.48*Math.sin(t)];
  });
  const sample=anchors(geo,curve,3.05,true),colour=new T.Color();
  const lip=new T.Color(0x8b3843),dark=new T.Color(0x210e19),soft=new T.Color(0x481b24);
  function update(ch){
    const raw=sample(ch);
    const p=raw.map((pt,i)=>pt.map((v,j)=>(2*v+raw[(i+1)%n][j]+raw[(i+n-1)%n][j])*.25));
    for(let i=0;i<n;i++){
      const [x,y,z]=p[i],a=i/n*Math.PI*2,u=Math.cos(a),v=Math.sin(a);
      const y1=-46+7*u*u;
      for(let j=0;j<h;j++){
        const w=j/(h-1);
        // Rolled margin, gently flaring fabric and a closed, dark back.
        const r=step((w-.68)/.32),q=step(w/.70);
        const dx=(x+u*(.25+q*2.5))*(1-r);
        const dz=mix(z+v*(.19+q*1.55),56-.6*ch[0],r);
        const dy=mix(y+.86,y1,w**1.24);
        colour.copy(lip).lerp(soft,step(w*6)).lerp(dark,step(w*2+.12));
        colour.multiplyScalar(1-.34*Math.abs(u));
        M.set(i,j,dx,dy,dz,colour);
      }
    }
    M.done();
  }
  return {mesh:M.mesh,update};
}
function eyeLining(geo,s){
  const n=124,h=7,M=strip(n,h);
  const curve=Array.from({length:n},(_,i)=>{
    const a=i/n*Math.PI*2,q=Math.cos(a),u=Math.sin(a);
    return [s*(31.5+13.5*q),123.5+1.4175*q+u*(u>0?5.05:4.25)*(.9+.1*Math.abs(u))];
  });
  const sample=anchors(geo,curve),colour=new T.Color();
  const red=new T.Color(0x864748),warm=new T.Color(0xcb9186),white=new T.Color(0xd2bab9);
  function update(ch){
    const p=sample(ch);
    for(let i=0;i<n;i++){
      const [x,y,z]=p[i],a=i/n*Math.PI*2,u=Math.cos(a),v=Math.sin(a);
      for(let j=0;j<h;j++){
        const w=j/(h-1),inner=step((w-.17)/.67);
        const dx=mix(x+.18*u*s,(31.5+9.3*u)*s,inner);
        const dz=mix(z+.12*v,123.55+v*4.65+u,inner*.80);
        const dy=mix(y+.28,-55.25+.8*u*u,w);
        colour.copy(red).lerp(warm,step(w*3)).lerp(white,step(w*2.5-.25));
        colour.multiplyScalar(.76+.24*w-.21*Math.max(0,v)-.11*u*u);
        M.set(i,j,dx,dy,dz,colour);
      }
    }
    M.done();
  }
  return {mesh:M.mesh,update};
}
export function liners(obj,parent){
  const parts=[lipLining(obj.geometry),...[-1,1].map(s=>eyeLining(obj.geometry,s))];
  for(const p of parts)parent.add(p.mesh);
  return (ch,active)=>{for(const p of parts){p.mesh.visible=active;if(active)p.update(ch);}};
}
