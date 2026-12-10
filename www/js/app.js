// Duoscope – App-Logik: Navigation, Player, HUD, Gesten, Gyro, Album, Einstellungen
'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const BR=window.Android||null;
const DEF={lang:LANG,output:'auto',swap:false,gyro360:true,gyroCin:false,aiRes:'spar',aiEvery:700,strength:0.022,focus:0.35,dist:0.012,size:0.92,bright:1,seat:0.45,fovCin:34,fov360:80,presAuto:true,nativePick:false};
let S=Object.assign({},DEF,(()=>{ try{ return JSON.parse(localStorage.getItem('duo_settings')||'{}'); }catch(e){ return {}; } })());
function saveS(){ localStorage.setItem('duo_settings',JSON.stringify(S)); }
const fmtT=s=>{ s=Math.max(0,Math.floor(s||0)); const h=Math.floor(s/3600),m=Math.floor(s/60)%60,x=s%60; return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0'); };
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

// ---------- Navigation ----------
const stack=['home'];
function show(id){ $$('.screen').forEach(s=>s.classList.toggle('on',s.id===id)); }
function go(id){ stack.push(id); show(id); if(id==='album') Album.render(); if(id==='settings') buildSettings(); if(id==='help') buildHelp(); if(id==='convert') Conv.screen(); }
window.goBack=()=>{ if(!$('#dlg').classList.contains('hidden')){ Dlg.hide(); return true; } if(Player.active){ Player.close(); return true; } if(Conv.running) return true; if(stack.length>1){ stack.pop(); show(stack[stack.length-1]); return true; } return false; };
function pickFiles(accept,multiple){ return new Promise(res=>{ const i=$('#fileIn'); i.value=''; i.accept=accept; i.multiple=!!multiple; i.onchange=()=>res([...i.files]); i.click(); }); }

// ---------- Speichern (Galerie) ----------
function u8ToB64(u8){ let s=''; for(let i=0;i<u8.length;i+=0x8000) s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000)); return btoa(s); }
async function saveBlob(blob,name,mime){
  if(BR){ const id=BR.saveBegin(name,mime); if(id<0) throw new Error('MediaStore'); const CH=2<<20;
    for(let p=0;p<blob.size;p+=CH){ const u=new Uint8Array(await blob.slice(p,p+CH).arrayBuffer()); if(!BR.saveChunk(id,p,u8ToB64(u))) throw new Error('write'); }
    return BR.saveEnd(id,true); }
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; a.click(); return 'Downloads/'+name;
}

// ---------- Gyro (Handy-Lage als Blickrichtung) ----------
const Gyro={q:null,ref:null,listening:false,
  start(){ if(this.listening) return; this.listening=true; addEventListener('deviceorientation',this.h=e=>{ if(e.alpha==null) return; this.q=quatFromDevice(e.alpha,e.beta,e.gamma,(screen.orientation&&screen.orientation.angle)||window.orientation||0); if(!this.ref) this.ref=this.q.slice(); Player.dirty=true; }); },
  stop(){ if(!this.listening) return; removeEventListener('deviceorientation',this.h); this.listening=false; this.q=null; this.ref=null; },
  recenter(){ if(this.q) this.ref=this.q.slice(); },
  euler(){ if(!this.q||!this.ref) return null; const r=qmul(qconj(this.ref),this.q); return eulerYXZ(r); }
};
function qmul(a,b){ const [ax,ay,az,aw]=a,[bx,by,bz,bw]=b; return [ax*bw+aw*bx+ay*bz-az*by, ay*bw+aw*by+az*bx-ax*bz, az*bw+aw*bz+ax*by-ay*bx, aw*bw-ax*bx-ay*by-az*bz]; }
function qconj(q){ return [-q[0],-q[1],-q[2],q[3]]; }
function qEulerYXZ(x,y,z){ const c1=Math.cos(x/2),c2=Math.cos(y/2),c3=Math.cos(z/2),s1=Math.sin(x/2),s2=Math.sin(y/2),s3=Math.sin(z/2);
  return [s1*c2*c3+c1*s2*s3, c1*s2*c3-s1*c2*s3, c1*c2*s3-s1*s2*c3, c1*c2*c3+s1*s2*s3]; }
function quatFromDevice(a,b,g,orient){ const D=Math.PI/180; let q=qEulerYXZ(b*D,a*D,-g*D); q=qmul(q,[-Math.SQRT1_2,0,0,Math.SQRT1_2]); const o=-orient*D; q=qmul(q,[0,0,Math.sin(o/2),Math.cos(o/2)]); return q; }
function eulerYXZ(q){ const [x,y,z,w]=q; const m13=2*(x*z+y*w), m23=2*(y*z-x*w), m33=1-2*(x*x+y*y), m21=2*(x*y+z*w), m22=1-2*(x*x+z*z);
  return {pitch:Math.asin(Math.max(-1,Math.min(1,-m23))), yaw:Math.atan2(m13,m33), roll:Math.atan2(m21,m22)}; }

// ---------- Format-Erkennung ----------
function detectFormat(name,w,h,want){
  const n=(name||'').toLowerCase().replace(/\.[a-z0-9]+$/,''), a=w/h; let layout='mono', scene=null;
  const tag=re=>re.test(n);
  if(tag(/(^|[^a-z0-9])(h-?sbs|half-?sbs|hsbs)([^a-z0-9]|$)/)) layout='sbs-half';
  else if(tag(/(^|[^a-z0-9])(f-?sbs|full-?sbs|fsbs)([^a-z0-9]|$)/)) layout='sbs-full';
  else if(tag(/(^|[^a-z0-9])(h-?ou|h-?tab|half-?ou|hou)([^a-z0-9]|$)/)) layout='tb-half';
  else if(tag(/(^|[^a-z0-9])(ou|tab|tb|top-?bottom|overunder)([^a-z0-9]|$)/)) layout=a<1.2?'tb-full':'tb-half';
  else if(tag(/(^|[^a-z0-9])(sbs|lr|3d|stereo|jps)([^a-z0-9]|$)/)) layout=a>=2.8?'sbs-full':'sbs-half';
  else if(a>=3.0) layout='sbs-full';
  if(tag(/180|vr180/)) scene='sphere180'; else if(tag(/360|equirect|pano/)) scene='sphere360';
  if(want==='vr'){ if(!scene) scene=(Math.abs(a-2)<0.05&&tag(/vr|180/))?'sphere180':'sphere360';
    if(layout==='mono'){ if(scene==='sphere180'&&Math.abs(a-2)<0.05) layout='sbs-full'; else if(scene==='sphere360'&&Math.abs(a-1)<0.05) layout='tb-full'; } }
  return {layout,scene};
}

