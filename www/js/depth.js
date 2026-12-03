// Tiefen-Dienst: Worker-Verwaltung, Vorverarbeitung, zeitliche Glättung
'use strict';
(function(){
class DepthService{
  constructor(){ this.worker=null; this.seq=1; this.wait=new Map(); this.readyP=null; this.lastMs=0; this.threads=1; }
  init(){
    if(this.readyP) return this.readyP;
    this.worker=new Worker('js/depth-worker.js');
    this.worker.onmessage=e=>{ const m=e.data; const cb=this.wait.get(m.id); if(cb){ this.wait.delete(m.id); m.type==='error'?cb.rej(new Error(m.msg)):cb.res(m); } };
    this.worker.onerror=e=>{ for(const [,cb] of this.wait) cb.rej(new Error(e.message||'Worker-Fehler')); this.wait.clear(); };
    const thr=self.crossOriginIsolated?Math.max(1,Math.min(4,(navigator.hardwareConcurrency||4)-2)):1;
    this.readyP=this.call({type:'init',threads:thr}).then(m=>{ this.threads=m.threads; return m; });
    return this.readyP;
  }
  call(msg,transfer){ const id=this.seq++; msg.id=id; return new Promise((res,rej)=>{ this.wait.set(id,{res,rej}); this.worker.postMessage(msg,transfer||[]); }); }
  // Bildquelle -> Eingabegröße (Vielfache von 14) bei gegebener Höhe
  dims(srcW,srcH,base){ const a=srcW/srcH; let h=base, w=Math.round(base*a/14)*14; if(w>base*2.4){ w=Math.round(base*2.4/14)*14; } return {w:Math.max(14,w),h:Math.max(14,Math.round(h/14)*14)}; }
  grab(src,srcW,srcH,base,crop){ // crop: {sx,sy,sw,sh} optional (z.B. linke Hälfte)
    const {w,h}=this.dims(crop?crop.sw:srcW,crop?crop.sh:srcH,base);
    const c=this.cv||(this.cv=document.createElement('canvas')); c.width=w; c.height=h;
    const g=this.g&&this.cv===c&&this.g.canvas===c?this.g:(this.g=c.getContext('2d',{willReadFrequently:true}));
    if(crop) g.drawImage(src,crop.sx,crop.sy,crop.sw,crop.sh,0,0,w,h); else g.drawImage(src,0,0,w,h);
    return {w,h,rgba:g.getImageData(0,0,w,h).data};
  }
  async estimate(src,srcW,srcH,base,crop){
    await this.init();
    const im=this.grab(src,srcW,srcH,base,crop);
    const r=await this.call({type:'run',w:im.w,h:im.h,rgba:im.rgba},[im.rgba.buffer]);
    this.lastMs=r.ms; return r;
  }
}
// Normierung + Glättung über Zeit (für Live/Umwandlung)
class DepthSmoother{
  constructor(){ this.prev=null; this.lo=null; this.hi=null; }
  reset(){ this.prev=null; this.lo=null; }
  push(r,alpha){ // alpha: Anteil des neuen Bildes
    const n=r.w*r.h; const d=r.depth;
    if(this.lo==null||!this.prev||this.prev.length!==n){ this.lo=r.lo; this.hi=r.hi; }
    else { this.lo+= (r.lo-this.lo)*0.4; this.hi+=(r.hi-this.hi)*0.4; }
    const k=1/Math.max(1e-6,this.hi-this.lo);
    const out=new Float32Array(n); for(let i=0;i<n;i++){ const v=(d[i]-this.lo)*k; out[i]=v<0?0:v>1?1:v; }
    if(this.prev&&this.prev.length===n){
      let diff=0; for(let i=0;i<n;i+=7) diff+=Math.abs(out[i]-this.prev[i]); diff/= (n/7);
      const a=diff>0.22?1:alpha; // Szenenwechsel -> sofort übernehmen
      for(let i=0;i<n;i++) out[i]=this.prev[i]+(out[i]-this.prev[i])*a;
    }
    this.prev=out;
    const u8=new Uint8Array(n); for(let i=0;i<n;i++) u8[i]=out[i]*255;
    return {u8:blur3(blur3(u8,r.w,r.h),r.w,r.h),w:r.w,h:r.h};
  }
}
function blur3(a,w,h){ // kleine Weichzeichnung gegen Kanten-Flimmern
  const o=new Uint8Array(a.length);
  for(let y=0;y<h;y++){ const y0=Math.max(0,y-1)*w, y1=y*w, y2=Math.min(h-1,y+1)*w;
    for(let x=0;x<w;x++){ const x0=Math.max(0,x-1), x2=Math.min(w-1,x+1);
      o[y1+x]=(a[y0+x0]+2*a[y0+x]+a[y0+x2]+2*a[y1+x0]+4*a[y1+x]+2*a[y1+x2]+a[y2+x0]+2*a[y2+x]+a[y2+x2])>>4; } }
  return o;
}
window.Depth=new DepthService(); window.DepthSmoother=DepthSmoother;
})();
