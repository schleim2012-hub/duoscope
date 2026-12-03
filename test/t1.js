const pw=require('/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');
const S='/workspace/duoscope/shots/'; const steps=(process.argv[2]||'all').split(',');const has=s=>steps.includes('all')||steps.includes(s);
(async()=>{ const b=await pw.chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const ctx=await b.newContext({viewport:{width:891,height:411},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'de-DE'}); const p=await ctx.newPage(); const errs=[];
 p.on('pageerror',e=>errs.push('PE '+e.message)); p.on('response',r=>{ if(r.status()>=400) errs.push('HTTP '+r.status()+' '+r.url()); }); p.on('console',m=>{ if(m.type()==='error'||m.type()==='warning') errs.push(m.type()+' '+m.text()); });
 await p.goto('http://localhost:18720/index.html'); await p.waitForTimeout(800);
 console.log('coi',await p.evaluate(()=>crossOriginIsolated));
 const pick=async(sel,files)=>{ const [fc]=await Promise.all([p.waitForEvent('filechooser'),p.click(sel)]); await fc.setFiles(files); };
 const shot=n=>p.screenshot({path:S+n+'.png'});
 if(has('home')) await shot('01_home');
 if(has('video')){
  await pick('[data-pick=video]','clip.mp4'); await p.waitForTimeout(1500); await shot('02_video_screen');
  await p.evaluate(()=>{ Player.el.pause(); Player.el.currentTime=1.5; }); await p.waitForTimeout(500);
  await p.evaluate(()=>{ Player.act('depth'); Player.act('depth'); Player.R.o.strength=0.03; }); 
  await p.waitForFunction(()=>Player.R.depthW>1,null,{timeout:60000}); await p.waitForTimeout(400);
  console.log('depth',await p.evaluate(()=>[Player.R.depthW,Player.R.depthH,Depth.lastMs,Depth.threads]));
  await p.evaluate(()=>{ Player.hudOn=false; Player.updHud(); Player.dirty=true; }); await p.waitForTimeout(400); await shot('03_video_ai_depth');
  await p.evaluate(()=>{ Player.act('scene'); Player.hudOn=false; Player.toastMsg=''; Player.updHud(); }); await p.waitForTimeout(600); await shot('04_cinema');
  await p.evaluate(()=>{ Player.hudOn=true; Player.panel=true; Player.updHud(); }); await p.waitForTimeout(300); await shot('05_cinema_panel');
  await p.evaluate(()=>{ Player.R.o.output='anaglyph'; Player.R.o.scene='screen'; Player.panel=false; Player.hudOn=false; Player.buildHud(); Player.dirty=true; }); await p.waitForTimeout(400); await shot('06_anaglyph');
  await p.evaluate(()=>{ Player.R.o.output='auto'; S.output='auto'; saveS(); Player.close(); });
 }
 if(has('vr')){ await pick('[data-pick=vr]','pano360.mp4'); await p.waitForTimeout(1500); await p.evaluate(()=>{ Player.drag.yaw=0.6; Player.hudOn=false; Player.updHud(); Player.dirty=true; }); await p.waitForTimeout(300); console.log('vr',await p.evaluate(()=>[Player.R.o.scene,Player.R.o.layout])); await shot('07_360'); await p.evaluate(()=>Player.close()); }
 if(has('album')){ await p.click('[data-go=album]'); await pick('#addPhotos','photo.jpg'); await p.waitForFunction(()=>document.querySelectorAll('#grid .ph').length>0,null,{timeout:60000}); await shot('08_album');
  await p.click('#grid .ph'); await p.waitForTimeout(1200); await p.evaluate(()=>{ Player.hudOn=true; Player.updHud(); }); await shot('09_photo3d');
  await p.evaluate(()=>Player.saveSbs()); await p.waitForTimeout(1500); await p.evaluate(()=>Player.close()); }
 if(has('conv')){ await p.evaluate(()=>{ goBack(); goBack(); go('convert'); }); await pick('#cvPick',process.env.CV||'clip.mp4'); await p.waitForTimeout(800); console.log('info',await p.textContent('#cvInfo'));
  const t0=Date.now(); await p.click('#cvStart'); await p.waitForFunction(()=>!Conv.running&&document.querySelector('#cvMsg').textContent.length>3,null,{timeout:600000}); console.log('conv',Date.now()-t0,'ms',await p.textContent('#cvMsg')); await shot('10_convert');
  const sz=await p.evaluate(async()=>{ const b=window.__lastConv; if(!b) return 0; const ab=new Uint8Array(await b.arrayBuffer()); let s=''; for(let i=0;i<ab.length;i+=0x8000) s+=String.fromCharCode.apply(null,ab.subarray(i,i+0x8000)); window.__b64=btoa(s); return ab.length; });
  if(sz){ const b64=await p.evaluate(()=>window.__b64); require('fs').writeFileSync('conv_out.mp4',Buffer.from(b64,'base64')); console.log('saved',sz); } }
 console.log('errs',errs.slice(0,15)); await b.close(); })();