// ---------- Player ----------
const SLIDERS={strength:[0,0.06,0.001],focus:[0,1,0.01],dist:[-0.03,0.06,0.001],size:[0.4,1,0.01],seat:[0,1,0.01],fov:[25,110,1],bright:[0.5,1.6,0.01],zoom:[1,2.5,0.01]};
const SCENES=['screen','cinema','sphere360','sphere180'], FORMATS=['mono','sbs-half','sbs-full','tb-half','tb-full'], OUTPUTS=['auto','half','full','2d','anaglyph','wiggle'];
const Player={
  active:false,R:null,kind:null,el:null,name:'',key:'',newFrame:false,dirty:true,hudOn:true,hudT:0,panel:false,pres:false,
  depthBusy:false,lastDepth:0,smoother:null,aiMsg:'',subs:null,subIdx:-1,album:-1,slide:0,imgSrc:null,photoDepth:null,lastStatus:0,lastHudT:0,
  init(){
    const c=$('#gl');
    try{ this.R=new StereoRenderer(c); }catch(e){ alert(t('noWebgl')+'\n'+e.message); return; }
    this.R.onRestored=()=>{ if(this.imgSrc) this.R.upload(this.imgSrc); if(this.photoDepth) this.R.setDepth(...this.photoDepth); this.dirty=true; };
    this.smoother=new DepthSmoother();
    const rs=()=>{ const dpr=Math.min(window.devicePixelRatio||1,3); let w=Math.round(c.clientWidth*dpr), h=Math.round(c.clientHeight*dpr); const k=Math.min(1,3840/Math.max(w,1)); c.width=Math.max(2,Math.round(w*k)); c.height=Math.max(2,Math.round(h*k)); this.dirty=true; if(this.active) this.buildHud(); };
    new ResizeObserver(rs).observe(c); addEventListener('resize',rs);
    this.gestures(c);
    $('#hud').addEventListener('click',e=>{ const b=e.target.closest('[data-act]'); if(b){ e.stopPropagation(); this.act(b.dataset.act,b); if(!(b.dataset.act==='slide'&&this.slide)) this.poke(); } });
    $('#hud').addEventListener('input',e=>{ const k=e.target.dataset.k; if(k){ this.setOpt(k,e.target.type==='range'?parseFloat(e.target.value):e.target.value); this.poke(); }
      if(e.target.classList.contains('seek')&&this.el&&this.el.duration){ this.el.currentTime=this.el.duration*e.target.value/1000; $$('#hud .seek').forEach(s=>{ if(s!==e.target) s.value=e.target.value; }); } });
    const loop=tm=>{ requestAnimationFrame(loop); this.frame(tm); }; requestAnimationFrame(loop);
  },
  // src: {url, name, size, kind:'video'|'image', img?}  opts: {scene, layout, depth, album}
  // Videos laufen im nativen 3D-Player (ExoPlayer, streamt jede Länge/jedes Format). Kino & 360° bleiben hier.
  native(src,opts){ if(!BR||!BR.playNative||src.kind!=='video'||!src.url||String(src.url).startsWith('blob:')) return false;
    const out=['auto','half','full','2d'].includes(S.output)?S.output:'auto';
    return BR.playNative(JSON.stringify({url:src.url,name:src.name||'',size:src.size||0,output:out,swap:!!S.swap,layout:opts&&opts.layout||null})); },
  async open(src,opts={}){
    if(!this.R) return;
    if(src.kind==='video'&&!opts.want&&opts.scene!=='cinema'&&this.native(src,opts)) return;
    const prevOn=this.hudOn, prevT=this.hudT;
    this.close(true);
    this.active=true; this.kind=src.kind; this.name=src.name||''; this.key=(src.name||'')+'|'+(src.size||0); this.album=opts.album!=null?opts.album:-1;
    const o=this.R.o; Object.assign(o,{output:S.output,swap:S.swap,strength:S.strength,focus:S.focus,dist:S.dist,size:S.size,bright:S.bright,seat:S.seat,zoom:1,depthMode:0,scene:'screen',layout:'mono'});
    this.view0(); this.smoother.reset(); this.subs=null; this.R.setSubtitle(null); this.photoDepth=null; this.R.hasSrc=false;
    show('player'); this.panel=false;
    if(opts.quiet){ this.hudOn=prevOn&&performance.now()-prevT<4000; this.hudT=prevT; this.buildHud(); } // Diashow: Menü nur nach Tippen
    else { this.hudOn=true; this.buildHud(); this.poke(); }
    if(src.kind==='video'){
      const v=this.el=document.createElement('video'); v.playsInline=true; v.preload='auto'; v.crossOrigin='anonymous';
      v.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none'; document.body.appendChild(v);
      v.src=src.url;
      v.addEventListener('error',()=>{ if(this.el===v&&this.native(src,{})){ this.close(true); show(stack[stack.length-1]); return; } this.toast(t('unsupported')); },{once:true});
      await new Promise(r=>{ v.addEventListener('loadedmetadata',r,{once:true}); v.addEventListener('error',r,{once:true}); });
      if(!this.active||this.el!==v) return;
      this.R.setSourceSize(v.videoWidth,v.videoHeight); this.applyFormat(detectFormat(this.name,v.videoWidth,v.videoHeight,opts.want),opts);
      const pos=JSON.parse(localStorage.getItem('duo_pos')||'{}')[this.key];
      if(pos&&pos>20&&pos<v.duration-30){ v.currentTime=pos; this.toast(t('resume')+' '+fmtT(pos)); }
      if('requestVideoFrameCallback' in v){ const cb=()=>{ this.newFrame=true; if(this.el===v) v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); this.rvfc=true; } else this.rvfc=false;
      v.addEventListener('seeked',()=>{ this.newFrame=true; }); v.addEventListener('loadeddata',()=>{ this.newFrame=true; });
      v.addEventListener('play',()=>this.updHud()); v.addEventListener('pause',()=>{ this.updHud(); this.savePos(); });
      v.play().catch(()=>{});
    } else {
      const img=src.img||await loadImage(src.url);
      this.imgSrc=img; const w=img.naturalWidth||img.width, h=img.naturalHeight||img.height;
      this.R.setSourceSize(w,h); this.R.upload(img); this.dirty=true;
      this.applyFormat(opts.layout?{layout:opts.layout,scene:opts.scene}:detectFormat(this.name,w,h,opts.want),opts);
      if(opts.depthU8){ this.photoDepth=opts.depthU8; this.R.setDepth(...opts.depthU8); this.R.o.depthMode=2; }
      else if(this.R.o.layout==='mono'&&this.R.o.scene==='screen'){ this.R.o.depthMode=1; this.photoAI(); }
    }
    this.updHud();
    if(BR&&S.presAuto&&!this.pres&&extInfo&&!extInfo.active) BR.startPresentation();
  },
  applyFormat(f,opts){ const o=this.R.o; o.layout=opts.layout||f.layout; o.scene=opts.scene||f.scene||'screen'; if(opts.depth!=null) o.depthMode=opts.depth; this.sceneChanged(); },
  async photoAI(){ // Tiefe für ein einzelnes Bild (beste Qualität)
    const img=this.imgSrc; this.aiMsg=t('depthCalc'); this.updHud();
    try{ const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height; const r=await Depth.estimate(img,w,h,w>=h?392:518); if(this.imgSrc!==img) return;
      const sm=new DepthSmoother(); const d=sm.push(r,1); this.photoDepth=[d.u8,d.w,d.h]; this.R.setDepth(d.u8,d.w,d.h); this.R.o.depthMode=2; this.aiMsg=''; }
    catch(e){ this.aiMsg=''; this.toast(t('aiErr')+': '+e.message); }
    this.dirty=true; this.updHud();
  },
  view0(){ this.R.view={yaw:0,pitch:0,roll:0}; this.drag={yaw:0,pitch:0}; Gyro.recenter(); },
  sceneChanged(){ const o=this.R.o; if(o.scene==='cinema') o.fov=S.fovCin; else if(o.scene.startsWith('sphere')) o.fov=S.fov360;
    const g=(o.scene==='cinema'&&S.gyroCin)||(o.scene.startsWith('sphere')&&S.gyro360); if(g) Gyro.start(); else Gyro.stop();
    this.view0(); this.dirty=true; },
  close(silent){
    if(!this.active) return; this.savePos(); this.active=false;
    if(this.el){ this.el.pause(); this.el.removeAttribute('src'); this.el.load(); this.el.remove(); this.el=null; }
    this.imgSrc=null; this.slide=0; clearInterval(this.slideT); Gyro.stop();
    if(!silent){ show(stack[stack.length-1]); if(BR&&this.pres) BR.stopPresentation(); }
  },
  savePos(){ if(this.el&&this.el.duration&&this.key){ const m=JSON.parse(localStorage.getItem('duo_pos')||'{}'); m[this.key]=this.el.currentTime; const ks=Object.keys(m); if(ks.length>200) delete m[ks[0]]; localStorage.setItem('duo_pos',JSON.stringify(m)); } },
  frame(tm){
    if(!this.active) return; const R=this.R, v=this.el;
    if(v&&v.readyState>=2&&(this.newFrame||(!this.rvfc&&!v.paused))){ R.upload(v); this.newFrame=false; this.dirty=true; }
    // Blickrichtung
    const e=Gyro.listening?Gyro.euler():null; const d=this.drag||{yaw:0,pitch:0};
    if(R.o.scene!=='screen'){ const lim=R.o.scene==='cinema'?0.9:1.45; R.view.yaw=d.yaw+(e?e.yaw:0); R.view.pitch=Math.max(-lim,Math.min(lim,d.pitch+(e?e.pitch:0))); R.view.roll=e&&R.o.scene!=='cinema'?e.roll:0; }
    const anim=Gyro.listening||R.outputMode()==='wiggle';
    if(this.dirty||anim){ R.render(tm); this.dirty=false; }
    // Live-KI-Tiefe
    if(v&&R.o.depthMode===2&&R.o.layout==='mono'&&!this.depthBusy&&tm-this.lastDepth>S.aiEvery&&v.readyState>=2&&(!v.paused||!this.depthOnce)){
      this.depthBusy=true; this.lastDepth=tm; this.depthOnce=v.paused; const base={spar:126,mid:182,high:252}[S.aiRes]||126;
      Depth.estimate(v,v.videoWidth,v.videoHeight,base).then(r=>{ if(!this.active) return; const dd=this.smoother.push(r,0.55); R.setDepth(dd.u8,dd.w,dd.h); this.dirty=true; if(this.aiMsg){ this.aiMsg=''; this.updHud(); } })
        .catch(err=>{ R.o.depthMode=1; this.aiMsg=''; this.toast(t('aiErr')+': '+err.message); this.updHud(); }).finally(()=>{ this.depthBusy=false; });
    }
    if(v&&!v.paused) this.depthOnce=false;
    // Untertitel
    if(v&&this.subs){ const tt=v.currentTime; let i=this.subs.findIndex(c=>tt>=c.s&&tt<=c.e); if(i!==this.subIdx){ this.subIdx=i; this.R.setSubtitle(i>=0?subCanvas(this.subs[i].txt):null); this.dirty=true; } }
    if(tm-this.lastHudT>250){ this.lastHudT=tm; this.updTime(); if(this.hudOn&&!this.panel&&performance.now()-this.hudT>4000&&(!v||!v.paused)) { this.hudOn=false; this.updHud(); } }
    if(BR&&this.pres&&tm-this.lastStatus>500){ this.lastStatus=tm; BR.status(JSON.stringify({t:v?v.currentTime:0,d:v?v.duration||0:0,playing:v?!v.paused:false,title:this.name,info:this.infoLine()})); }
  },
  infoLine(){ const o=this.R.o; return t('s_'+o.scene)+' · '+t('f_'+o.layout)+(o.layout==='mono'?' · 3D '+t('d'+o.depthMode):''); },
  poke(){ this.hudT=performance.now(); if(!this.hudOn){ this.hudOn=true; this.updHud(); } },
  toast(msg){ this.toastMsg=msg; this.toastT=performance.now(); this.updHud(); clearTimeout(this.toastTo); this.toastTo=setTimeout(()=>{ this.toastMsg=''; this.updHud(); },3500); },
  // ---- HUD (bei SBS doppelt, je Auge gestaucht) ----
  hudHTML(){
    const sl=k=>`<label class="sl sl-${k}"><span>${t('k_'+k)} <em class="val-${k}"></em></span><input type="range" data-k="${k}" min="${SLIDERS[k][0]}" max="${SLIDERS[k][1]}" step="${SLIDERS[k][2]}"></label>`;
    return `<div class="h"><div class="bar"><button data-act="close">←</button><b class="title"></b>
      <button data-act="scene" class="sceneB"></button><button data-act="depth" class="depthB"></button><button data-act="format" class="fmtB"></button><button data-act="panel" class="panelB">⚙</button></div>
      <div class="mid hidden"></div>
      <div class="bar vbar"><button data-act="back10" class="big">⏪</button><button data-act="toggle" class="big playB">⏯</button><button data-act="fwd10" class="big">⏩</button><span class="time tcur">0:00</span><input type="range" class="seek" min="0" max="1000" value="0"><span class="time tdur">0:00</span></div>
      <div class="bar ibar"><button data-act="prev">◀ ${t('prev')}</button><button data-act="next">${t('next')} ▶</button><button data-act="slide" class="slideB">▶ ${t('slideshow')}</button><span class="grow"></span><button data-act="savesbs">💾 ${t('saveSbs')}</button></div>
      <div class="panel">${Object.keys(SLIDERS).map(sl).join('')}
        <label>${t('output')}<select data-k="output">${OUTPUTS.map(x=>`<option value="${x}">${t('o_'+x)}</option>`).join('')}</select></label>
        <div class="row"><button data-act="swap" class="swapB">⇄ ${t('swap')}</button><button data-act="gyro" class="gyroB">📱 ${t('gyro')}</button><button data-act="recenter">◎ ${t('recenter')}</button></div>
        <div class="row vonly"><button data-act="subs">💬 ${t('subs')}</button><button data-act="subsoff" class="subsOffB">${t('subsOff')}</button></div>
        <div class="row"><button data-act="glasses" class="glassesB">🕶 ${t('toGlasses')}</button></div>
        <p class="muted small">${t('tapHint')}</p></div></div>`;
  },
  buildHud(){
    const hud=$('#hud'), m=this.R.outputMode(), W=hud.clientWidth||innerWidth; const st=(m==='half'||m==='full')&&!this.prRemoteOnly;
    const html=this.hudHTML(); let out='';
    if(st){ const hw=W/2; const iw=m==='half'?W:hw; const sc=m==='half'?'scaleX(0.5)':'none';
      for(let i=0;i<2;i++) out+=`<div class="half" style="left:${i*hw}px;width:${hw}px"><div class="inner" style="width:${iw}px;transform:${sc}">${html}</div></div>`; }
    else out=`<div class="half" style="left:0;width:${W}px"><div class="inner" style="width:${W}px">${html}</div></div>`;
    hud.innerHTML=out; this.hudMode=m; this.updHud();
  },
  updHud(){
    if(!this.active) return; const o=this.R.o, v=this.el, hud=$('#hud');
    if(this.R.outputMode()!==this.hudMode) return this.buildHud();
    const all=s=>hud.querySelectorAll(s);
    all('.h').forEach(h=>h.classList.toggle('off',!this.hudOn&&!this.toastMsg));
    all('.title').forEach(e=>e.textContent=this.name);
    all('.sceneB').forEach(e=>e.textContent='🎦 '+t('s_'+o.scene));
    all('.depthB').forEach(e=>{ e.textContent='3D: '+t('d'+o.depthMode); e.classList.toggle('hidden',o.layout!=='mono'||o.scene.startsWith('sphere')); e.classList.toggle('on',o.depthMode>0); });
    all('.fmtB').forEach(e=>e.textContent='▦ '+t('f_'+o.layout));
    all('.panel').forEach(e=>e.classList.toggle('open',this.panel));
    all('.panelB').forEach(e=>e.classList.toggle('on',this.panel));
    all('.vbar').forEach(e=>e.classList.toggle('hidden',this.kind!=='video'));
    all('.vonly').forEach(e=>e.classList.toggle('hidden',this.kind!=='video'));
    all('.ibar').forEach(e=>e.classList.toggle('hidden',this.kind!=='image'));
    all('.ibar [data-act=prev],.ibar [data-act=next],.slideB').forEach(e=>e.classList.toggle('hidden',this.album<0));
    all('.slideB').forEach(e=>e.classList.toggle('on',!!this.slide));
    all('.playB').forEach(e=>e.textContent=v&&!v.paused?'⏸':'▶');
    all('.swapB').forEach(e=>e.classList.toggle('on',o.swap));
    all('.gyroB').forEach(e=>e.classList.toggle('on',Gyro.listening));
    all('.subsOffB').forEach(e=>e.classList.toggle('hidden',!this.subs));
    all('.glassesB').forEach(e=>{ e.classList.toggle('hidden',!BR||!extInfo); e.classList.toggle('on',this.pres); });
    const vis={strength:o.layout==='mono'&&o.depthMode>0&&!o.scene.startsWith('sphere'),focus:o.layout==='mono'&&o.depthMode>0&&!o.scene.startsWith('sphere'),dist:o.scene==='screen',size:o.scene==='screen'||o.scene==='cinema',seat:o.scene==='cinema',fov:o.scene!=='screen',bright:true,zoom:o.scene==='screen'};
    for(const k in SLIDERS){ all('.sl-'+k).forEach(e=>e.classList.toggle('hidden',!vis[k])); all(`[data-k=${k}]`).forEach(e=>{ if(document.activeElement!==e) e.value=o[k]; }); all('.val-'+k).forEach(e=>e.textContent=k==='fov'?Math.round(o[k])+'°':(k==='dist'||k==='strength')?Math.round(o[k]*1000):Math.round(o[k]*100)+'%'); }
    all('[data-k=output]').forEach(e=>e.value=o.output);
    const mid=this.toastMsg||this.aiMsg||this.midMsg||''; all('.mid').forEach(e=>{ e.textContent=mid; e.classList.toggle('hidden',!mid); });
    this.updTime();
  },
  updTime(){ const v=this.el; if(!v) return; const hud=$('#hud'); const d=v.duration||0;
    hud.querySelectorAll('.tcur').forEach(e=>e.textContent=fmtT(v.currentTime)); hud.querySelectorAll('.tdur').forEach(e=>e.textContent=fmtT(d));
    hud.querySelectorAll('.seek').forEach(e=>{ if(document.activeElement!==e&&d) e.value=1000*v.currentTime/d; }); },
  setOpt(k,val){ const o=this.R.o; o[k]=val;
    if(['strength','focus','dist','size','bright','seat','swap'].includes(k)){ S[k]=val; saveS(); }
    if(k==='fov'){ if(o.scene==='cinema') S.fovCin=val; else S.fov360=val; saveS(); }
    if(k==='output'){ S.output=val; saveS(); this.buildHud(); }
    this.dirty=true; this.updHud(); },
  cycle(list,cur){ return list[(list.indexOf(cur)+1)%list.length]; },
  act(a){
    const o=this.R.o, v=this.el;
    switch(a){
      case 'close': this.close(); break;
      case 'toggle': if(v){ v.paused?v.play():v.pause(); } break;
      case 'back10': if(v) v.currentTime=Math.max(0,v.currentTime-10); break;
      case 'fwd10': if(v) v.currentTime=Math.min(v.duration||0,v.currentTime+10); break;
      case 'scene': o.scene=this.cycle(SCENES,o.scene); this.sceneChanged(); this.toast(t('scene')+': '+t('s_'+o.scene)); break;
      case 'depth': o.depthMode=(o.depthMode+1)%3; if(o.depthMode===2){ if(this.kind==='image'){ if(this.photoDepth) this.R.setDepth(...this.photoDepth); else this.photoAI(); } else { this.aiMsg=t('aiLoading'); this.smoother.reset(); this.lastDepth=0; this.depthOnce=false; Depth.init().catch(()=>{}); } } this.toast('3D: '+t('d'+o.depthMode)); break;
      case 'format': o.layout=this.cycle(FORMATS,o.layout); this.toast(t('format')+': '+t('f_'+o.layout)); break;
      case 'panel': this.panel=!this.panel; break;
      case 'swap': this.setOpt('swap',!o.swap); break;
      case 'gyro': if(Gyro.listening){ Gyro.stop(); if(o.scene==='cinema') S.gyroCin=false; else S.gyro360=false; } else { Gyro.start(); if(o.scene==='cinema') S.gyroCin=true; else S.gyro360=true; } saveS(); break;
      case 'recenter': this.view0(); break;
      case 'subs': pickFiles('.srt,.vtt,text/*').then(async fs=>{ if(fs[0]){ this.subs=parseSubs(await fs[0].text()); this.subIdx=-2; this.toast('💬 '+this.subs.length); } }); break;
      case 'subsoff': this.subs=null; this.R.setSubtitle(null); this.dirty=true; break;
      case 'glasses': if(BR){ this.pres?BR.stopPresentation():BR.startPresentation(); } break;
      case 'prev': case 'next': Album.step(a==='next'?1:-1); break;
      case 'slide': if(this.slide){ this.slide=0; clearInterval(this.slideT); } else { this.slide=1; this.slideT=setInterval(()=>Album.step(1,true),7000); this.hudOn=false; this.panel=false; } break;
      case 'savesbs': this.saveSbs(); break;
    }
    this.dirty=true; this.updHud();
  },
  async saveSbs(){ // Foto als Full-SBS-JPEG in die Galerie
    const img=this.imgSrc; if(!img) return; const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height; const o=this.R.o;
    const ew=Math.min(w,3000), eh=Math.round(ew*h/w); const c=document.createElement('canvas'); c.width=ew*2; c.height=eh;
    try{ const R2=new StereoRenderer(c,{offscreen:true}); Object.assign(R2.o,{output:'full',scene:'screen',layout:o.layout,depthMode:o.layout==='mono'?o.depthMode:0,strength:o.strength,focus:o.focus,dist:0,size:1,bright:1,swap:false});
      R2.setSourceSize(w,h); R2.upload(img); if(this.photoDepth) R2.setDepth(...this.photoDepth); R2.render(0);
      const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',0.93)); const nm=(this.name||'foto').replace(/\.[^.]+$/,'')+'_3D_SBS.jpg';
      const where=await saveBlob(blob,nm,'image/jpeg'); this.toast(t('saved')+' '+where); R2.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    catch(e){ this.toast(t('saveFail')+': '+e.message); }
  },
  gestures(c){
    const P=new Map(); let st=null, lastTap=0, tapTO=0, pinch0=null;
    c.addEventListener('pointerdown',e=>{ c.setPointerCapture(e.pointerId); P.set(e.pointerId,{x:e.clientX,y:e.clientY}); if(P.size===1) st={x:e.clientX,y:e.clientY,t:performance.now(),moved:false,ct:this.el?this.el.currentTime:0,yaw:this.drag?this.drag.yaw:0,pitch:this.drag?this.drag.pitch:0}; else if(P.size===2){ const [a,b]=[...P.values()]; pinch0={d:Math.hypot(a.x-b.x,a.y-b.y),size:this.R.o.size,fov:this.R.o.fov,zoom:this.R.o.zoom}; if(st) st.moved=true; } });
    c.addEventListener('pointermove',e=>{ if(!P.has(e.pointerId)||!st) return; P.set(e.pointerId,{x:e.clientX,y:e.clientY}); const o=this.R.o;
      if(P.size===2&&pinch0){ const [a,b]=[...P.values()]; const k=Math.hypot(a.x-b.x,a.y-b.y)/pinch0.d; if(o.scene==='screen') o.size=Math.max(0.4,Math.min(1,pinch0.size*k)); else if(o.scene==='cinema') o.size=Math.max(0.4,Math.min(1.3,pinch0.size*k)); else o.fov=Math.max(25,Math.min(110,pinch0.fov/k)); this.dirty=true; this.updHud(); return; }
      const dx=e.clientX-st.x, dy=e.clientY-st.y; if(!st.moved&&Math.hypot(dx,dy)>14) st.moved=true; if(!st.moved) return;
      const W=c.clientWidth;
      if(o.scene!=='screen'){ const k=(o.fov*Math.PI/180)*(W/c.clientHeight)/W*(this.R.outputMode()==='half'||this.R.outputMode()==='full'?2:1); this.drag.yaw=st.yaw+dx*k; this.drag.pitch=st.pitch+dy*k; this.dirty=true; }
      else if(this.el&&this.el.duration){ const tgt=Math.max(0,Math.min(this.el.duration,st.ct+dx/W*120)); st.seek=tgt; this.midMsg='⇆ '+fmtT(tgt); this.updHud(); } });
    const up=e=>{ if(!P.has(e.pointerId)) return; P.delete(e.pointerId); if(P.size) return; pinch0=null; if(!st) return;
      const s=st; st=null; const W=c.clientWidth;
      if(s.moved){ if(s.seek!=null&&this.el){ this.el.currentTime=s.seek; this.midMsg=''; this.updHud(); }
        else if(this.kind==='image'&&this.album>=0&&this.R.o.scene==='screen'){ const dx=e.clientX-s.x; if(Math.abs(dx)>W*0.15) Album.step(dx<0?1:-1); } return; }
      const now=performance.now();
      if(now-lastTap<300){ clearTimeout(tapTO); lastTap=0; const x=(e.clientX%(this.R.outputMode()==='half'||this.R.outputMode()==='full'?W/2:W))/(this.R.outputMode()==='half'||this.R.outputMode()==='full'?W/2:W);
        if(this.el){ if(x<0.33) this.act('back10'); else if(x>0.67) this.act('fwd10'); else this.act('toggle'); } else this.act('recenter'); }
      else { lastTap=now; tapTO=setTimeout(()=>{ this.hudOn=!this.hudOn; if(!this.hudOn) this.panel=false; this.hudT=performance.now(); this.updHud(); },300); } };
    c.addEventListener('pointerup',up); c.addEventListener('pointercancel',up);
  }
};
function loadImage(url){ return new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>rej(new Error('Bild')); i.src=url; }); }
function parseSubs(txt){ const out=[]; const tm=s=>{ const m=s.trim().match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/); return m?(+(m[1]||0))*3600+(+m[2])*60+(+m[3])+(+m[4])/1000:0; };
  for(const blk of txt.replace(/\r/g,'').split(/\n\n+/)){ const L=blk.split('\n'); const i=L.findIndex(l=>l.includes('-->')); if(i<0) continue; const [a,b]=L[i].split('-->'); const s=L.slice(i+1).join('\n').replace(/<[^>]+>/g,'').trim(); if(s) out.push({s:tm(a),e:tm(b),txt:s}); } return out; }
