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
  async infer(video,stamp){
    if(this.busy||this.closed||video.readyState<2)return;
    this.busy=true;
    try{
      if(this.worker){
        let bitmap;
        try{
          bitmap=await createImageBitmap(video);
          if(this.closed){bitmap.close();return}
          return await this.job({kind:'frame',id:++this.seq,bitmap,stamp},[bitmap]);
        }catch(e){
          bitmap?.close();
          if(this.closed)return;
          this.worker?.terminate();this.worker=null;
          await this.direct();
        }
      }
      if(!this.closed&&this.engine&&video.readyState>=2)return this.engine.read(video,stamp);
    }finally{this.busy=false}
  }
  close(){
    this.closed=true;this.fail?.(new Error('Camera closed'));
    this.worker?.terminate();this.engine?.close();this.worker=this.engine=null;
  }
}
