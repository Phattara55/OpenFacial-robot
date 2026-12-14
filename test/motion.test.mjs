import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {neutral, safeChannels, csv, parseMotion, seriesAt, solve} from '../kinematics.mjs';
import {orientation,setNeck,neckDrive,crank} from '../neck.mjs';
import {Mapping, Check, steps} from '../mirror/mapping.mjs';
import {demoFrames} from '../mirror/demo.mjs';
import {Capture} from '../mirror/capture.mjs';
const asset=name=>readFileSync(new URL('../assets/'+name,import.meta.url));
const layout=JSON.parse(asset('layout.json'));
const frames=demoFrames();
const rest=neutral();
const same=(a,b)=>a.forEach((x,i)=>assert.ok(Math.abs(x-b[i])<1e-5));
test('layout and tissue data match the 35 motion values',()=>{
  assert.equal(layout.length,32);
  const meta=JSON.parse(asset('tissue.json'));
  assert.equal(meta.drivers.length,32);
  assert.equal(asset('tissue.bin').length,meta.grid.reduce((a,b)=>a*b));
  assert.equal(layout.filter((d,i)=>i!==d.id).length,0);
  assert.equal(rest.length,35);
  same(orientation(rest),[0,0,0]);
  same(solve(null),rest);
  same(safeChannels(Array(35).fill(NaN)),rest);
});
test('all demo poses are bounded and the final pose closes the loop',()=>{
  same(frames[0].c,frames.at(-1).c);
  for(const {c} of frames){
    assert.equal(c.length,35);assert.ok(c.every(v=>v>=0&&v<=1));
    assert.ok(neckDrive(c).every(v=>v>=0&&v<=1));
    for(const i of [0,8]){
      assert.ok(!(c[i+2]&&c[i+3]));
      assert.ok(!(c[i+3]&&c[i+18]));
      assert.ok(!(c[i+6]&&c[i+22]));
    }
  }
  assert.ok(seriesAt(frames,3800)[0]>.8);
  assert.ok(seriesAt(frames,5500)[2]>.7);
  assert.ok(seriesAt(frames,2110)[13]>.9);
});
test('CSV roundtrip preserves normalized motion, with no additional fields',()=>{
  const file=csv(frames,layout);
  assert.equal(file.split('\r\n')[0].split(',').length,37);
  const parsed=parseMotion(file,layout);
  assert.equal(parsed.length,frames.length);
  parsed.forEach((frame,i)=>same(frame.c,frames[i].c));
  const [header,first,second]=file.split('\r\n');
  for(const rows of [[first,first],[second,first],[first+',1'],[first.replace(/^0/,'=1')],[first.replace(',1,',',2,')],[first.replace(/,\d\.\d+$/,',1.01')]]){
    assert.throws(()=>parseMotion([header,...rows].join('\n'),layout));
  }
});
test('center, track, disable follow, and release after face loss',()=>{
  const model=new Mapping();
  const input={ok:1,scores:{ok:1,yaw:8,pitch:2,roll:3,lipGap:0,lipSpan:.52}};
  assert.notEqual(model.centre(1),'');
  for(let t=10;t<=410;t+=100)assert.equal(model.input(input,t),true);
  assert.equal(model.centre(420),'');
  model.input({ok:1,scores:{...input.scores,yaw:24,roll:6,jawOpen:.42,lipGap:.24}},550);
  assert.ok(orientation(model.target)[0]>10);
  assert.ok(model.target[0]>.78);
  const pose=model.target;
  model.follow=false;
  model.input(input,600);
  same(orientation(model.target),[0,0,0]);
  assert.equal(model.input({ok:0},720),false);
  same(model.smooth(pose,1300,.033),rest);
});
test('the checks require a resting signal followed by the requested action',()=>{
  const check=new Check();
  let t=100;
  for(let i=0;i<steps.length;i++){
    const c=neutral();
    for(const j of [[3,11],[0],[2,10],[5,13],[6,14],[32],[33]][i])c[j]=1;
    check.feed(t,c,true);check.feed(t+210,c,true);assert.equal(check.index,i);
    check.feed(t+220,rest,true);check.feed(t+350,rest,true);
    check.feed(t+440,c,true);check.feed(t+580,c,true);
    assert.equal(check.index,i+1);t+=1100;
  }
  assert.ok(check.done&&check.results.every(v=>v.pass));
});
test('coupled neck linkage retains the specified distance at every limit',()=>{
  for(const pitch of [-14,0,14])for(const roll of [-13,0,13])for(const s of [-1,1]){
    const {top,bottom}=crank(s,pitch,roll);
    assert.ok(Math.abs(Math.hypot(...top.map((n,i)=>n-bottom[i]))-87)<.001);
  }
  same(orientation(setNeck(neutral(),[70,30,-20])),[30,14,-13]);
});
test('capture uses a larger input to reacquire faces and avoids size oscillation',()=>{
  const camera=new Capture();
  assert.equal(camera.maxSide,704);
  const sample={ok:1,span:.21};
  assert.strictEqual(camera.sample(sample),sample);
  assert.equal(camera.maxSide,448);
  camera.sample({ok:1,span:.145});
  assert.equal(camera.maxSide,448);
  camera.sample({ok:1,span:.09});
  assert.equal(camera.maxSide,704);
  camera.sample(sample);
  camera.sample({ok:0});
  assert.equal(camera.maxSide,704);
  camera.close();
  assert.equal(camera.closed,true);
});
test('neutral calibration rejects a sustained open mouth or a moving head',()=>{
  const model=new Mapping();
  const face=(yaw,lipGap)=>({ok:1,scores:{ok:1,yaw,pitch:0,roll:0,lipGap,lipSpan:.52}});
  for(let t=10;t<710;t+=100)model.input(face(0,.25),t);
  assert.match(model.centre(720),/Relax/);
  model.reset();
  for(let t=10;t<710;t+=100)model.input(face(t/20,0),t);
  assert.match(model.centre(720),/still/);
  model.reset();
  for(let t=10;t<710;t+=100)model.input(face(5,0),t);
  assert.equal(model.centre(720),'');
});
