import * as T from 'three';
import {lidAngle} from './kinematics.mjs';
import {liners} from './liners.mjs';
const mm=p=>new T.Vector3(...p).multiplyScalar(.001);
const soft=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};

// Coaxial lash strip following the leading edge of the actual 44 degree spherical lid.
// The small lash line on the soft edge is purely a cosmetic estimate.
function lash(s){
  const steps=60,h=16,g=new T.BufferGeometry(),p=new T.BufferAttribute(new Float32Array((steps+1)*h*3),3);
  const col=new T.BufferAttribute(new Float32Array((steps+1)*h*3),3);
  const ix=[];g.setAttribute('position',p);g.setAttribute('color',col);
  for(let i=0;i<steps;i++)for(let j=0;j<h-1;j++){
    let k=i*h+j;ix.push(k,k+1,k+h,k+1,k+1+h,k+h);
  }
  g.setIndex(ix);
  const m=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  m.frustumCulled=false;
  const lash=new T.Color(0x26243f),skinTone=new T.Color(0xdbdeeb),edgeTone=new T.Color(0x9ea3b8);
  const color=new T.Color();
  return {m,update(blink,squint){
    for(let i=0;i<=steps;i++){
      const q=(i/steps*2-1),x=13.54*q;
      const curve=Math.sqrt(Math.max(0,1-q*q)),z0=123.5+.105*x;
      const top=z0+5.05*curve*(.9+.1*curve);
      const down=z0+(-4.25+1.83*squint)*curve*(.9+.1*curve)+.34;
      const f=lidAngle(blink)/(44*Math.PI/180);
      const z=top+(down-top)*f+.145*Math.sin(i/steps*Math.PI);
      const y=-69.96-1.18*curve+1.55*q+.83*q*q-.25*blink*curve;
      const width=(.19+.69*curve+.14*q)*(.98-.10*blink);
      // Fine pigmented edge and a rolled, shaded upper surface. The printed
      // shutter remains a separate rigid part underneath this finish study.
      for(let j=0;j<h;j++){
        const u=Math.max(0,j-2)/(h-3),hem=j<=1;
        const zz=j===0?z-.46*width:j===1?z+.46*width:
          z+.50*width+u*(top+f*.91*curve-z-.48*width);
        const yy=y-.12*(1-u)+u*.22-.47*Math.sin(Math.PI*u)*f;
        if(hem)color.copy(lash).multiplyScalar(.80+.44*u);
        else color.copy(edgeTone).lerp(skinTone,.26+.67*Math.sin(Math.PI*(.03+.83*u)))
            .multiplyScalar(1-.17*q*q-.058*Math.pow(Math.sin(u*4),6));
        const v=h*i+j;
        p.setXYZ(v,(31.5+x)*s/1000,yy/1000,zz/1000);
        col.setXYZ(v,color.r,color.g,color.b);
      }
    }
    p.needsUpdate=col.needsUpdate=true;
  }};
}
function loft(knots,shade,n=72,k=42){
  // Each control row gives Z, lateral radius, front Y and rear Y of the cross-section.
  const sample=new T.CatmullRomCurve3(knots.map(r=>new T.Vector3(r[0],r[1],r[2])),false,'catmullrom',.43);
  const back=new T.CatmullRomCurve3(knots.map(r=>new T.Vector3(r[0],r[3],0)),false,'catmullrom',.43);
  const verts=[],ids=[];
  for(let j=0;j<=k;j++){
    const pt=sample.getPoint(j/k),r=back.getPoint(j/k).y;
    for(let i=0;i<n;i++){
      const a=i/n*2*Math.PI;
      verts.push(.001*pt.y*Math.sin(a),.0005*(pt.z+r+(pt.z-r)*Math.cos(a)),.001*pt.x);
      if(j<k){const x=n*j+i,y=n*j+(i+1)%n;ids.push(x,y,x+n,y,y+n,x+n);}
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setIndex(ids);g.computeVertexNormals();
  return new T.Mesh(g,new T.MeshStandardMaterial({color:shade,roughness:.86,side:T.DoubleSide}));
}
export function details(cosmetic,head,skin,lining,teeth,root,joint){
  const liningUpdate=liners(skin,head);
  const lashes=[lash(-1),lash(1)];
  for(const {m} of lashes)head.add(m);
  // Rear shell and bilateral ear actuators. All artistic details are generated.
  const snow=0xd7dbe6,night=0x27293d,alloy=0x73788f,violet=0x7c60dd;
  const core=loft([[45,17,-12,48],[67,51,-18,67],[91,62,-26,87],[142,70,-35,92],[177,69,-59,93],[210,53,-51,73],[221,42,-42,56],[231,21,-26,33],[234,.2,1,2]],night,84,55);
  const top=loft([[182,66,-63,88],[195,62,-64,86],[213,53,-55,73],[226,37,-39,54],[234,18,-18,29],[237,.1,4,5]],snow,92,34);
  const crown=loft([[172,66,-53,89],[178,69,-57,91],[181,68,-61,89],[182,65,-62,87]],alloy,90,11);
  for(const m of [core,top,crown]){m.material.roughness=.44;cosmetic.add(m)}
  const mat=(color,metal=.28)=>new T.MeshStandardMaterial({color,metalness:metal,roughness:.39});
  function part(group,geo,material,x,y,z){
    const m=new T.Mesh(geo,material);m.position.set(x,y,z);group.add(m);return m;
  }
  const light=new T.MeshStandardMaterial({color:violet,emissive:0x774ee6,emissiveIntensity:.8});
  const chrome=mat(alloy,.59),white=mat(snow,.09),black=mat(night,.23);
  function pipe(parent,coords,r,m){
    const line=new T.CatmullRomCurve3(coords.map(v=>new T.Vector3(...v)),false,'centripetal');
    return part(parent,new T.TubeGeometry(line,48,r,8,false),m,0,0,0)
  }
  const hardware=new T.Group();hardware.scale.setScalar(.001);cosmetic.add(hardware);
  for(const s of [-1,1]){
    const side=new T.Group();side.position.set(65*s,3,117);side.scale.x=s;hardware.add(side);
    const lid=(x,rad,h,col)=>{
      const m=part(side,new T.CylinderGeometry(rad,rad,h,80),col,x,0,0);
      m.rotation.z=Math.PI*.5;
    };
    lid(1,28,11,black);lid(7.3,26.4,3.4,chrome);lid(9.5,24.7,2,black);lid(10.85,23.0,.9,light);
    lid(12.5,21.4,2.6,white);lid(14.1,16.5,1.6,white);lid(15,7.7,.5,chrome);lid(15.32,6.4,.6,black);
    lid(15.9,4.2,.7,light);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      const bolt=part(side,new T.CylinderGeometry(.9,.9,1,14),black,13.8,19*Math.sin(a),19*Math.cos(a));bolt.rotation.z=Math.PI/2;
    }
    // Wrap the ear mount behind the crown, with both ends seated inside the shell.
    pipe(hardware,[[60*s,-9,111],[68*s,-9,133],[70*s,-7,164],[64*s,-3,186],[53*s,3,203],[31*s,8,218]],5.8,black);
    pipe(hardware,[[67*s,-8,111],[72*s,-8,135],[73*s,-6,164],[67*s,0,186],[56*s,5,203],[34*s,11,218]],3.9,white);
    pipe(hardware,[[71*s,-9,131],[73*s,-11,143],[74*s,-9,157],[73*s,-8,168],[70*s,-7,177]],1.1,light);
    pipe(hardware,[[59*s,-9,111],[59*s,-26,87],[51*s,-30,63],[41*s,-27,49]],4.2,chrome);
    pipe(hardware,[[60*s,-12,113],[58*s,-30,86],[50*s,-33,62]],1.25,light);
    const cheek=part(hardware,new T.SphereGeometry(1,52,34),white,s*55,-11,134);
    cheek.scale.set(13.45,31,47);
    pipe(hardware,[[59*s,-11,140],[61*s,-16,164],[57*s,-25,183],[46*s,-24,195]],1.2,chrome);
  }
  // The base remains stationary and the upper edge follows the joint.
  const collar=loft([[-62,50,-20,71],[-18,35,-9,62],[8,31,-11,57],[34,32,-14,55],[58,38,-23,62],[84,42,-18,65]],0x373953,60,24);
  const bodice=loft([[-133,190,-81,119],[-100,186,-86,117],[-64,157,-81,105],[-42,102,-58,94],[-28,64,-36,81],[-22,51,-25,76]],0xe1e3ef);
  const edge=loft([[-32,63,-37,84],[-24,55,-30,80],[-20,52,-26,79],[-19,48,-22,74]],0x7766ce,70,10);
  const bib=new T.Group();bib.add(collar,bodice,edge);root.add(bib);
  for(const [z,r,h,c] of [[-17,46,9,black],[-11,45,3,chrome],[-8,43,3,light],[-5,41,4,chrome]]){
    const disc=part(bib,new T.CylinderGeometry(r*.001,r*.001,h*.001,66),c,0,.024,z*.001);
    disc.rotation.x=Math.PI/2;
  }
  const cloth=collar.geometry.attributes.position,original=cloth.array.slice(),q=new T.Vector3(),v=new T.Vector3();
  // Blend the top edge to the head and hold the collar at the base.
  const matrix=new T.Matrix4();
  function stretch(){
    root.updateWorldMatrix(true,false);joint.head.updateWorldMatrix(true,false);
    matrix.copy(root.matrixWorld).invert().multiply(joint.head.matrixWorld);
    for(let i=0;i<cloth.count;i++){
      v.fromArray(original,i*3);q.copy(v).applyMatrix4(matrix);
      v.lerp(q,soft((v.z+.018)/.073));cloth.setXYZ(i,v.x,v.y,v.z);
    }
    cloth.needsUpdate=true;collar.geometry.computeVertexNormals();
  }
  const enamel=teeth.geometry.attributes.position;
  for(let i=0;i<enamel.count;i++){
    const x=enamel.getX(i)*1000,z=enamel.getZ(i)*1000,u=Math.abs(x);
    const depth=-63.5+.0165*x*x+.11*(59-z)**2;
    const facet=Math.cos(Math.PI*2*u/(u<6?6.1:5.7));
    enamel.setY(i,(depth+.15*facet)/1000);
    enamel.setZ(i,(z-.67+.10*facet)/1000);
  }
  enamel.needsUpdate=true;
  teeth.material.vertexColors=false;teeth.material.side=T.DoubleSide;
  teeth.material.roughness=.89;teeth.castShadow=teeth.receiveShadow=false;
  const shade=new T.MeshStandardMaterial({color:0x73323c,roughness:.84});
  const tongue=new T.Mesh(new T.SphereGeometry(1,36,22),shade);
  tongue.scale.set(.018,.0064,.005);head.add(tongue);
  // Soft occlusion within the lip seam. Keep rigid tooth decoration above the moving edge.
  teeth.material.color.setRGB(.68,.60,.51);teeth.material.roughness=.75;
  return (ch,sk,finish)=>{
    const gape=ch[0],round=Math.max(ch[2],ch[10]),smile=.5*(ch[3]+ch[11]);
    for(let i=0;i<2;i++){
      const k=i*8,h=lashes[i];h.m.visible=sk;
      if(sk)h.update(ch[k+5],ch[23+k]);
    }
    lining.visible=false;liningUpdate(skin.morphTargetInfluences,sk);
    bib.visible=sk&&finish;if(bib.visible)stretch();
    tongue.visible=sk&&gape>.13&&round<.63;
    teeth.visible=sk;
    if(!sk)return;
    tongue.position.set(.0005,-.050,.053-.0082*gape);
    teeth.position.z=.0012+.0043*round+.0029*(1-soft((gape+.15*(ch[1]+ch[9]))/.25))-.00046*smile;
    const lum=.27+.34*soft((gape+.27*(ch[1]+ch[9]))/.65)+.075*smile;
    teeth.material.color.setRGB(lum,lum*.945,lum*.9);
  };
}
