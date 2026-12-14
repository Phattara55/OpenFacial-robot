import * as T from 'three';
import {installNeck} from './live-neck.mjs';
import {muscleLayer,transferSkin} from './muscles.mjs';
import {skinWeights} from './release.mjs';
import {details} from './finish.mjs';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {OrbitControls} from './vendor/OrbitControls.js';
import {clamp,neutral,jawPoint,jawAngle,deg,eyeCenter,eyePoint,angles,lidAngle} from './kinematics.mjs';
const gauss=(x,z,a,b,s,t)=>Math.exp(-((x-a)**2/s**2+(z-b)**2/t**2));
const ease=t=>(t=clamp(t),t*t*(3-2*t));
// Displacements of an anchored silicone surface, in mm. This is an estimate;
// a physical skin needs measured travel gains and can differ locally.
function makeSkin(obj,meta,lut,layout){
  const geo=obj.geometry, pos=geo.getAttribute('position'), len=pos.count;
  const targets=Array.from({length:36},()=>new Float32Array(len*3));
  const write=(ch,i,a,b,c)=>{
    const v=targets[ch];v[i*3]+=a/1000;v[i*3+1]+=b/1000;v[i*3+2]+=c/1000;
  };
  const theta=jawAngle(1);
  for(let i=0;i<len;i++){
    const x=1000*pos.getX(i),y=1000*pos.getY(i),z=1000*pos.getZ(i),ax=Math.abs(x);
    const t=z-58.5-2.45*(ax/27)**1.7-.38*Math.exp(-(x*x)/20.25);
    const lower=ease(.5-t/.80);
    const hinge=ease((47-ax)/20),lip=ease((25.6-ax)/11.2);
    const jaw=lower*(lip+(hinge-lip)*ease((-t-2.25)/8.2));
    const [_,y1,z1]=jawPoint([x,y,z],theta);
    const cushion=.67+.31*ease((-t-.55)/6.35);
    write(0,i,0,(y1-y)*jaw*cushion,(z1-z)*jaw*.96);
    // The cast is installed with a small passive lip preload. Fold corrections are
    // driven by combined pulls and are deliberately kept separate for calibration.
    if(z<96){
      const height=gauss(x,t,0,0,35,9),margin=height*ease((24.5-ax)/6.5);
      const span=gauss(ax,t,22,0,15.5,13),pad=gauss(x,t,0,0,18,9);
      write(32,i,0,0,(2*lower-1)*.375*margin);
      const ring=gauss(ax,t,17,.2,11.2,8.7);
      write(33,i,-Math.sign(x)*1.35*ring,-1.23*pad,
        -1.18*span+(2*lower-1)*.72*ring+1.05*pad*(1-2*lower));
      const fold=lower*ease((ax-4)/13)*ease((32-ax)/11)*gauss(x,t,0,-.35,36,6.9);
      write(34,i,0,-2.05*fold,8.7*fold);
      write(35,i,0,0,-1.27*span);
    }
    const bottom=gauss(x,t,0,-3,16,9)*lower;
    write(8,i,0,1.05*bottom,-2.83*bottom);
    for(const [j,s] of [[0,-1],[8,1]]){
      const u=x*s,b=j+16;
      if(z<119){
        const upper=gauss(u,t,7,3,10,9)*(1-lower);
        write(j+1,i,0,.55*upper,2.57*upper);
        const upperRing=gauss(u,t,20.5,1.,13.2,11.)*(1-.57*lower);
        const pout=gauss(x,t,s*3,0,16,11);
        write(j+2,i,-s*5.05*upperRing,-1.68*pout,.26*pout*(1-lower)-1.25*upperRing);
        const smile=gauss(u,t,24,.45,15,13),high=gauss(u,z,29,74,14,11);
        write(j+3,i,s*(3.36*smile+.74*high),1.17*smile-.8*high,4.13*smile+1.18*high);
        const cheek=gauss(u,z,36,89,20,16),fold=gauss(u,z,28,77,10,14);
        write(j+4,i,s*1.65*cheek,.84*cheek-.60*fold,2.62*cheek+.45*fold);
        const down=gauss(u,t,25,-1.4,11.4,12);
        write(b+2,i,s*.61*down,.40*down,-3.34*down);
        const stretch=gauss(u,t,25,0,12.8,10.);
        write(b+3,i,s*3.1*stretch,.6*stretch,.20*stretch);
        const lowRing=gauss(u,t,19.7,-3.,12.8,10.4)*(.27+.73*lower);
        write(b+4,i,-s*3.68*lowRing,-.75*pout*lower,-.77*lowRing+.04*pout);
        const shut=gauss(u,t,9,-.4,12.5,7.6);
        const set=gauss(u,t,7.2,-6.9,5.6,4.7)*lower;
        write(b+5,i,0,-.62*shut+1.08*set,.18*shut*(1.8*lower-.7)+1.43*set);
      }
      if(z>89){
        const blink=gauss(u,z,31.5,129,12.5,5.4);
        write(j+5,i,0,-.25*blink,-.65*blink);
        const brow=gauss(u,z,18,144,14,9);
        write(j+6,i,-s*.77*brow,.10*brow,4.40*brow);
        const outer=gauss(u,z,42,142,14,9);
        write(j+7,i,s*.28*outer,.59*outer,3.36*outer);
        const knit=gauss(u,z,18,141.,10.8,8.9);
        write(b+6,i,-s*2.48*knit,.4*knit,-1.88*knit);
        const squint=gauss(u,z,33,117.,13.8,5.5);
        write(b+7,i,s*.73*squint,-.32*squint,2.31*squint);
      }
    }
  }
  const patchMotion=transferSkin(pos,targets,meta,lut,layout);
  geo.morphAttributes.position=targets.map(a=>new T.BufferAttribute(a,3));
  geo.morphTargetsRelative=true;obj.updateMorphTargets();obj.frustumCulled=false;
  return patchMotion;
}
export async function stage(container,layout){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(1.45,devicePixelRatio||1));
  const canvas=renderer.domElement;canvas.className='viewport';container.prepend(canvas);
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.shadowMap.enabled=false;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(29,1,2,2400);
  const control=new OrbitControls(camera,canvas);
  control.enableDamping=true;control.dampingFactor=.15;control.minDistance=122;control.maxDistance=1820;
  control.minPolarAngle=.18;control.maxPolarAngle=2.78;
  const plane=new T.Mesh(new T.PlaneGeometry(1300,1300),new T.ShadowMaterial({opacity:.145,color:0x382c4f}));
  plane.receiveShadow=true;plane.rotation.x=-Math.PI/2;plane.position.y=-5.15;scene.add(plane);
  const sun=new T.DirectionalLight(0xfff4ec,1.68);
  sun.position.set(-225,390,315);
  scene.add(sun,new T.HemisphereLight(0xfffbff,0xd5d5ff,1.45));
  const rim=new T.DirectionalLight(0xc4e0ff,1.7);rim.position.set(250,180,-260);scene.add(rim);
  const soft=new T.DirectionalLight(0xffffff,.58);soft.position.set(200,80,300);scene.add(soft);
  const root=new T.Group();root.rotation.x=-Math.PI/2;root.scale.setScalar(1000);scene.add(root);

  const [gltf,neckMesh,neckMeta,tissue,fields]=await Promise.all([
    new GLTFLoader().loadAsync('./assets/head.glb'),
    new GLTFLoader().loadAsync('./assets/neck.glb'),fetch('./assets/neck.json').then(r=>r.json()),
    fetch('./assets/tissue.json').then(r=>r.json()),fetch('./assets/tissue.bin').then(r=>r.arrayBuffer())]);
  const head=gltf.scene,cosmetic=new T.Group();
  root.add(head,cosmetic);
  const nodes=new Map(),lines=[],dots=[],sleeves=[],eyeUnits=[],elastics=[];
  let mode='skin',channel=-1,finish=true,last=neutral();
  const display=new T.Group();root.add(display);
  const tube=new T.CylinderGeometry(1,1,1,11,1),ball=new T.SphereGeometry(1,20,14);
  const up=new T.Vector3(0,1,0),n=new T.Vector3(),c=new T.Vector3(),v=new T.Vector3();
  function link(parent,material){
    const l=new T.Mesh(tube,material);parent.add(l);l.frustumCulled=false;return l;
  }
  function place(l,a,b,r){
    n.fromArray(a);c.fromArray(b);v.copy(c).sub(n);
    const h=v.length();
    l.position.copy(n.add(c)).multiplyScalar(.0005);
    l.scale.set(r*.001,h*.001,r*.001);l.quaternion.setFromUnitVectors(up,v.normalize());
  }
  function pivot(parent,pt,objs){
    const p=new T.Group();p.position.fromArray(pt).multiplyScalar(.001);
    parent.add(p);
    for(const obj of objs){p.add(obj);obj.position.sub(p.position);}
    return p;
  }
  let patchMotion;
  function paint(obj){
    if(!obj.isMesh)return;
    const k=obj.name;
    nodes.set(k,obj);obj.castShadow=true;obj.receiveShadow=true;
    obj.material=new T.MeshStandardMaterial({vertexColors:true,roughness:.62,
      metalness:/^(axle|mount|fix|yawpin|trunnion)/.test(k)?.58:k.startsWith('fs')?.16:0});
    if(k==='skin'){patchMotion=makeSkin(obj,tissue,new Uint8Array(fields),layout);obj.material.roughness=.48;obj.material.color.setScalar(.84);obj.castShadow=false;obj.receiveShadow=false;}
    if(k.startsWith('lid_')){
      const m=obj.material;m.roughness=.84;obj.receiveShadow=false;
      m.onBeforeCompile=shader=>{
        shader.vertexShader='varying float edge;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nedge=atan(position.z-.1236,-.0518-position.y);');
        shader.fragmentShader='varying float edge;\n'+shader.fragmentShader.replace('#include <color_fragment>',[
          '#include <color_fragment>',
          'float a=edge-.3839724;',
          'float shade=.81+.19*sin(clamp(a*4.9,0.,3.14159));',
          'vec3 pigment = mix(vec3(.026,.027,.046),vec3(.78,.79,.84),smoothstep(.011,.070,a));',
          'if(a>-.03) diffuseColor.rgb=pigment*shade;',
        ].join('\n'));
      };
    }
    if(k==='void_mouth'){obj.material.color.setScalar(.38);obj.receiveShadow=false;obj.castShadow=false;}
    if(k.startsWith('iris_')){
      // Painted iris on the same 11.8 mm seat as the actual globe.
      const m=obj.material;m.vertexColors=false;m.roughness=.47;
      m.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec2 iris;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\niris=vec2(abs(position.x)-.0315,position.z-.1236)/.0059;');
        shader.fragmentShader='varying vec2 iris;\n'+shader.fragmentShader.replace('#include <color_fragment>',[
          '#include <color_fragment>',
          'float r=length(iris), t=atan(iris.y,iris.x);',
          'float spokes=.45+.18*sin(t*63.+r*6.)+.15*cos(t*90.-r)+.12*sin(t*132.);',
          'vec3 color=mix(vec3(.020,.034,.083),vec3(.212,.265,.530),spokes*(1.-smoothstep(.69,1.0,r)));',
          'color*=.79-.44*iris.y;',
          'diffuseColor.rgb=mix(color,vec3(.018,.008,.009),smoothstep(.78,.99,r));'
        ].join('\n'));
      };
    }
    if(/^(glint|iris|pupil|globe)_/.test(k)){obj.receiveShadow=false;obj.castShadow=false;}
    if(k.startsWith('globe_')){obj.material.roughness=.29;obj.material.color.setRGB(.835,.855,.89);}
    if(k.startsWith('glint_'))obj.material.emissive.setRGB(.56,.55,.52);
    if(k.startsWith('guard_')){obj.material.transparent=true;obj.material.opacity=.19;obj.material.depthWrite=false;obj.castShadow=false;obj.renderOrder=3;}
  }
  head.traverse(paint);
  const skin=nodes.get('skin'),styled=skin.material,plain=styled.clone();
  plain.map=plain.emissiveMap=null;plain.emissive.setScalar(0);plain.color.setScalar(1);plain.vertexColors=true;
  const fibres=muscleLayer(display,tissue,layout);
  const joint=installNeck(root,neckMesh.scene,neckMeta,[head,cosmetic,display],paint);
  const finishUpdate=details(cosmetic,head,skin,nodes.get('void_mouth'),nodes.get('tooth_band'),root,joint);
  const jaw=pivot(head,[0,-14,87],[nodes.get('jaw')]);
  const elast=new T.MeshStandardMaterial({color:0x49b5ab});
  for(const s of [-1,1]){
    const suffix=s>0?'_L':'_R',node=k=>nodes.get(k+suffix),pt=eyeCenter(s);
    const pitch=pivot(head,pt,[node('pitch'),node('yawpin')]);
    const yaw=pivot(head,pt,['globe','iris','pupil','glint'].map(node));pitch.add(yaw);yaw.position.set(0,0,0);
    const lid=pivot(head,pt,[node('lid')]);
    eyeUnits.push({s,yaw,pitch,lid,j:s>0?8:0});
    elastics.push([s,...Array.from({length:4},()=>link(display,elast))]);
  }
  const isR=d=>d.side==='R';
  layout.forEach(d=>{
    const id=d.id;
    const m=new T.MeshStandardMaterial({color:isR(d)?0xd76d37:0x048884,roughness:.42});
    const line=new T.Group();display.add(line);
    lines[id]=d.path.slice(1).map(()=>link(line,m));
    dots[id]=new T.Mesh(ball,m);line.add(dots[id]);
    sleeves[id]=link(line,new T.MeshStandardMaterial({color:0xc7954e,metalness:.48}));
  });
  const paths=[];
  const apply=(ch)=>{
    last=ch;
    joint.update(ch);
    const bend=jawAngle(ch[0]);
    const weights=skinWeights(ch,skin.morphTargetInfluences);
    jaw.rotation.x=bend;
    finishUpdate(ch,mode==='skin',finish);
    for(const {s,yaw,pitch,lid,j} of eyeUnits){
      const [az,el]=angles(ch,s);yaw.rotation.z=az;pitch.rotation.x=-el;lid.rotation.x=lidAngle(ch[j+5]);
    }
    if(display.visible)for(const [s,a,b,c,d] of elastics){
      const r=lidAngle(ch[s===1?13:5]),[az,el]=angles(ch,s);
      const pt=(x,y,z)=>[x*s,y,z];
      place(a,jawPoint(pt(29.25,-34,46),bend),pt(30.75,-34,87),.48);
      fibres.returnLine(s,jawPoint(pt(29.25,-34,46),bend),pt(30.75,-34,87),ch,channel);
      place(b,eyePoint(pt(44.9,-42.8,120.05),s,0,-r),pt(46.62,-38.8,113.6),.31);
      place(c,eyePoint(pt(28.75,-34.0,123.6),s,az,el),pt(14.5,-33.3,123.6),.28);
      place(d,eyePoint(pt(31.5,-29.8,126.35),s,az,el),pt(31.5,-33.6,139.6),.28);
    }
    if(!display.visible)return;
    for(const d of layout){
      const i=d.id,u=ch[i],s=isR(d)?-1:1,kind=i%8+(i>=16?16:0);
      const focus=i===channel,thin=channel>=0&&!focus;
      const p=d.path.map(x=>x.slice());
      if(i===0)p[0]=jawPoint(p[0],bend);
      else if(i===8){
        p[1]=jawPoint(p[1],bend);p[2]=jawPoint(p[2],bend);
        p[0]=patchMotion(i,weights,d.path[0]);
      }else if(kind===5)p[0]=eyePoint(p[0],s,0,-lidAngle(u));
      else if(d.centered)p[0]=eyePoint(p[0],s,...angles(ch,s));
      else{
        if(kind===18||kind===20||kind===21){p[1]=jawPoint(p[1],bend);p[2]=jawPoint(p[2],bend);}
        p[0]=patchMotion(i,weights,d.path[0]);
      }
      paths[i]=p;
      fibres.update(i,p,u,channel);
      dots[i].position.fromArray(p[0]).multiplyScalar(.001);
      dots[i].scale.setScalar(focus?.00285:thin?.00068:.00155);
      place(sleeves[i],p.at(-2),p.at(-1),1.);
      for(let j=0;j<p.length-1;j++)place(lines[i][j],p[j],p[j+1],focus?.84:thin?.19:.48);
    }
  };
  function fit(side=mode){
    const a=Math.max(.36,Math.min(1,camera.aspect*(side==='neck'?2.25:1.35)));
    const [cam,target]=({
      skin:finish?[[4,122,610],[0,106,3]]:[[18,144,572],[0,115,3]],
      skull:[[-183,148,534],[0,108,3]],trace:[[0,124,514],[0,122,36]],
      muscles:[[-55,128,563],[0,113,25]],neck:[[-379,77,1210],[0,-37,0]],
      detail:[[12,78,244],[0,70,63]],
      front:[[0,122,565],[0,117,5]],profile:[[-507,136,78],[0,114,0]],
      eyes:[[56,143,203],[0,124,52]],instrument:[[0,124,470],[0,118,45]]
    })[side]||[[4,122,610],[0,106,3]];
    camera.position.set(...cam.map((v,i)=>target[i]+(v-target[i])/a));control.target.set(...target);control.update();render();
  }
  function setMode(value,reset=true){
    mode=value;
    const sk=mode==='skin',rear=mode==='link',trace=mode==='trace',muscle=mode==='muscles';
    cosmetic.visible=sk&&finish;
    display.visible=trace||rear||muscle;fibres.group.visible=muscle;
    joint.show(!rear&&!(sk&&finish));
    skin.material=sk&&finish?styled:plain;skin.visible=sk||trace;
    skin.material.transparent=trace;skin.material.opacity=trace?.128:1;skin.material.depthWrite=!trace;skin.material.needsUpdate=true;skin.renderOrder=trace?4:0;
    nodes.get('void_mouth').visible=sk;
    nodes.forEach((obj,k)=>{
      if(k==='occiput'||k.startsWith('fix_case_'))obj.visible=!rear&&!(sk&&finish);
      if(/^(temple|jaw|axle|fix_|pitch_|orbit_|yawpin_|trunnion_)/.test(k)&&!k.startsWith('fix_case_'))obj.visible=!(sk&&finish);
      if(k==='stand'||k==='neck'||k.startsWith('mount_'))obj.visible=false;
      if(k==='temple'){obj.material.transparent=trace;obj.material.opacity=trace?.56:1;obj.material.depthWrite=!trace;obj.renderOrder=trace?1:0;obj.castShadow=!trace;}
    });
    plane.position.y=-246.2;plane.visible=mode==='neck';
    apply(last);if(reset)fit(mode);
  }
  function focus(i){
    channel=i;
    for(const d of layout){
      const m=dots[d.id].material;
      m.color.set(d.id===i?0xf0446f:isR(d)?0xe07135:0x087d83);m.emissive.set(d.id===i?0xb42a4a:0);
    }
  }
  function resize(){
    const w=container.clientWidth,h=container.clientHeight;if(!w||!h)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();render();
  }
  function render(){control.update();renderer.render(scene,camera);}
  let cheap=false;
  function economy(value){
    if(cheap===value)return;
    cheap=value;
    renderer.setPixelRatio(cheap?.82:Math.min(1.45,devicePixelRatio||1));
    resize();
  }
  resize();setMode('skin');
  new ResizeObserver(resize).observe(container);
  return {skin,economy,paths,patchFields:patchMotion.fields,muscles:tissue.drivers,toggleFinish(){finish=!finish;setMode(mode);return finish;},apply,render,fit,setMode,focus,get mode(){return mode},canvas};
}
