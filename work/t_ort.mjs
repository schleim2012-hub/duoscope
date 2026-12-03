import * as ort from 'onnxruntime-web';
ort.env.wasm.numThreads=4;
const s=await ort.InferenceSession.create('../www/models/depth-small-int8.onnx',{executionProviders:['wasm']});
console.log(s.inputNames,s.outputNames);
for(const S of [196,266,364]){const t=new ort.Tensor('float32',new Float32Array(3*S*S).fill(0.1),[1,3,S,S]);
let t0=Date.now();const r=await s.run({[s.inputNames[0]]:t});const o=r[s.outputNames[0]];console.log(S,o.dims,Date.now()-t0,'ms');}
