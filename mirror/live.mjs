import {Capture} from './capture.mjs';
import {Mapping,steps,Check} from './mapping.mjs';
import {$,all,icon,time,mark,pressed,showRange,toast,notice,status,meterBoard,CameraView,plotTake} from './display.mjs';
import {neutral,safeChannels,seriesAt,parseMotion,csv} from '../kinematics.mjs';

const video=$('feed'),view=new CameraView(),model=new Mapping();
import {demoFrames,paintDemo} from './demo.mjs';
const load=async (file)=>{
  const r=await fetch('./assets/'+file);
  if(!r.ok)throw Error('Missing '+file);
  return r.json();
};
const stageSurface=$('renderHost'),workspace=$('workspace');
let layout,demo,rig,summary,diagram=false,mode='boot',epoch=0,track=null,stream=null,fileURL=null;
let sourceName='',waitingFor='',calibrated=false,wasHidden=0;
let pose=neutral(),fitTimer=0,dirty=true,until=0,lastUpdate=0,prevHUD=0,seenFrame=-1;
let lastSent=0,samples=[],isValid=false,looping=true,mirror=false,recording=null,takes=[],activeTake=null;
let takeMS=0,playingTake=false,takeNumber=0,check=null,runAfterStart=false;
let loadingTimer=0,hiddenTimer=0,framePending=0,checkIndex=-1,lastPoseTime=0;
let sluggish=0,resumeFile=false;
const setText=(el,value)=>{if(el.textContent!==value)el.textContent=value};
const sourceActive=()=>mode==='camera'||mode==='file';
const virtual=()=>mode==='take'||mode==='demo';
const playerOn=()=>virtual()?playingTake:mode==='file'&&!video.paused;
const ms=()=>virtual()?takeMS:Math.round(video.currentTime*1000)||0;
const maximum=()=>virtual()?activeTake?.frames.at(-1).ms||0:Math.max(0,Number.isFinite(video.duration)?Math.round(1000*video.duration):0);
const stopTracks=s=>s?.getTracks().forEach(t=>{t.onended=null;t.stop()});
function state(){
  const cam=mode==='camera',pending=mode==='waiting',src=cam||pending&&waitingFor==='camera',rec=!!recording;
  const kind=rec?'rec':cam?'live':pending?'wait':'sample';
  const title=rec?'Recording':cam?'Live':mode==='file'?'Video':mode==='take'?'Replay':pending?'Starting…':'Demo';
  $('state').dataset.status=kind;setText($('stateText'),title);
  workspace.dataset.source=mode;document.documentElement.dataset.source=mode;
  $('player').hidden=src;$('cameraTools').hidden=!src;
  $('sample').hidden=mode==='demo'||pending;
  $('file').disabled=pending;
  $('start').disabled=pending&&!src;
  $('start').classList.toggle('stop',src);
  $('start').innerHTML=icon(src?'stop':'cam')+'<span>'+(pending&&src?'Cancel':src?'Stop camera':'Start camera')+'</span>';
  $('record').hidden=mode==='take'||pending;
  $('record').classList.toggle('active',rec);$('record').disabled=!!check||(!isValid&&mode==='camera'&&!rec);
  $('record').setAttribute('aria-label',rec?'Stop recording':'Record motion');
  $('record').title=rec?'Stop recording':'Record motion values only';
  if(!rec)setText($('record').querySelector('span'),'Record motion');
  $('test').disabled=pending||rec;
  $('centre').disabled=!isValid||rec||pending||!!check;
  $('centre').querySelector('span').textContent=calibrated?'Recenter':'Set neutral';
  $('device').disabled=rec||pending;
  $('points').hidden=mode==='take';
  $('label').innerHTML=icon(src?'cam':mode==='take'?'takes':'video')+'<span>'+(src?'Camera':mode==='take'?'Motion take':mode==='file'?'Video':'Demo')+'</span>';
  $('label').title=sourceName;
  $('gate').hidden=!pending;$('tracking').hidden=pending;
  $('wideStop').hidden=!src||!workspace.classList.contains('full');
  $('hintText').textContent=cam?'Face forward to set neutral · Record saves motion only':mode==='take'?'Replaying motion values · No camera footage was saved':'Drag the robot to rotate · Scroll to zoom';
  $('follow').disabled=$('followOption').disabled=!!check;
  controls();
}
function controls(){
  const on=playerOn();
  mark($('play'),on?'pause':'play',on?'Pause':'Play');
  $('play').disabled=mode==='waiting';
  const t=ms(),dur=maximum();
  $('seek').max=Math.max(1,dur);$('seek').value=t;$('seek').disabled=!dur;
  showRange($('seek'));
  setText($('clock'),time(t));setText($('duration'),time(dur));
  pressed($('loop'),looping);
}
function mirrorBoth(value){
  mirror=!!value;
  workspace.classList.toggle('mirrored',mirror);pressed($('flip'),mirror);
}
function gates(kind){
  $('gateTitle').textContent=kind==='camera'?'Connecting camera':'Opening video';
  $('gateText').textContent=kind==='camera'?'Allow camera access in your browser.':'Starting the local tracker…';
}
function clearSource(keepCheck=false){
  epoch++;resumeFile=false;clearTimeout(loadingTimer);clearTimeout(hiddenTimer);
  if(recording)finishRecording();
  if(!keepCheck)endCheck();
  if(track)track.close();track=null;
  stopTracks(stream);stream=null;
  video.pause();video.srcObject=null;video.removeAttribute('src');video.load();
  if(fileURL)URL.revokeObjectURL(fileURL);fileURL=null;
  view.reset();view.resize();
  view.ctx.fillStyle='#eae6eb';view.ctx.fillRect(0,0,view.canvas.width,view.canvas.height);
  samples=[];pose=neutral();model.reset();calibrated=false;framePending=0;
  sluggish=0;rig?.economy(false);
  isValid=false;lastSent=lastPoseTime=0;seenFrame=-1;takeMS=0;playingTake=false;activeTake=null;
  dirty=true;sourceName='';waitingFor='';
  $('speed').value='1';video.playbackRate=1;video.muted=true;video.loop=looping;
  notice();
  return epoch;
}
async function demoMode(autoplay=true){
  runAfterStart=false;
  clearSource();
  mode='demo';$('start').disabled=false;
  sourceName='Scripted movements on a synthetic 3D surface';
  activeTake={frames:demo};playingTake=autoplay;
  mirrorBoth(false);isValid=true;pose=demo[0].c;state();status('Simulated','ok');
}
function explain(err,kind){
  if(err?.name==='NotAllowedError')return kind==='camera'?'Camera access was blocked. Allow Camera for this site in your browser, check camera permissions on your device, then start again.':'Press Play to start the selected video.';
  if(err?.name==='NotFoundError'||err?.name==='OverconstrainedError')return 'No matching camera was found. Reconnect it or select another camera, then try again.';
  if(err?.name==='NotReadableError'||err?.name==='AbortError')return 'Could not read the camera. Close other apps or tabs using it and try again.';
  if(err?.message==='unsupported')return 'Use this page over HTTPS or start the local preview with serve.py. Allow camera access in your browser.';
  if(err?.message==='tracker')return 'The tracker could not start. Check your connection or offline model, then try a browser with graphics acceleration.';
  if(kind==='camera')return 'The webcam could not start. Reconnect it or check your browser’s camera and graphics settings.';
  return 'The browser could not open that video. Try an H.264 MP4, or select another file.';
}
function failure(text){
  void demoMode(false);notice(text);status('Simulated','ok');
}
async function devices(){
  if(mode!=='camera'||!navigator.mediaDevices?.enumerateDevices)return;
  const id=epoch;
  try{
    const cams=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
    if(id!==epoch)return;
    const current=stream?.getVideoTracks()[0],active=current?.getSettings?.().deviceId;
    const options=cams.map((d,i)=>new Option(d.label||'Camera '+(i+1),d.deviceId));
    if(!options.length)options.push(new Option(current?.label||'Default camera',''));
    $('device').replaceChildren(...options);
    if(cams.some(c=>c.deviceId===active))$('device').value=active;
    $('device').title=$('device').selectedOptions[0]?.textContent||'Camera';
  }catch{}
}
async function openMedia(kind,file=null,device=''){
  const id=clearSource();
  mode='waiting';waitingFor=kind;state();gates(kind);
  mirrorBoth(kind==='camera'&&$('selfie').checked);
  const cam=kind==='camera';
  try{
    if(cam){
      if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('unsupported');
      const capture=await navigator.mediaDevices.getUserMedia({audio:false,video:{
        width:{ideal:960},height:{ideal:720},frameRate:{ideal:30,max:60},
        ...(device?{deviceId:{exact:device}}:{facingMode:'user'})
      }});
      if(epoch!==id||document.hidden){
        stopTracks(capture);
        if(id===epoch)failure('The camera was released while the page was hidden. Click Start camera to try again.');
        return;
      }
      stream=capture;
      const hardware=stream.getVideoTracks()[0];
      hardware.onended=()=>{if(epoch===id)failure('The webcam disconnected. Reconnect it and start the camera again.')};
      sourceName=hardware.label||'Webcam';
      video.srcObject=stream;
      $('gateText').textContent='Starting face tracking on this device…';
    }else{
      sourceName=file.name;video.src=fileURL=URL.createObjectURL(file);video.loop=looping;
    }
    const local=track=new Capture();
    loadingTimer=setTimeout(()=>{if(epoch===id&&mode==='waiting')failure('Input timed out. Check your camera or video and start again.')},31000);
    // Decode the opening frame while the tracker loads, then start from that pose.
    const ready=video.play().then(()=>{
      if(!cam&&epoch===id){video.pause();video.currentTime=0;resumeFile=true;}
    });
    await Promise.all([local.start().catch(()=>{throw Error('tracker')}),ready]);
    if(epoch!==id)return;
    clearTimeout(loadingTimer);
    mode=kind;waitingFor='';seenFrame=-1;state();status('Looking for a face');
    if(cam)void devices();
    if(runAfterStart){runAfterStart=false;beginCheck();}
  }catch(e){
    if(epoch===id)failure(explain(e,kind));
  }
}
function trackFrame(now){
  if(!track||track.busy||video.readyState<2||video.seeking||document.hidden||now-lastSent<29||video.currentTime===seenFrame)return;
  const id=epoch,token=++framePending;
  const stamp=seenFrame=video.currentTime;
  lastSent=now;
  track.infer(video,now).then(out=>{
    if(!out||id!==epoch||token!==framePending||!sourceActive())return;
    if(mode==='file'&&Math.abs(video.currentTime-stamp)>.68&&!video.paused){seenFrame=-1;return}
    const t=performance.now(),before=isValid;
    isValid=model.input(out,t);
    view.update(isValid?out.xy:null);dirty=true;
    samples.push(t);samples=samples.filter(s=>t-s<1000);lastPoseTime=t;
    if(isValid){
      status(out.span<.11?'Move closer':'Face tracked','ok',samples.length>2?samples.length:0);
      if(video.paused&&mode==='file')pose=model.target.slice();
    }else status('No face in view','fail');
    if(mode==='file'&&resumeFile){
      resumeFile=false;
      void video.play().catch(()=>{if(id===epoch)notice('Press Play to start the video.')});
    }
    if(before!==isValid)state();
    if(check)advance(t,isValid);
    // Pick up the newest frame as soon as the worker finishes. Direct inference
    // stays on the display clock so it cannot starve input and drawing.
    if(mode==='camera'&&track?.method==='worker')trackFrame(performance.now());
  }).catch(()=>{if(id===epoch)failure(explain(Error('tracker'),mode))});
}
function togglePlay(){
  resumeFile=false;
  if(mode==='camera'||mode==='waiting')return;
  if(virtual()){
    if(playingTake&&recording)finishRecording();
    if(takeMS>=maximum())takeMS=0;
    playingTake=!playingTake;
  }else if(video.paused){
    if(video.ended)video.currentTime=0;
    void video.play().catch(()=>{});
  }else{
    video.pause();
    if(recording)finishRecording();
  }
  controls();dirty=true;
}
function seek(t){
  resumeFile=false;
  if(virtual()){if(recording)finishRecording();takeMS=t;}
  else if(mode==='file'){
    if(recording)finishRecording();
    video.currentTime=Math.max(0,t/1000);
    if(mode==='file'){seenFrame=-1;framePending++;view.update(null);}
  }
  controls();dirty=true;
}
function rigLayer(name){
  if(!rig)return;
  rig.setMode(name);pressed($('zoom'),false);
  all('[data-layer]').forEach(el=>pressed(el,el.dataset.layer===name));
  dirty=true;until=performance.now()+500;
}
function expanded(value){
  workspace.classList.toggle('full',value);pressed($('wide'),value);
  $('wide').title=value?'Return to studio':'Expand comparison';
  $('wide').setAttribute('aria-label',$('wide').title);
  $('wideStop').hidden=!value||mode!=='camera';if(value)window.scrollTo(0,0);
  dirty=true;
}
function savePose(stamp,ok,c){
  if(!recording)return;
  const t=Math.min(120000,Math.max(0,Math.round(stamp-recording.start)));
  if(!recording.frames.length||t>recording.frames.at(-1).ms+13){
    recording.frames.push({ms:recording.frames.length?t:0,ok:ok?1:0,c:ok?c.slice():neutral()});
  }
  if(t>=120000)finishRecording();
}
function addTake(name,frames){
  const item={name,frames};takes.unshift(item);$('count').hidden=false;setText($('count'),takes.length);
  return item;
}
function finishRecording(){
  const rec=recording;if(!rec)return;
  recording=null;
  if(rec.frames.length<2||rec.frames.at(-1).ms<220||rec.frames.every(f=>!f.ok)){
    toast('No usable take yet. Record a little longer with your face in view.');
  }else{
    addTake('Take '+String(++takeNumber).padStart(2,'0')+' · '+rec.name,rec.frames);
    toast('Take saved in this tab. Open Takes to replay or export.');
  }
  state();
}
function toggleRecord(){
  if(recording){finishRecording();return;}
  if(mode==='waiting'||mode==='take'||check)return;
  if(mode==='camera'&&!isValid){toast('Face the camera before recording.');return;}
  if(!playerOn()&&mode!=='camera')togglePlay();
  const start=performance.now();
  recording={start,frames:[],name:mode==='camera'?'Camera':mode==='file'?'Video':'Demo'};
  savePose(start,isValid,pose);state();
}
function showTake(item){
  if($('library').open)$('library').close();
  clearSource();mode='take';activeTake=item;takeMS=0;playingTake=true;
  isValid=true;mirrorBoth(false);sourceName=item.name;state();status('Motion only','ok');
}
function saveCSV(t){
  const blob=new Blob([csv(t.frames,layout)],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.download=t.name.replace(/\.csv$/i,'').replace(/[^\w.-]+/g,'_').slice(0,76)+'.csv';
  a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
function drawLibrary(){
  const list=$('takeList');list.replaceChildren();
  if(!takes.length)list.innerHTML='<p>Choose Record motion to save your first take, or open a motion CSV.</p>';
  for(const t of takes){
    const row=document.createElement('div');row.className='entry';
    row.innerHTML='<div><b></b><small></small></div><div class="takeButtons"></div>';
    row.querySelector('b').textContent=t.name;
    row.querySelector('small').textContent=(t.frames.at(-1).ms/1000).toFixed(1)+' s · '+t.frames.length+' frames';
    for(const [i,label,fn] of [
      ['play','Replay',()=>showTake(t)],
      ['save','Export CSV',()=>saveCSV(t)],
      ['trash','Remove',b=>{
        if(!b.dataset.confirm){
          b.dataset.confirm='1';mark(b,'check','Confirm removal');b.style.background='#ffe8ec';
          setTimeout(()=>{b.dataset.confirm='';mark(b,'trash','Remove');b.style.background=''},2800);
          return;
        }
        takes=takes.filter(x=>x!==t);setText($('count'),takes.length);$('count').hidden=!takes.length;
        if(t===activeTake)void demoMode(false);
        drawLibrary();
      }]
    ]){
      const b=document.createElement('button');b.className='icon'+(i==='trash'?' remove':'');
      mark(b,i,label);b.onclick=()=>fn(b);row.querySelector('.takeButtons').append(b);
    }
    list.append(row);
  }
}
function testInfo(){
  $('runTest').textContent=mode==='camera'?'Start test':'Start camera & test';
  $('testCopy').textContent='Face the camera and follow '+(model.follow?'seven':'five')+' short prompts. Relax between movements. '+(model.follow?'':'Turn on Follow to include turn and nod.');
  $('testInfo').showModal();
}
function endCheck(){
  if(!check)return;
  check=null;checkIndex=-1;
  $('check').hidden=true;document.querySelector('.metrics').hidden=false;
  $('check').classList.remove('finished');$('results').hidden=true;
  $('stepProgress').hidden=$('stepTip').hidden=false;
  $('record').disabled=false;
  state();
}
function beginCheck(){
  check=new Check(model.follow?7:5);checkIndex=-1;
  document.querySelector('.metrics').hidden=true;$('check').hidden=false;
  state();advance(performance.now(),false);
}
function advance(now,ok){
  if(!check)return;
  const c=check;
  if(!c.done)c.feed(now,model.target,ok);
  if(checkIndex!==c.index){
    $('checkProgress').innerHTML=Array.from({length:c.count},(_,i)=>'<i class="'+(i<c.index?(c.results[i].pass?'passed':'skipped'):i===c.index?'current':'')+'"></i>').join('');
    checkIndex=c.index;
    if(c.done){
      const n=c.results.filter(r=>r.pass).length;
      $('check').classList.add('finished');$('skip').textContent='Back to mirror';$('stepProgress').hidden=$('stepTip').hidden=true;
      setText($('checkNumber'),'Test finished');
      $('checkIcon').innerHTML=icon('check');setText($('checkName'),n+' of '+c.count+' detected');
      setText($('checkHelp'),'These are camera signals only.');
      $('results').hidden=false;
      $('results').innerHTML=c.results.map(p=>'<div class="'+(p.pass?'hit':'')+'">'+icon(p.pass?'check':'next')+'<span>'+p.name+'</span><b>'+(p.pass?'Detected':'Skipped')+'</b></div>').join('');
      return;
    }
    const [name,hint]=c.current;
    setText($('checkName'),name);setText($('checkHelp'),hint);
    setText($('checkNumber'),'Step '+(c.index+1)+' of '+c.count);
    $('checkIcon').innerHTML=icon(['smile','jaw','lips','eye','brow','turn','nod'][c.index]);
    $('skip').innerHTML='Skip movement '+icon('next');
  }
  if(c.done)return;
  $('stepProgress').firstElementChild.style.width=(100*c.progress)+'%';
  setText($('stepTip'),!ok?'Face the camera to continue.':!c.armed?'Return to rest first.':c.progress>=1?'Hold for a moment…':'Ready when you are.');
}
function resetSettings(){
  for(const key of ['selfie','nodes','frameFace','followOption','follow'])$(key).checked=true;
  $('strength').value=100;$('smooth').value=2;
  options();
}
function options(){
  model.follow=$('follow').checked=$('followOption').checked;
  if(!model.follow){model.target.fill(.5,32);pose=pose.slice();pose.fill(.5,32)}
  model.expression=Number($('strength').value)/100;
  const s=Number($('smooth').value);
  model.smoothing=[.28,.6,1,1.55,2.35][s];
  $('smoothText').textContent=['Minimal','Light','Normal','Soft','Extra soft'][s];
  $('strengthText').textContent=$('strength').value+'%';
  showRange($('strength'));showRange($('smooth'));
  view.points=$('nodes').checked;view.follow=$('frameFace').checked;
  pressed($('points'),view.points);
  if(mode==='camera')mirrorBoth($('selfie').checked);
  view.redraw=dirty=true;
}

function events(){
  $('start').onclick=()=>{
    if(mode==='camera'||mode==='waiting')void demoMode(false);
    else void openMedia('camera');
  };
  const quick=document.createElement('button');quick.id='wideStop';quick.innerHTML=icon('stop');quick.title='Stop camera';quick.setAttribute('aria-label','Stop camera');
  quick.hidden=true;quick.onclick=()=>{expanded(false);void demoMode(false)};
  $('cameraTools').prepend(quick);
  $('sample').onclick=()=>void demoMode();
  $('noticeClose').onclick=()=>notice();
  $('gateCancel').onclick=()=>void demoMode(false);
  $('device').onchange=()=>void openMedia('camera',null,$('device').value);
  navigator.mediaDevices?.addEventListener?.('devicechange',devices);
  $('file').onclick=()=>$('videoFile').click();
  $('videoFile').onchange=()=>{
    const f=$('videoFile').files[0];$('videoFile').value='';
    if(f)void openMedia('file',f);
  };
  $('play').onclick=togglePlay;
  $('seek').oninput=()=>seek(Number($('seek').value));
  $('loop').onclick=()=>{looping=!looping;video.loop=looping;controls()};
  $('speed').onchange=()=>{if(!virtual())video.playbackRate=Number($('speed').value)};
  $('centre').onclick=()=>{
    const msg=model.centre(performance.now());
    if(!msg){calibrated=true;pose=neutral();dirty=true;state();}
    toast(msg||'Neutral pose set. Try a smile or a blink.');
  };
  $('flip').onclick=()=>{mirrorBoth(!mirror);if(mode==='camera')$('selfie').checked=mirror};
  $('points').onclick=()=>{$('nodes').checked=!$('nodes').checked;options()};
  $('follow').onchange=()=>{$('followOption').checked=$('follow').checked;options()};
  $('test').onclick=testInfo;
  $('runTest').onclick=()=>{
    $('testInfo').close();
    if(mode==='camera')beginCheck();
    else{runAfterStart=true;void openMedia('camera')}
  };
  $('quitTest').onclick=endCheck;
  $('skip').onclick=()=>{
    if(!check)return;
    if(check.done){endCheck();return;}
    check.finish(performance.now(),false);advance(performance.now(),false);
  };
  $('record').onclick=toggleRecord;
  $('takes').onclick=()=>{if(recording)finishRecording();drawLibrary();$('library').showModal()};
  $('import').onclick=()=>$('importFile').click();
  $('importFile').onchange=async()=>{
    const f=$('importFile').files[0];$('importFile').value='';if(!f)return;
    try{
      if(f.size>8000000)throw Error('Large file');
      const frames=parseMotion(await f.text(),layout);
      if(frames.length<2||frames.at(-1).ms<1)throw Error('Empty');
      addTake(f.name,frames);drawLibrary();
    }catch{
      const m=document.createElement('p');m.textContent='Open a 35-channel motion CSV with at least two frames.';
      drawLibrary();$('takeList').prepend(m);
    }
  };
  for(const [b,id]of [['channels','allValues'],['settings','prefs'],['help','docs'],['onPhone','phoneHelp']])$(b).onclick=()=>$(id).showModal();
  for(const b of all('.dismiss'))b.onclick=()=>b.closest('dialog').close();
  for(const d of all('dialog'))d.onclick=e=>{
    if(e.target!==d)return;
    const r=d.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();
  };
  for(const key of ['nodes','strength','smooth','frameFace','selfie','followOption'])$(key).oninput=options;
  $('defaults').onclick=resetSettings;
  $('wide').onclick=()=>expanded(!workspace.classList.contains('full'));
  $('zoom').onclick=()=>{
    const on=$('zoom').getAttribute('aria-pressed')!=='true';pressed($('zoom'),on);
    if(rig)rig.fit(on?'detail':rig.mode);
  };
  $('reset').onclick=()=>{rig?.fit();pressed($('zoom'),false)};
  for(const b of all('[data-layer]'))b.onclick=()=>rigLayer(b.dataset.layer);
  for(const k of ['pointermove','wheel','pointerdown','pointerup'])stageSurface.addEventListener(k,()=>until=performance.now()+700,{passive:true});
  for(const event of ['pause','play','loadedmetadata','loadeddata','durationchange','seeked','ended']){
    video.addEventListener(event,()=>{
      if(mode==='boot')return;
      if(event==='seeked'||event==='loadeddata'){seenFrame=-1;view.redraw=true;}
      if(event==='ended'&&recording)finishRecording();
      controls();dirty=true;
    });
  }
  video.addEventListener('error',()=>{
    if(mode==='file'&&video.error)failure(explain(video.error,'file'));
  });
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Escape'&&workspace.classList.contains('full')){expanded(false);return}
    if(e.target.matches('button,select,input,textarea,a'))return;
    if(e.code==='Space'&&mode!=='camera'){e.preventDefault();togglePlay()}
  });
  document.addEventListener('visibilitychange',()=>{
    clearTimeout(hiddenTimer);
    if(document.hidden){
      wasHidden=performance.now();
      if(recording)finishRecording();
      if(mode==='camera'||mode==='waiting'){
        hiddenTimer=setTimeout(()=>{if(document.hidden)void demoMode(false)},15000);
      }
      if(mode==='file'){resumeFile=false;video.pause();}
    }else{
      if(wasHidden&&performance.now()-wasHidden>15000&&(mode==='camera'||mode==='waiting'))void demoMode(false);
      wasHidden=0;dirty=true;seenFrame=-1;lastUpdate=performance.now();
    }
  });
  window.addEventListener('pagehide',()=>{clearSource();mode='boot'});
  window.addEventListener('pageshow',e=>{if(e.persisted&&mode==='boot')void demoMode(false)});
  new ResizeObserver(()=>{
    view.resize();dirty=true;
    clearTimeout(fitTimer);
    fitTimer=setTimeout(()=>{if(rig)rig.fit($('zoom').getAttribute('aria-pressed')==='true'?'detail':rig.mode)},100);
  }).observe($('leftPanel'));
}
function update(t){
  requestAnimationFrame(update);
  if(document.hidden)return;
  const dt=Math.max(.001,Math.min(.12,(t-(lastUpdate||t-16))/1000));lastUpdate=t;
  const active=playerOn(),take=mode==='take',sample=mode==='demo';
  if(sample||take){
    if(playingTake){
      takeMS+=Math.max(0,t-(lastPoseTime||t))*Number($('speed').value);
      if(takeMS>=maximum()){
        if(looping)takeMS%=maximum();else{takeMS=maximum();playingTake=false;dirty=true}
      }
    }
    lastPoseTime=t;
    pose=seriesAt(activeTake.frames,takeMS);
    if(sample&&recording){
      savePose(t,true,pose);
      if(!playingTake)finishRecording();
    }
  }else if(sourceActive()){
    trackFrame(t);
    if(!video.paused){
      if(isValid&&t-lastPoseTime>540){
        model.input(null,t);isValid=false;view.update(null);
        status('Tracking paused','fail');state();
      }
      pose=model.smooth(pose,t,dt);
      if(recording&&t-recording.start-(recording.frames.at(-1)?.ms||0)>=30)savePose(t,isValid,pose);
    }
  }
  if(!model.follow){pose=pose.slice();pose.fill(.5,32);}
  if(sourceActive())view.paint(video);
  if(dirty||t-prevHUD>52){
    prevHUD=t;summary(pose);
    if(mode!=='camera')controls();
    if(recording){
      setText($('record').querySelector('span'),'Stop '+time(Math.max(0,t-recording.start)));
      if(t-recording.start>120000)finishRecording();
    }
  }
  if(sourceActive()&&rig&&dt>.06){if(++sluggish===7)rig.economy(true);}
  if(dirty||active||mode==='camera'||t<until){
    if(take)plotTake(view.canvas,pose);
    if(rig){rig.apply(pose);rig.render()}
    if(sample){if(rig)paintDemo(view.canvas,pose,rig.skin,view.points);else plotTake(view.canvas,pose);}
    if(diagram)plotTake(diagram,pose);
    dirty=false;
  }
}
function fallback(){
  if(diagram)return;
  rig=null;diagram=document.createElement('canvas');stageSurface.replaceChildren(diagram);
  $('loading').hidden=true;$('layers').hidden=true;$('zoom').hidden=$('reset').hidden=true;
  $('robotLabel').textContent='Motion diagram';
  notice('3D graphics are unavailable. A motion diagram is shown. For the full robot, enable graphics acceleration in Chrome or Edge and restart.');
  new ResizeObserver(()=>{diagram.width=diagram.clientWidth*1.5;diagram.height=diagram.clientHeight*1.5;dirty=true}).observe(stageSurface);
  document.documentElement.dataset.ready='diagram';dirty=true;
}
async function setup(){
  $('file').setAttribute('aria-label','Open video');$('start').disabled=true;$('file').disabled=true;
  layout=await load('layout.json');demo=demoFrames();
  summary=meterBoard(layout);events();view.resize();options();
  void demoMode(false);
  requestAnimationFrame(update);
  try{
    const {stage}=await import('../stage.mjs');
    rig=await stage(stageSurface,layout);
    rig.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback()},{once:true});
    dirty=true;
    document.documentElement.dataset.ready='yes';
    $('loading').hidden=true;
  }catch(e){console.warn('Preview unavailable',String(e).slice(0,180));fallback()}
  if(mode==='demo'&&!document.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.querySelector('dialog[open]')){
    playingTake=true;controls();
  }
}
setup().catch(e=>{notice('The model could not load. Refresh this page or launch the preview with serve.py.');console.warn(String(e))});