function subCanvas(txt){ const c=document.createElement('canvas'); c.width=1600; c.height=240; const g=c.getContext('2d'); g.font='600 62px system-ui,sans-serif'; g.textAlign='center'; g.textBaseline='middle';
  const lines=txt.split('\n').slice(0,3); const lh=74, y0=c.height/2-(lines.length-1)*lh/2; g.lineJoin='round'; g.lineWidth=10; g.strokeStyle='rgba(0,0,0,0.9)'; g.fillStyle='#fff';
  lines.forEach((l,i)=>{ g.strokeText(l,800,y0+i*lh,1560); g.fillText(l,800,y0+i*lh,1560); }); return c; }

// Fernbedienung (wenn das Bild auf der Brille als eigenes Display läuft)
window.remote=(cmd,arg)=>{ const P=Player, o=P.R&&P.R.o; if(!P.active) return; P.poke();
  const step=(k,d)=>{ const [lo,hi]=SLIDERS[k]; P.setOpt(k,Math.max(lo,Math.min(hi,o[k]+d))); P.toast(t('k_'+k)+': '+(k==='dist'||k==='strength'?Math.round(o[k]*1000):Math.round(o[k]*100)+'%')); };
  switch(cmd){
    case 'seekFrac': if(P.el&&P.el.duration) P.el.currentTime=P.el.duration*arg; break;
    case 'depthUp': step('strength',0.003); break; case 'depthDown': step('strength',-0.003); break;
    case 'depthMode': if(o.layout==='mono') P.act('depth'); break;
    case 'distUp': step('dist',0.003); break; case 'distDown': step('dist',-0.003); break;
    case 'sizeUp': step('size',0.04); break; case 'sizeDown': step('size',-0.04); break;
    case 'look': if(o.scene!=='screen'&&P.drag){ P.drag.yaw+=arg[0]*1.6; P.drag.pitch+=arg[1]*1.0; P.dirty=true; } break;
    case 'back': P.close(); break; case 'noop': break;
    default: P.act(cmd);
  } };
