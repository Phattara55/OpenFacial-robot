// Classic worker permits the local MediaPipe WASM loader to use importScripts.
let engine;
self.onmessage=async({data})=>{
  const {bitmap,stamp,id,kind}=data;
  try{
    if(kind==='start'){
      const {detector}=await import('./detector.mjs');
      engine=await detector(data.offline);
      self.postMessage({kind:'ready'});
      return;
    }
    if(kind==='close'){engine?.close();self.close();return}
    // The sender already resized this frame and transferred its ownership.
    const sample=engine.read(bitmap,stamp);
    self.postMessage({kind:'pose',id,sample},sample.xy?[sample.xy.buffer]:[]);
  }catch(error){
    self.postMessage({kind:'failure',id,message:String(error.message).slice(0,160)});
  }finally{bitmap?.close()}
};
