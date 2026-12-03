// KI-Tiefenschätzung (Depth Anything V2 Small, int8) im Hintergrund-Thread
'use strict';
importScripts('../lib/ort.wasm.min.js');
let session=null, ready=null;
const MEAN=[0.485,0.456,0.406], STD=[0.229,0.224,0.225];
async function init(threads){
  ort.env.wasm.wasmPaths=new URL('../lib/', self.location.href).href;
  ort.env.wasm.numThreads=threads;
  const buf=await (await fetch('../models/depth-small-int8.onnx')).arrayBuffer();
  session=await ort.InferenceSession.create(buf,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
}
self.onmessage=async e=>{
  const m=e.data;
  try{
    if(m.type==='init'){ ready=ready||init(m.threads||1); await ready; self.postMessage({type:'ready',id:m.id,threads:ort.env.wasm.numThreads}); return; }
    if(m.type==='run'){
      await ready;
      const {w,h,rgba}=m; const n=w*h; const f=new Float32Array(3*n);
      for(let i=0;i<n;i++){ f[i]=(rgba[i*4]/255-MEAN[0])/STD[0]; f[n+i]=(rgba[i*4+1]/255-MEAN[1])/STD[1]; f[2*n+i]=(rgba[i*4+2]/255-MEAN[2])/STD[2]; }
      const t0=performance.now();
      const out=await session.run({pixel_values:new ort.Tensor('float32',f,[1,3,h,w])});
      const d=out.predicted_depth.data; const ms=performance.now()-t0;
      // robuste Normierung (2%/98%-Perzentil)
      const sample=[]; const step=Math.max(1,Math.floor(n/4000)); for(let i=0;i<n;i+=step) sample.push(d[i]); sample.sort((a,b)=>a-b);
      const lo=sample[Math.floor(sample.length*0.02)], hi=sample[Math.floor(sample.length*0.98)];
      self.postMessage({type:'depth',id:m.id,w,h,depth:d,lo,hi,ms},[d.buffer]);
    }
  }catch(err){ self.postMessage({type:'error',id:m.id,msg:String(err&&err.message||err)}); }
};
