// Never queue camera frames. At most one bitmap belongs to the worker at a time.
export class Capture {
  busy=false;
  closed=false;
  seq=0;
  method='worker';
  async start(){
    if(typeof Worker!=='undefined'&&typeof createImageBitmap==='function'&&typeof OffscreenCanvas!=='undefined'){
      try{
        this.worker=new Worker(new URL('./worker.js',import.meta.url));
        this.worker.onmessage=({data})=>{
          if(data.kind==='failure')this.fail(new Error(data.message));
          else if(data.kind==='ready'||data.id===this.seq)this.ready(data.sample);
        };
        this.worker.onerror=e=>{e.preventDefault();this.fail(new Error(e.message))};
        await this.job({kind:'start',offline:new URL(location.href).searchParams.has('offline')},[],24000);
        return;
      }catch(e){
        this.worker?.terminate();
        this.worker=null;
        if(this.closed)return;
      }
    }
    await this.direct();
  }
  async direct(){
    this.method='direct';
    const {detector}=await import('./detector.mjs');
    if(this.closed)return;
    const local=await detector();
    if(this.closed)local.close();else this.engine=local;
  }
  job(data,list,timeout=3500){
    return new Promise((resolve,reject)=>{
      if(this.closed){reject(new Error('Input closed'));return;}
      const finish=f=>arg=>{clearTimeout(this.alarm);this.fail=this.ready=()=>{};f(arg)};
      this.ready=finish(resolve);this.fail=finish(reject);
      this.alarm=setTimeout(()=>this.fail(new Error('Detector timeout')),timeout);
      try{this.worker.postMessage(data,list)}catch(e){this.fail(e)}
    });
  }
  // Resize only the inference input. The displayed video keeps its original resolution.
  // Use a larger sample while finding a face or when it is far from the lens.
  maxSide=704;
  frameForAnalysis(video){
    const w=video.videoWidth,h=video.videoHeight;
    const scale=Math.min(1,this.maxSide/Math.max(w,h));
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    if(!this.buffer||this.buffer.width!==width||this.buffer.height!==height){
      const surface=typeof OffscreenCanvas==='function'?new OffscreenCanvas(width,height):document.createElement('canvas');
      surface.width=width;surface.height=height;
      this.context=surface.getContext('2d',{alpha:false});
      this.buffer=surface;
    }
    this.context.drawImage(video,0,0,width,height);
    return this.buffer;
  }
  sample(out){
    if(!out?.ok||out.span<.12)this.maxSide=704;
    else if(out.span>.17)this.maxSide=448;
    return out;
  }
  async infer(video,stamp){
    if(this.busy||this.closed||video.readyState<2)return;
    this.busy=true;
    try{
      if(this.worker){
        let bitmap;
        try{
          const input=this.frameForAnalysis(video);
          bitmap=input.transferToImageBitmap?input.transferToImageBitmap():await createImageBitmap(input);
          if(this.closed){bitmap.close();return}
          return this.sample(await this.job({kind:'frame',id:++this.seq,bitmap,stamp},[bitmap]));
        }catch(e){
          bitmap?.close();
          if(this.closed)return;
          this.worker?.terminate();this.worker=null;
          await this.direct();
        }
      }
      if(!this.closed&&this.engine&&video.readyState>=2){
        const image=Math.max(video.videoWidth,video.videoHeight)>this.maxSide?this.frameForAnalysis(video):video;
        return this.sample(this.engine.read(image,stamp));
      }
    }finally{this.busy=false}
  }
  close(){
    this.closed=true;this.fail?.(new Error('Camera closed'));
    this.worker?.terminate();this.engine?.close();this.worker=this.engine=null;
    this.context=this.buffer=null;
  }
}
