// Classic worker permits the local MediaPipe WASM loader to use importScripts.
let engine,frame;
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
    const w=bitmap.width,h=bitmap.height;
    const scale=Math.min(1,768/Math.max(w,h));
    const width=Math.round(w*scale),height=Math.round(h*scale);
    if(!frame||frame.width!==width||frame.height!==height)frame=new OffscreenCanvas(width,height);
    const ctx=frame.getContext('2d',{alpha:false,willReadFrequently:true});
    ctx.drawImage(bitmap,0,0,width,height);
    const sample=engine.read(frame,stamp);
    self.postMessage({kind:'pose',id,sample},sample.xy?[sample.xy.buffer]:[]);
  }catch(error){
    self.postMessage({kind:'failure',id,message:String(error.message).slice(0,160)});
  }finally{bitmap?.close()}
};
