const sat=x=>Math.min(1,Math.max(0,x));
const span=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
export function skinWeights(ch,out=new Array(36)){
  for(let j=0;j<32;j++)out[j]=ch[j];
  const gather=sat(.28*(ch[2]+ch[10])+.22*(ch[20]+ch[28]));
  const press=.5*(ch[21]+ch[29]);
  out[32]=(1-.82*press)*sat(1-ch[0]*4);
  out[33]=gather;
  out[34]=gather*ch[0];
  out[35]=1-sat(.49*(ch[3]+ch[11]));
  return out;
}