let extInfo=null;
window.onExtDisplay=info=>{ extInfo=info; $('#extBanner').classList.toggle('hidden',!info); if(info) $('#extName').textContent='('+info.name+', '+info.w+'×'+info.h+')'; if(Player.active) Player.updHud(); };
window.onPresentation=on=>{ Player.pres=on; if(extInfo) extInfo.active=on; Player.dirty=true; if(Player.active){ Player.hudOn=!on; Player.updHud(); } if(!on&&Player.active) Player.updHud(); };
window.onAppPause=()=>{ if(Player.el&&!Player.pres){ Player.el.pause(); } Player.savePos(); };
window.onExternalMedia=()=>{ if(!BR) return; const list=JSON.parse(BR.takeExternalMedia()||'[]'); const m=list[list.length-1]; if(!m) return; Player.open({url:m.url,name:m.name,size:m.size,kind:m.mime.startsWith('image')?'image':'video'}); };

// ---------- Album (IndexedDB) ----------
const DB={db:null,
  open(){ if(this.db) return Promise.resolve(this.db); return new Promise((res,rej)=>{ const r=indexedDB.open('duoscope',1); r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'id'}); r.onsuccess=()=>res(this.db=r.result); r.onerror=()=>rej(r.error); }); },
  async req(mode,fn){ await this.open(); return new Promise((res,rej)=>{ const q=fn(this.db.transaction('photos',mode).objectStore('photos')); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); }); },
  all(){ return this.req('readonly',s=>s.getAll()); }, put(o){ return this.req('readwrite',s=>s.put(o)); }, del(id){ return this.req('readwrite',s=>s.delete(id)); }
};
const Album={items:[],urls:[],
  async render(){ const g=$('#grid'); this.urls.forEach(u=>URL.revokeObjectURL(u)); this.urls=[];
    try{ this.items=(await DB.all()).sort((a,b)=>b.created-a.created); }catch(e){ this.items=[]; }
    g.innerHTML=this.items.length?'':`<div class="empty">${t('emptyAlbum')}</div>`;
    this.items.forEach((it,i)=>{ const u=URL.createObjectURL(it.thumb); this.urls.push(u); const d=document.createElement('div'); d.className='ph'; d.style.backgroundImage=`url(${u})`; d.innerHTML=`<em>${it.layout==='mono'?t('photo3d'):t('stereoPhoto')}</em>`;
      let lp=0; d.onpointerdown=()=>{ lp=setTimeout(async()=>{ lp=-1; if(confirm(t('delQ'))){ await DB.del(it.id); this.render(); } },700); }; d.onpointerup=d.onpointerleave=()=>{ if(lp>0) clearTimeout(lp); };
      d.onclick=()=>{ if(lp===-1) return; this.openAt(i); }; g.appendChild(d); }); },
  async add(force){ if(Gallery.native()&&!force){ Gallery.open('album'); return; } const fs=await pickFiles('image/*',true); this.addFiles(fs); },
  async addFiles(fs){ if(!fs.length) return; const pr=$('#albumProg'); pr.classList.remove('hidden');
    for(let k=0;k<fs.length;k++){ const f=fs[k]; pr.querySelector('span').textContent=`${t('processing')} ${k+1}/${fs.length}: ${f.name}`; pr.querySelector('div').style.width=(100*k/fs.length)+'%';
      try{ await this.importOne(f); }catch(e){ console.error(e); Player.toast&&0; alert(f.name+': '+e.message); } }
    pr.classList.add('hidden'); this.render(); },
  async importOne(f){
    const bmp=await createImageBitmap(f.lazy?await f.lazy():f,{imageOrientation:'from-image'}); let w=bmp.width,h=bmp.height; const k=Math.min(1,3200/Math.max(w,h)); w=Math.round(w*k); h=Math.round(h*k);
    const c=document.createElement('canvas'); c.width=w; c.height=h; c.getContext('2d').drawImage(bmp,0,0,w,h); bmp.close&&bmp.close();
    const fmt=detectFormat(f.name,w,h); const it={id:Date.now()+'_'+Math.random().toString(36).slice(2,7),name:f.name,created:Date.now(),w,h,layout:fmt.layout,scene:fmt.scene};
    it.img=await new Promise(r=>c.toBlob(r,'image/jpeg',0.92));
    if(fmt.layout==='mono'&&!fmt.scene){ const r=await Depth.estimate(c,w,h,w>=h?392:518); const d=new DepthSmoother().push(r,1); const dc=document.createElement('canvas'); dc.width=d.w; dc.height=d.h; const g=dc.getContext('2d'); const id=g.createImageData(d.w,d.h); for(let i=0;i<d.u8.length;i++){ id.data[i*4]=id.data[i*4+1]=id.data[i*4+2]=d.u8[i]; id.data[i*4+3]=255; } g.putImageData(id,0,0); it.depth=await new Promise(r=>dc.toBlob(r,'image/png')); }
    const tw=360, th=Math.round(tw*h/(fmt.layout==='sbs-full'||fmt.layout==='sbs-half'?w/2:w)); const tc=document.createElement('canvas'); tc.width=tw; tc.height=Math.min(th,400);
    tc.getContext('2d').drawImage(c,0,0,fmt.layout.startsWith('sbs')?w/2:w,h,0,0,tw,th); it.thumb=await new Promise(r=>tc.toBlob(r,'image/jpeg',0.8));
    await DB.put(it);
  },
  idx:-1,
  async openAt(i,keepSlide){ const it=this.items[i]; if(!it) return; this.idx=i; const url=URL.createObjectURL(it.img); const img=await loadImage(url);
    let depthU8=null; if(it.depth){ const di=await loadImage(URL.createObjectURL(it.depth)); const c=document.createElement('canvas'); c.width=di.width; c.height=di.height; const g=c.getContext('2d'); g.drawImage(di,0,0); const px=g.getImageData(0,0,c.width,c.height).data; const u=new Uint8Array(c.width*c.height); for(let k=0;k<u.length;k++) u[k]=px[k*4]; depthU8=[u,c.width,c.height]; }
    const slide=Player.slide, keepScene=Player.active?Player.R.o.scene:null, keepOut=Player.active?Player.R.o.output:null;
    await Player.open({kind:'image',img,name:it.name},{album:i,layout:it.layout,scene:it.scene||(keepScene&&!keepScene.startsWith('sphere')?keepScene:null),depthU8,quiet:!!(keepSlide&&slide)||this.quietNext});
    if(keepSlide&&slide){ Player.slide=1; Player.slideT=setInterval(()=>Album.step(1,true),7000); Player.updHud(); } },
  step(d,keep){ if(!this.items.length) return; this.openAt((this.idx+d+this.items.length)%this.items.length,keep); }
};

