// Vorab-Umwandlung: MP4 -> (WebCodecs-Decoder) -> KI-Tiefe -> SBS rendern -> H.264-Encoder -> MP4 (Ton AAC wird übernommen)
'use strict';
const Conv={file:null,info:null,running:false,stopReq:false,cancelReq:false,nativeRun:false,
  mode(){ return $('#cvMode').value; },
  screen(){ const n=$('#cvNote');
    $('#cvPick').textContent=t('pickAny');
    $('#cvPick').onclick=()=>this.pick(); $('#cvStart').onclick=()=>this.run();
    $('#cvStop').onclick=()=>{ if(this.nativeRun) BR.convertStop(); else this.stopReq=true; }; $('#cvCancel').onclick=()=>{ if(this.nativeRun) BR.convertCancel(); else this.cancelReq=true; };
    const upd=()=>{ const ai=this.mode()==='ai'; $('#cvQL').classList.toggle('hidden',!ai);
      n.textContent=LANG==='de'?(ai?'KI-Tiefe: Die KI rechnet jedes Bild einzeln – sehr langsam (1 Minute Film ≈ 10–60 Min.), nur MP4/MOV, App im Vordergrund lassen. „Stoppen & speichern“ behält den fertigen Teil.'
        :'Live-Tiefe: Umwandlung direkt auf der Grafikkarte, Bild für Bild als Stream – ohne Längenlimit, für alle Formate, die das Handy abspielen kann. Läuft auch bei ausgeschaltetem Bildschirm weiter (Fortschritt in der Benachrichtigung). Fertige Datei: Filme/Duoscope.')
        :(ai?'AI depth: every frame is processed by the AI – very slow, MP4/MOV only.':'Live depth: GPU conversion as a stream – no length limit, all formats the phone can play. Output: Movies/Duoscope.'); };
    $('#cvMode').onchange=upd;
    if(!(BR&&BR.convertNative)){ $('#cvMode').value='ai'; $('#cvMode').disabled=true; }
    upd();
    if(BR&&BR.convertStatus){ try{ const st=JSON.parse(BR.convertStatus()); if(st.state==='run'){ this.nativeRun=true; this.running=true; this.ui(true); this.prog(st.p,st.msg); } }catch(e){} }
    if(!('VideoEncoder' in window)&&!(BR&&BR.convertNative)) { $('#cvMsg').textContent=t('convErr')+': WebCodecs'; $('#cvPick').disabled=true; } },
  async pick(force){ if(Gallery.native()&&!force){ Gallery.open('convert'); return; }
    if(BR&&BR.pickNative){ window.__nativeKind='convert'; BR.pickNative('video/*'); return; }
    const [f]=await pickFiles('video/mp4,video/quicktime,video/x-m4v,.mp4,.mov,.m4v'); if(f) this.setFile(f); },
  async setFile(f){ if(!f) return; this.file=f; $('#cvInfo').textContent=f.name+' · '+(f.size/1048576).toFixed(0)+' MB'; $('#cvMsg').textContent='';
    if(BR&&BR.probeMedia&&f.url){ // Android liest die Eckdaten selbst (alle Formate)
      let m=null; try{ m=JSON.parse(BR.probeMedia(f.url)); }catch(e){}
      if(m&&m.w){ const rot=+m.rot||0; const w=rot%180?m.h:m.w, h=rot%180?m.w:m.h;
        $('#cvInfo').textContent=`${f.name} · ${w}×${h} · ${fmtT((+m.dur||0)/1000)}${m.audio==='yes'?' · Ton':''} · ${(f.size/1048576).toFixed(0)} MB`; $('#cvStart').disabled=false; return; }
      $('#cvMsg').textContent=t('convErr')+': '+(LANG==='de'?'Datei nicht lesbar':'file not readable'); $('#cvStart').disabled=true; return; }
    try{ const {info}=await this.probe(f); const v=info.videoTracks[0]; this.info=info; const a=info.audioTracks[0];
      const fps=v.nb_samples/(v.samples_duration/v.timescale||v.duration/v.timescale);
      $('#cvInfo').textContent=`${f.name} · ${v.video.width}×${v.video.height} · ${v.codec} · ${fps.toFixed(1)} fps · ${fmtT(info.duration/info.timescale)}${a?' · Ton '+a.codec:''}`;
      $('#cvStart').disabled=false; $('#cvMsg').textContent=''; }
    catch(e){ $('#cvMsg').textContent=t('convErr')+': '+e.message; $('#cvStart').disabled=true; } },
  // Native Umwandlung (Android: MediaCodec + OpenGL + MediaMuxer, Vordergrund-Dienst)
  runNative(){ const f=this.file, fmt=$('#cvFmt').value, strength=parseFloat($('#cvStr').value);
    const out=f.name.replace(/\.[^.]+$/,'')+(fmt==='full'?'_3D_FSBS.mp4':'_3D_HSBS.mp4');
    if(!BR.convertNative(JSON.stringify({url:f.url,out,full:fmt==='full',strength}))){ $('#cvMsg').textContent=t('convErr'); return; }
    this.nativeRun=true; this.running=true; this.ui(true); this.prog(0,t('running')); $('#cvMsg').textContent=''; },
  onStatus(st){ if(!this.nativeRun) return;
    if(st.state==='run'){ this.prog(st.p,st.msg); return; }
    this.nativeRun=false; this.running=false; this.ui(false);
    if(st.state==='done'){ this.prog(1,'100%'); $('#cvProg').classList.remove('hidden'); }
    $('#cvMsg').textContent=st.state==='cancel'?t('cancel')+' ✓':st.msg; },
  // MP4 einlesen bis Metadaten bereit
  probe(f){ return new Promise(async(res,rej)=>{ const mp4=MP4Box.createFile(); let done=false; let off=0; mp4.onReady=info=>{ done=true; res({mp4,info,get off(){ return off; }}); }; mp4.onError=e=>{ done=true; rej(new Error(String(e))); };
    const CH=4<<20; while(!done&&off<f.size){ const ab=await f.slice(off,off+CH).arrayBuffer(); ab.fileStart=off; const nx=mp4.appendBuffer(ab); off=(typeof nx==='number'&&nx>off)?nx:off+ab.byteLength; }
    if(!done){ mp4.flush(); setTimeout(()=>{ if(!done) rej(new Error('kein MP4/MOV')); },50); } }); },
  desc(mp4,id){ const trak=mp4.getTrackById(id); for(const e of trak.mdia.minf.stbl.stsd.entries){ const b=e.avcC||e.hvcC||e.vpcC||e.av1C; if(b){ const DS=MP4Box.DataStream||window.DataStream; const s=new DS(undefined,0,DS.BIG_ENDIAN); b.write(s); return new Uint8Array(s.buffer,8); } } return undefined; },
  asc(mp4,id){ try{ const e=mp4.getTrackById(id).mdia.minf.stbl.stsd.entries[0]; return e.esds.esd.descs[0].descs[0].data; }catch(x){ return undefined; } },
  rot(v){ const m=v.matrix; if(!m) return 0; const a=m[0]/65536, b=m[1]/65536; const deg=Math.round(Math.atan2(b,a)*180/Math.PI); return ((deg%360)+360)%360; },
  ui(state){ $('#cvStart').classList.toggle('hidden',state); $('#cvStop').classList.toggle('hidden',!state); $('#cvCancel').classList.toggle('hidden',!state); $('#cvProg').classList.toggle('hidden',!state); $('#cvPick').disabled=state; },
  prog(fr,msg){ $('#cvProg div').style.width=(fr*100).toFixed(1)+'%'; $('#cvProg span').textContent=msg; },
  async run(){
    if(this.running||!this.file) return;
    if(this.mode()==='gpu'&&BR&&BR.convertNative&&this.file.url){ this.runNative(); return; } this.running=true; this.stopReq=this.cancelReq=false; this.ui(true); $('#cvMsg').textContent='';
    const f=this.file, fmt=$('#cvFmt').value, q=$('#cvQ').value, strength=parseFloat($('#cvStr').value);
    let decoder,encoder,writer,R,mp4;
    try{
      $('#cvMsg').textContent=t('aiLoading'); await Depth.init(); $('#cvMsg').textContent='';
      const pr=await this.probe(f); mp4=pr.mp4; const info=pr.info; const vt=info.videoTracks[0]; if(!vt) throw new Error('kein Videospur');
      const at=info.audioTracks.find(a=>/^mp4a/.test(a.codec));
      const rot=this.rot(vt); let sw=vt.video.width, sh=vt.video.height; if(rot===90||rot===270) [sw,sh]=[sh,sw];
      const dcfg={codec:vt.codec.startsWith('avc1')||vt.codec.startsWith('hvc1')||vt.codec.startsWith('hev1')||vt.codec.startsWith('vp09')||vt.codec.startsWith('av01')?vt.codec:vt.codec,codedWidth:vt.video.width,codedHeight:vt.video.height,description:this.desc(mp4,vt.id)};
      const ds=await VideoDecoder.isConfigSupported(dcfg); if(!ds.supported) throw new Error('Decoder '+vt.codec);
      const OW=fmt==='full'?3840:1920, OH=1080;
      const ecfgs=[{codec:fmt==='full'?'avc1.640033':'avc1.640028'},{codec:'avc1.4d0033'},{codec:'avc1.42e033'}].map(c=>Object.assign(c,{width:OW,height:OH,bitrate:(fmt==='full'?22e6:12e6)*(q==='best'?1.3:1),framerate:Math.round(vt.nb_samples/(vt.duration/vt.timescale))||30,avc:{format:'avc'}}));
      let ecfg=null; for(const c of ecfgs){ try{ if((await VideoEncoder.isConfigSupported(c)).supported){ ecfg=c; break; } }catch(e){} } if(!ecfg) throw new Error('H.264-Encoder '+OW+'×'+OH);
      const name=f.name.replace(/\.[^.]+$/,'')+(fmt==='full'?'_3D_FSBS.mp4':'_3D_HSBS.mp4');
      writer=new OutWriter(name);
      const muxer=new Mp4Muxer.Muxer({target:new Mp4Muxer.StreamTarget({onData:(d,p)=>writer.write(d,p),chunked:true,chunkSize:4<<20}),video:{codec:'avc',width:OW,height:OH},audio:at?{codec:'aac',numberOfChannels:at.audio.channel_count,sampleRate:at.audio.sample_rate}:undefined,fastStart:false,firstTimestampBehavior:'cross-track-offset'});
      let encErr=null; encoder=new VideoEncoder({output:(c,m)=>muxer.addVideoChunk(c,m),error:e=>encErr=e}); encoder.configure(ecfg);
      const frames=[]; let decErr=null, wake=null; decoder=new VideoDecoder({output:fr=>{ frames.push(fr); if(wake){ wake(); wake=null; } },error:e=>{ decErr=e; if(wake){ wake(); wake=null; } }}); decoder.configure(dcfg);
      const oc=document.createElement('canvas'); oc.width=OW; oc.height=OH; R=new StereoRenderer(oc,{offscreen:true});
      Object.assign(R.o,{output:fmt,scene:'screen',layout:'mono',depthMode:2,strength,focus:0.35,dist:0,size:1,bright:1}); R.setSourceSize(sw,sh);
      let rc=null,rg=null; if(rot){ rc=document.createElement('canvas'); rc.width=sw; rc.height=sh; rg=rc.getContext('2d'); }
      const chunks=[], audio=[]; const asc=at?this.asc(mp4,at.id):undefined; let audioMetaSent=false;
      mp4.onSamples=(id,user,samples)=>{ for(const s of samples){ const o={key:s.is_sync,ts:1e6*s.cts/s.timescale,dur:1e6*s.duration/s.timescale,data:s.data.slice()}; (user==='v'?chunks:audio).push(o); } mp4.releaseUsedSamples(id,samples[samples.length-1].number+1); };
      mp4.setExtractionOptions(vt.id,'v',{nbSamples:40}); if(at) mp4.setExtractionOptions(at.id,'a',{nbSamples:100});
      mp4.start(); let off=pr.off; let eof=false;
      const feed=async()=>{ if(off>=f.size){ if(!eof){ eof=true; mp4.flush(); } return; } const ab=await f.slice(off,off+(4<<20)).arrayBuffer(); ab.fileStart=off; const nx=mp4.appendBuffer(ab); off=(typeof nx==='number'&&nx>off)?nx:off+ab.byteLength; };
      const total=vt.nb_samples, every=q==='best'?1:3, base=q==='best'?336:224; const sm=new DepthSmoother();
      let fi=0, flushing=false, flushed=false, lastTs=0; const t0=performance.now(); let lastUi=0, lastPrev=0;
      const pv=$('#cvPrev'), pg=pv.getContext('2d'); pv.height=Math.round(pv.width*OH/OW);
      let lastA=-1; const pushAudio=upto=>{ while(audio.length&&audio[0].ts<=upto){ const a=audio.shift(); if(a.ts<=lastA) continue; lastA=a.ts; muxer.addAudioChunkRaw(a.data,'key',a.ts,a.dur,audioMetaSent?undefined:{decoderConfig:{codec:at.codec,numberOfChannels:at.audio.channel_count,sampleRate:at.audio.sample_rate,description:asc}}); audioMetaSent=true; } };
      while(true){
        if(this.cancelReq||decErr||encErr) break;
        while(chunks.length<80&&!eof) await feed();
        while(frames.length<3&&decoder.decodeQueueSize<4&&chunks.length){ const c=chunks.shift(); decoder.decode(new EncodedVideoChunk({type:c.key?'key':'delta',timestamp:c.ts,duration:c.dur,data:c.data})); }
        if(eof&&!chunks.length&&!flushing){ flushing=true; decoder.flush().then(()=>{ flushed=true; if(wake){ wake(); wake=null; } }).catch(()=>{ flushed=true; }); }
        if(!frames.length){ if(flushed||this.stopReq) break; await new Promise(r=>{ wake=r; setTimeout(r,200); }); continue; }
        frames.sort((a,b)=>a.timestamp-b.timestamp); const fr=frames.shift(); const ts=fr.timestamp, dur=fr.duration||Math.round(1e6/30);
        let src=fr; if(rot){ rg.save(); rg.translate(sw/2,sh/2); rg.rotate(rot*Math.PI/180); rg.drawImage(fr,-vt.video.width/2,-vt.video.height/2); rg.restore(); src=rc; }
        if(fi%every===0){ const r=await Depth.estimate(src,sw,sh,base); const d=sm.push(r,every===1?0.6:0.75); R.setDepth(d.u8,d.w,d.h); }
        R.upload(src); R.render(0); fr.close();
        const vf=new VideoFrame(oc,{timestamp:ts,duration:dur}); while(encoder.encodeQueueSize>3) await sleep(4);
        encoder.encode(vf,{keyFrame:fi%60===0}); vf.close(); lastTs=ts+dur; pushAudio(lastTs); fi++;
        const now=performance.now();
        if(now-lastUi>400){ lastUi=now; const per=(now-t0)/fi, rest=(total-fi)*per/1000; this.prog(fi/total,`${fi}/${total} · ${(1000/per).toFixed(1)} B/s · ${t('eta')} ${fmtT(rest)}`); }
        if(now-lastPrev>1500){ lastPrev=now; pg.drawImage(oc,0,0,pv.width,pv.height); }
        if(this.stopReq) break;
      }
      if(decErr) throw decErr; if(encErr) throw encErr;
      for(const fr of frames) fr.close(); frames.length=0;
      if(this.cancelReq){ writer.finish(false); $('#cvMsg').textContent=t('cancel')+' ✓'; }
      else { await encoder.flush(); pushAudio(lastTs); muxer.finalize(); const where=await writer.finish(true); this.prog(1,'100%'); $('#cvMsg').textContent=t('done')+' '+where+` (${fi} Bilder)`; }
    }catch(e){ console.error(e); $('#cvMsg').textContent=t('convErr')+': '+(e&&e.message||e); try{ writer&&writer.finish(false); }catch(x){} }
    finally{ try{ decoder&&decoder.state!=='closed'&&decoder.close(); }catch(e){} try{ encoder&&encoder.state!=='closed'&&encoder.close(); }catch(e){} try{ R&&R.gl.getExtension('WEBGL_lose_context')?.loseContext(); }catch(e){} try{ mp4&&mp4.stop(); }catch(e){}
      this.running=false; this.ui(false); }
  }
};
window.onConvStatus=j=>{ try{ Conv.onStatus(JSON.parse(j)); }catch(e){} };
class OutWriter{
  constructor(name){ this.name=name; this.size=0; if(BR){ this.id=BR.saveBegin(name,'video/mp4'); if(this.id<0) throw new Error('MediaStore'); } else this.parts=[]; }
  write(d,p){ if(BR){ if(!BR.saveChunk(this.id,p,u8ToB64(d))) throw new Error('Schreibfehler'); } else this.parts.push({p,d:d.slice()}); this.size=Math.max(this.size,p+d.length); }
  async finish(keep){ if(BR) return BR.saveEnd(this.id,keep); if(!keep) return ''; const b=new Uint8Array(this.size); for(const x of this.parts) b.set(x.d,x.p); this.blob=new Blob([b],{type:'video/mp4'}); window.__lastConv=this.blob; return await saveBlob(this.blob,this.name,'video/mp4'); }
}
