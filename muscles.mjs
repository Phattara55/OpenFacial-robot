import * as T from 'three';
// Blend each equilibrium solution with local lip, lid and fold shape corrections.
// The geometry remains the actual mask, with millimetre-calibrated displacements.
export function transferSkin(pos,targets,meta,lut,layout){
  const [width,height,stride]=meta.grid;
  if(lut.length!==width*height*stride)throw Error('Incomplete membrane field data');
  const active=meta.drivers.filter(d=>d.spread);
  const nearest=layout.map(()=>({q:Infinity,index:0}));
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i)*1000,y=pos.getY(i)*1000,z=pos.getZ(i)*1000;
    const col=Math.min(width-1.001,Math.max(0,(x-meta.start[0])/meta.spacing));
    const row=Math.min(height-1.001,Math.max(0,(z-meta.start[1])/meta.spacing));
    const a=Math.floor(col),b=Math.floor(row),u=col-a,v=row-b;
    const k=(b*width+a)*stride,h=k+stride*width;
    for(const r of active){
      const j=r.column,q=r.index;
      const influence=((1-v)*((1-u)*lut[k+j]+u*lut[k+stride+j])+v*((1-u)*lut[h+j]+u*lut[h+stride+j]))/255;
      const t=targets[q],f=r.blend;
      const p=r.patch,metric=(x-p[0])**2+(y-p[1])**2+(z-p[2])**2;
      if(metric<nearest[q].q){nearest[q].q=metric;nearest[q].index=i;}
      if(influence<=0&&metric>3000)continue;
      for(let l=0;l<3;l++){
        const ideal=t[3*i+l];
        t[3*i+l]=ideal*(1-f)+r.pull_vec_mm[l]*influence*.001*f;
      }
    }
  }
  const fields=nearest.map(({index})=>targets.map(t=>[t[index*3]*1000,t[index*3+1]*1000,t[index*3+2]*1000]));
  // The facial casting, its lacing and guide points are mirror symmetric.
  // Remove travel noise introduced by selecting a different adjacent surface
  // triangle on the two sides of a reinforced patch. Controls stay independent.
  const mirror=k=>k>=32||k===8||k===0?k:k^8;
  const copy=fields.map(rows=>rows.map(v=>v.slice()));
  for(const r of active){
    const i=r.index;
    for(let k=0;k<36;k++){
      const a=copy[i][k],b=copy[mirror(i)][mirror(k)];
      fields[i][k]=[(a[0]-b[0])*.5,(a[1]+b[1])*.5,(a[2]+b[2])*.5];
    }
  }
  const track=(id,ch,position)=>{
    const q=position.slice();
    for(let k=0;k<fields[id].length;k++)if(ch[k]>0){
      const v=fields[id][k];q[0]+=ch[k]*v[0];q[1]+=ch[k]*v[1];q[2]+=ch[k]*v[2];
    }
    return q;
  };
  track.fields=fields;
  return track;
}
const mm=v=>new T.Vector3(...v).multiplyScalar(.001);
class Fibre {
  constructor(group,n=16,width=4.3){
    this.n=n;this.w=width;this.h=10;
    const geo=new T.BufferGeometry(),v=new Float32Array((n+1)*this.h*3),ind=[];
    this.attr=new T.BufferAttribute(v,3).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position',this.attr);
    const colors=[];
    for(let i=0;i<=n;i++)for(let j=0;j<this.h;j++){
      const a=i*this.h+j,b=i*this.h+(j+1)%this.h;
      const w=(.44+.54*Math.pow(Math.sin(i*Math.PI/n),.55))*(j%2?.75:1);
      colors.push(w,w*.95,w*.93);
      if(i<n)ind.push(a,b,a+this.h,b,b+this.h,a+this.h);
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setIndex(ind);
    const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.64,side:T.DoubleSide});
    this.mesh=new T.Mesh(geo,material);this.mesh.frustumCulled=false;group.add(this.mesh);
    this.start=new T.Color(0xb95648);this.end=new T.Color(0xffb46a);
  }
  update(a,b,amount,selected,dim=false){
    const A=mm(a),B=mm(b),d=B.clone().sub(A).normalize();
    const n=new T.Vector3(0,-1,0);if(Math.abs(n.dot(d))>.95)n.set(1,0,0);
    const across=d.clone().cross(n).normalize(),out=across.clone().cross(d).normalize();
    const p=new T.Vector3(),mid=new T.Vector3();
    for(let i=0;i<=this.n;i++){
      const u=i/this.n,w=.0005*this.w*(.14+Math.pow(Math.sin(Math.PI*u),.76))*(1+.23*amount);
      mid.lerpVectors(A,B,u).addScaledVector(out,.00066*Math.sin(Math.PI*u));
      for(let j=0;j<this.h;j++){
        const angle=2*Math.PI*j/this.h;
        p.copy(mid).addScaledVector(across,w*Math.cos(angle)).addScaledVector(out,.39*w*Math.sin(angle));
        this.attr.setXYZ(i*this.h+j,p.x,p.y,p.z);
      }
    }
    this.attr.needsUpdate=true;this.mesh.geometry.computeVertexNormals();
    const m=this.mesh.material;
    m.color.copy(this.start).lerp(this.end,amount);
    if(selected)m.color.set(0xff426e);
    if(dim)m.color.multiplyScalar(.40);
    m.emissive.copy(m.color).multiplyScalar(selected?.57:.10+.17*amount);
  }
}
export function muscleLayer(root,meta,layout){
  const group=new T.Group();group.visible=false;root.add(group);
  const fans=layout.map(d=>{
    const q=meta.drivers[d.id],f=new Fibre(group,14,q.pad_wh_mm?.[0]*.89||(d.id===0?6.3:3.5));
    if(d.centered)f.start.set(0x167f87);
    return f;
  });
  const returns=[-1,1].map(s=>{const f=new Fibre(group,21,10.5);f.start.set(0x188591);f.end.set(0x52cabe);return f;});
  return {group,update(id,path,t,focus){
    if(!group.visible)return;
    fans[id].update(path[0],path[1],layout[id].centered?Math.abs(2*t-1):t,focus===id,focus>=0&&focus!==id);
  },returnLine(s,a,b,c,focus){
    if(!group.visible)return;
    returns[s>0?1:0].update(a,b,1-c[0],focus===0,focus>0);
  }};
}