// ---------- Einstellungen & Anleitung ----------
function buildSettings(){
  const f=$('#setForm'); const sel=(k,label,opts)=>`<label>${label}<select data-s="${k}">${opts.map(([v,l])=>`<option value="${v}" ${String(S[k])===String(v)?'selected':''}>${l}</option>`).join('')}</select></label>`;
  f.innerHTML=[
    sel('output',t('output'),OUTPUTS.map(x=>[x,t('o_'+x)])),
    sel('swap',t('swap'),[['false',t('off')],['true',t('on')]]),
    sel('aiRes',t('aiRes'),[['spar',t('r_spar')],['mid',t('r_mid')],['high',t('r_high')]]),
    sel('aiEvery',t('aiEvery'),[[400,t('every')+' 0,4 s'],[700,t('every')+' 0,7 s'],[1200,t('every')+' 1,2 s'],[2500,t('every')+' 2,5 s']]),
    sel('gyro360',t('gyro360'),[['true',t('on')],['false',t('off')]]),
    sel('gyroCin',t('gyroCin'),[['true',t('on')],['false',t('off')]]),
    sel('presAuto',t('extUse'),[['true',t('on')],['false',t('off')]]),
    sel('lang',t('lang'),[['de','Deutsch'],['en','English']])
  ].join('')+`<p class="muted small" style="grid-column:1/-1">Duoscope 1.2 · Player: AndroidX Media3/ExoPlayer (Apache-2.0) · KI-Tiefe: Depth Anything V2 Small (Apache-2.0) · ONNX Runtime Web (MIT)</p>`;
  f.querySelectorAll('[data-s]').forEach(e=>e.onchange=()=>{ const k=e.dataset.s; let v=e.value; if(v==='true') v=true; else if(v==='false') v=false; else if(!isNaN(+v)&&k!=='lang') v=+v; S[k]=v; saveS(); if(k==='lang'){ LANG=v; applyI18n(); buildSettings(); } });
}
function buildHelp(){
  $('#helpText').innerHTML=LANG==='de'?`
  <h3>1. Brille anschließen</h3><ul><li>Brille per USB-C direkt ans Handy stecken. Das Handy-Bild erscheint in der Brille.</li><li>Samsung: Wenn DeX startet, in den Schnelleinstellungen auf „Bildschirm spiegeln“ umstellen (oder DeX-Autostart aus).</li></ul>
  <h3>2. 3D-Modus an der Brille</h3><ul><li>Rokid Max 2: Helligkeitstaste am rechten Bügel <b>1,5 s halten</b> = 3D-Modus 1 (für Spiegeln, passt zur Einstellung „Auto/SBS halb“). Weiter halten (ca. 4 s) = 3D-Modus 2 (3840×1080, „SBS voll“). Nochmal halten = zurück zu 2D.</li><li>Andere Brillen (Xreal, Viture …): jeweils „3D/SBS-Modus“ einschalten.</li></ul>
  <h3>3. In der App</h3><ul><li><b>Video in 3D</b>: Film auswählen – er läuft sofort im 3D-Player (ExoPlayer). Die Datei wird gestreamt, nicht in den Speicher geladen – Filme jeder Länge, MP4/MKV/WebM/MOV/AVI/TS mit H.264, H.265, VP9, AV1 (soweit das Handy sie dekodiert). Einmal dekodiert, die Grafikkarte zeichnet beide Augen – keine doppelte Datei. 3D-Knopf: <i>2D</i> · <i>Versatz</i> (ganze Leinwand in die Tiefe) · <i>Live-Tiefe</i> (sparsame Tiefen-Schätzung live).</li>
  <li><b>Link / Stream</b>: Direkte Video-Links und Streams (HLS .m3u8, DASH .mpd, MP4 …) laufen ohne Herunterladen im 3D-Player. YouTube- und Web-Links öffnen im eingebauten 3D-Browser – die Webseite erscheint live in 3D auf der Brille. Auch per „Teilen → Duoscope 3D-Browser“ aus der YouTube-App.</li>
  <li><b>3D für alle Apps</b>: Wie der 3D-Schalter früherer 3D-Handys – der Handy-Bildschirm wird live in 3D auf die Brille gebracht (YouTube, Browser, jede App). Schalter: Kachel „3D-Bildschirm“ in den Schnelleinstellungen oder der schwebende 3D-Knopf (Tippen = 3D an/aus, lange drücken = beenden). Kopiergeschützte Apps wie Netflix bleiben schwarz (Android-Sperre).</li>
  <li><b>3D-Knopf</b> (bei normalen 2D-Filmen): <i>Aus</i> = flache Leinwand im Raum · <i>Leicht</i> = sparsame Tiefen-Schätzung direkt auf der Grafikkarte · <i>KI</i> = echte KI-Tiefe live in Spar-Qualität (wird alle ~0,7 s aktualisiert, Handy wird wärmer).</li>
  <li><b>Format</b>: Für echte 3D-Filme (SBS halb/voll, Oben/Unten). Wird am Dateinamen (z. B. „HSBS“, „3D“, „OU“) meist automatisch erkannt.</li>
  <li><b>Szene</b>: Leinwand · Kino (dunkler Saal) · 360° · 180°. Im Kino und bei 360° kannst du mit dem Finger wischen oder das Handy bewegen (Handy-Bewegung im ⚙-Menü).</li>
  <li><b>⚙-Menü</b>: Tiefe, Tiefen-Ebene, Leinwand-Abstand, Bildgröße, Sitzreihe, Sichtfeld, Helligkeit, Zoom, Augen tauschen, Untertitel (.srt), Ausgabe (SBS halb/voll, 2D, Rot/Cyan, Wackel-3D).</li>
  <li><b>Gesten</b>: Tippen = Menü ein/aus · Doppeltipp links/rechts = 10 s zurück/vor · Doppeltipp Mitte = Pause · Wischen = spulen bzw. umsehen · Zwei Finger = Größe/Zoom.</li>
  <li><b>3D-Fotoalbum</b>: Fotos hinzufügen – die KI berechnet einmalig die Tiefe (ein paar Sekunden pro Foto). Danach Ansehen, Diashow, Wischen zum Blättern und „Als 3D-Bild speichern“ (SBS-JPEG in Bilder/Duoscope).</li>
  <li><b>Video umwandeln</b>: Macht aus einem 2D-Video eine 3D-SBS-Datei (Filme/Duoscope). <i>Live-Tiefe</i>: auf der Grafikkarte, als Stream ohne Längenlimit, alle Formate, läuft auch bei ausgeschaltetem Bildschirm, Fortschritt + Abbrechen. <i>KI-Tiefe</i>: beste Qualität, aber sehr langsam (1 Minute Film = 10–60 Minuten), nur MP4/MOV, App im Vordergrund lassen.</li>
  <li><b>Brille als eigenes Display</b>: Erkennt das Handy die Brille als separates Display, zeigt die App das Bild nur auf der Brille und das Handy wird zur Fernbedienung.</li></ul>
  <h3>Gut zu wissen</h3><ul><li>Abspielbar ist, was das Handy selbst dekodieren kann: MP4/MKV/WebM/MOV/AVI/TS mit H.264, H.265/HEVC, VP9, AV1; Ton AAC/MP3/Opus/FLAC. AC3/DTS-Ton geht je nach Handy nicht.</li><li>Die Handy-Bewegung misst das Handy, nicht deinen Kopf (die Brille hat ohne Station keinen Kopf-Sensor für Apps).</li><li>Die Wiedergabe-Position wird gemerkt und beim nächsten Öffnen fortgesetzt. Videos können auch aus der Galerie per „Öffnen mit → Duoscope“ gestartet werden.</li></ul>`:
  `<h3>1. Connect glasses</h3><ul><li>Plug the glasses into the phone via USB-C (DisplayPort). On Samsung choose “screen mirroring” instead of DeX.</li></ul><h3>2. 3D mode on the glasses</h3><ul><li>Enable the glasses' 3D/SBS mode (Rokid: hold the brightness button). Half SBS for mirroring, full SBS for 3840×1080.</li></ul><h3>3. In the app</h3><ul><li>3D video plays your files directly – decoded once, drawn for both eyes by the GPU.</li><li>3D button: Off (flat screen) · Light (GPU depth heuristic) · AI (live AI depth, eco quality).</li><li>Scenes: screen, cinema, 360°, 180°. Album: AI depth for photos, save as SBS. Convert: offline AI 3D conversion to SBS MP4 (slow, best quality).</li></ul>`;
}

