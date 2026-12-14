import * as T from 'three';
import {crank,orientation,neckCenter} from './neck.mjs';
const rad=Math.PI/180;
const v0=new T.Vector3(...neckCenter).multiplyScalar(.001),vert=new T.Vector3(0,0,1);
export function installNeck(root,neckMesh,metadata,headLayers,paint){
  const members=new Map();
  neckMesh.traverse(o=>{if(o.isMesh){paint(o);members.set(o.name,o)}});
  const base=new T.Group();root.add(base);
  const yaw=new T.Group();root.add(yaw);yaw.position.copy(v0);
  const nod=new T.Group(),bank=new T.Group();yaw.add(nod);nod.add(bank);
  const neckOnly={fixed:new T.Group(),spin:new T.Group(),cross:new T.Group(),coupler:new T.Group()};
  base.add(neckOnly.fixed);yaw.add(neckOnly.spin);nod.add(neckOnly.cross);bank.add(neckOnly.coupler);
  function attach(parent,name,offset=v0){
    const m=members.get(name);if(!m)throw Error('Missing linkage '+name);
    parent.add(m);m.position.sub(offset);
  }
  for(const name of metadata.base)attach(neckOnly.fixed,name,new T.Vector3());
  for(const name of metadata.rotor)attach(neckOnly.spin,name);
  for(const name of metadata.pitch)attach(neckOnly.cross,name);
  for(const name of metadata.head)attach(neckOnly.coupler,name);
  const head=new T.Group();bank.add(head);head.position.copy(v0).multiplyScalar(-1);
  for(const layer of headLayers)head.add(layer);
  const rods=[];
  for(const s of [-1,1]){
    const side=s===1?'L':'R';
    const arm=new T.Group();neckOnly.spin.add(arm);
    arm.position.set(s*.070,-.029,-.053);
    const offset=v0.clone().add(arm.position);
    attach(arm,'nx_arm_'+side,offset);attach(arm,'nx_ballLo_'+side,offset);
    attach(neckOnly.coupler,'nx_ballHi_'+side);
    const rod=new T.Group();neckOnly.spin.add(rod);
    attach(rod,'nx_rod_'+side,new T.Vector3(s*.045,-.003,-.053));
    rods.push({arm,rod,s});
  }
  function show(visible){for(const part of Object.values(neckOnly))part.visible=visible;}
  function update(c){
    const [turn,pitch,roll]=orientation(c);
    yaw.rotation.z=turn*rad;nod.rotation.x=pitch*rad;bank.rotation.y=roll*rad;
    for(const {arm,rod,s} of rods){
      const {theta,top,bottom}=crank(s,pitch,roll);
      arm.rotation.y=s*theta*rad;rod.position.fromArray(bottom).multiplyScalar(.001);
      rod.quaternion.setFromUnitVectors(vert,new T.Vector3(...top).sub(new T.Vector3(...bottom)).normalize());
    }
  }
  return {head,bank,nod,yaw,show,update};
}