// ---------- Dialoge: Link öffnen, 3D für alle Apps ----------
const Dlg={
  show(id){ $('#dlg').classList.remove('hidden'); ['dlgLink','dlgS3d'].forEach(x=>$('#'+x).classList.toggle('hidden',x!==id)); },
  hide(){ $('#dlg').classList.add('hidden'); },
  isMedia(u){ return /\.(mp4|m4v|mkv|webm|mov|avi|ts|m2ts|mpg|mpeg|wmv|flv|3gp|m3u8|mpd)(\?|#|$)/i.test(u); },
  link(){ if(!BR||!BR.openLink){ alert('Nur in der Android-App'); return; } this.show('dlgLink'); const i=$('#linkIn'); i.value=''; setTimeout(()=>i.focus(),50);
    const go=stream=>{ let u=i.value.trim(); if(!u) return; if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) u=(/\s/.test(u)||!u.includes('.'))?'https://duckduckgo.com/?q='+encodeURIComponent(u):'https://'+u; this.hide(); BR.openLink(u,!!stream); };
    $('#linkWeb').onclick=()=>go(false); $('#linkStream').onclick=()=>go(true);
    i.onkeydown=e=>{ if(e.key==='Enter') go(this.isMedia(i.value)); }; },
  s3d(){ if(!BR||!BR.screen3D){ alert('Nur in der Android-App'); return; } this.show('dlgS3d'); const on=BR.screen3DRunning(); const b=$('#s3dGo'); b.textContent=on?t('s3dStop'):t('s3dStart');
    b.onclick=()=>{ BR.screen3D(!on); this.hide(); setTimeout(()=>updS3d(),1500); }; }
};
function updS3d(){ if(BR&&BR.screen3DRunning) $('#s3dTile').classList.toggle('on',BR.screen3DRunning()); }
document.addEventListener('click',e=>{ if(e.target.closest('.dlgX')||e.target.id==='dlg') Dlg.hide(); });
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) updS3d(); });

// ---------- Start ----------
function boot(){
  applyI18n(); Player.init();
  document.addEventListener('click',e=>{ const g=e.target.closest('[data-go]'); if(g) go(g.dataset.go); if(e.target.closest('[data-back]')) goBack();
    const p=e.target.closest('[data-pick]'); if(p){ if(Gallery.native()) Gallery.open(p.dataset.pick); else pickAndPlay(p.dataset.pick); } });
  $('#addPhotos').onclick=()=>Album.add();
  $('#slideBtn').onclick=async()=>{ await Album.render(); if(Album.items.length){ Album.quietNext=true; try{ await Album.openAt(0); } finally{ Album.quietNext=false; } Player.act('slide'); } };
  $('#linkTile').onclick=()=>Dlg.link(); $('#s3dTile').onclick=()=>Dlg.s3d();
  const eb=()=>{ $('#extUse').textContent=(S.presAuto?'✓ ':'')+t('extUse'); $('#extUse').classList.toggle('pri',S.presAuto); $('#extUse').classList.toggle('ghost',!S.presAuto); };
  $('#extUse').onclick=()=>{ S.presAuto=!S.presAuto; saveS(); eb(); }; eb();
  if(BR){ try{ window.onExtDisplay(JSON.parse(BR.displayInfo())); }catch(e){} window.onExternalMedia(); }
  updS3d();
}
window.onNativePicked=json=>{ const m=JSON.parse(json); const k=window.__nativeKind; if(!m) return; if(k==='convert'){ Conv.setFile(new UrlFile(m.url,m.name,m.size)); return; } Player.open({url:m.url,name:m.name,size:m.size,kind:m.mime.startsWith('image')?'image':'video'},{want:k==='vr'?'vr':null,scene:k==='cinema'?'cinema':undefined}); };
async function pickAndPlay(kind,force){
  if(BR&&BR.pickNative){ window.__nativeKind=kind; BR.pickNative(kind==='vr'?'video/*,image/*':'video/*'); return; }
  const fs=await pickFiles(kind==='vr'?'video/*,image/*':'video/*'); const f=fs[0]; if(!f) return;
  const url=URL.createObjectURL(f); const isImg=f.type.startsWith('image');
  Player.open({url,name:f.name,size:f.size,kind:isImg?'image':'video'},{want:kind==='vr'?'vr':null,scene:kind==='cinema'?'cinema':undefined});
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
