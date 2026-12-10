// Duoscope 1.2 – Web-Oberfläche: Diashow-Menü, neue Kacheln/Dialoge, Umwandeln-Seite, Weiterleitung an den nativen Player
const pw=require('/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');
const S='/workspace/duoscope/shots/';
(async()=>{ const b=await pw.chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const ctx=await b.newContext({viewport:{width:891,height:411},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'de-DE'}); const p=await ctx.newPage(); const errs=[];
 p.on('pageerror',e=>errs.push('PE '+e.message)); p.on('console',m=>{ if(m.type()==='error') errs.push(m.type()+' '+m.text()); });
 // Fake-Android-Brücke (zeichnet Aufrufe auf)
 await p.addInitScript(()=>{ window.__calls=[]; const rec=(n,r)=>(...a)=>{ window.__calls.push([n,...a]); return typeof r==='function'?r(...a):r; };
   window.Android={displayInfo:rec('displayInfo','null'),takeExternalMedia:rec('takeExternalMedia','[]'),queryMedia:rec('queryMedia'),mediaPermission:rec('mediaPermission','full'),
     playNative:rec('playNative',true),openLink:rec('openLink'),screen3D:rec('screen3D'),screen3DRunning:rec('screen3DRunning',false),convertNative:rec('convertNative',true),
     convertStatus:rec('convertStatus','{"state":"idle"}'),convertStop:rec('convertStop'),convertCancel:rec('convertCancel'),probeMedia:rec('probeMedia','{"w":"1920","h":"1080","rot":"0","dur":"5400000","audio":"yes"}'),
     pickNative:rec('pickNative'),openMedia:rec('openMedia','{"url":"https://appassets.androidplatform.net/media/0","name":"film.mkv","size":123}'),status:rec('status'),startPresentation:rec('startPresentation'),stopPresentation:rec('stopPresentation')}; });
 await p.goto('http://localhost:18720/index.html'); await p.waitForTimeout(800);
 await p.screenshot({path:S+'30_home_v12.png'});
 // Video aus der Galerie → nativer Player
 await p.evaluate(()=>Player.open({url:'https://appassets.androidplatform.net/media/0',name:'film.mkv',size:5,kind:'video'},{}));
 const pn=await p.evaluate(()=>__calls.filter(c=>c[0]==='playNative').length); console.log('playNative calls:',pn,'player active:',await p.evaluate(()=>Player.active));
 // Kino bleibt im Web-Player
 // Link-Dialog
 await p.click('#linkTile'); await p.fill('#linkIn','https://example.com/live/stream.m3u8'); await p.screenshot({path:S+'31_link.png'}); await p.press('#linkIn','Enter');
 console.log('openLink:',JSON.stringify(await p.evaluate(()=>__calls.filter(c=>c[0]==='openLink'))));
 await p.click('#linkTile'); await p.fill('#linkIn','youtube.com/watch?v=abc'); await p.click('#linkWeb');
 console.log('openLink2:',JSON.stringify(await p.evaluate(()=>__calls.filter(c=>c[0]==='openLink').slice(-1))));
 // 3D für alle Apps
 await p.click('#s3dTile'); await p.waitForTimeout(200); await p.screenshot({path:S+'32_screen3d.png'}); await p.click('#s3dGo');
 console.log('screen3D:',JSON.stringify(await p.evaluate(()=>__calls.filter(c=>c[0]==='screen3D'))));
 // Umwandeln (nativ)
 await p.click('[data-go=convert]'); await p.waitForTimeout(200);
 await p.evaluate(()=>Conv.setFile(new UrlFile('https://appassets.androidplatform.net/media/0','urlaub.mkv',800e6)));
 await p.waitForTimeout(200); await p.screenshot({path:S+'33_convert.png'});
 await p.click('#cvStart'); await p.evaluate(()=>onConvStatus(JSON.stringify({state:'run',p:0.42,msg:'37:48 / 1:30:00 · 54000 Bilder · Rest ca. 52:00'}))); await p.waitForTimeout(100);
 await p.screenshot({path:S+'34_convert_run.png'}); console.log('prog:',await p.evaluate(()=>{const e=document.querySelector('#cvProg'); return e.className+' '+JSON.stringify(e.getBoundingClientRect())+' '+e.textContent+' nr='+Conv.nativeRun;}));
 console.log('convertNative:',JSON.stringify(await p.evaluate(()=>__calls.filter(c=>c[0]==='convertNative'))));
 await p.click('#cvCancel'); console.log('cancel sent:',await p.evaluate(()=>__calls.some(c=>c[0]==='convertCancel')));
 await p.evaluate(()=>onConvStatus(JSON.stringify({state:'done',p:1,msg:'Fertig! Gespeichert in Filme/Duoscope/urlaub_3D_HSBS.mp4'}))); console.log('msg:',await p.textContent('#cvMsg'));
 await p.evaluate(()=>goBack());
 // Diashow: 2 Stereo-Fotos ins Album (ohne KI), Diashow starten → Menü aus
 await p.evaluate(async()=>{ for(let k=0;k<2;k++){ const c=document.createElement('canvas'); c.width=1600; c.height=450; const g=c.getContext('2d'); g.fillStyle=k?'#2a6':'#a26'; g.fillRect(0,0,1600,450); g.fillStyle='#fff'; g.font='120px sans-serif'; g.fillText('Foto '+(k+1),100,250); g.fillText('Foto '+(k+1),900,250);
   const img=await new Promise(r=>c.toBlob(r,'image/jpeg',0.9)); await DB.put({id:'t'+k,name:'f'+k+'_sbs.jpg',created:Date.now()+k,w:1600,h:450,layout:'sbs-half',scene:null,img,thumb:img}); } });
 await p.click('[data-go=album]'); await p.waitForTimeout(400); await p.click('#slideBtn'); await p.waitForTimeout(600);
 const hudOff=()=>p.evaluate(()=>[...document.querySelectorAll('#hud .h')].every(h=>h.classList.contains('off')));
 console.log('Diashow Start – Menü aus:',await hudOff(), 'slide:',await p.evaluate(()=>Player.slide));
 await p.screenshot({path:S+'35_slideshow.png'});
 await p.waitForTimeout(7600); console.log('Nach Bildwechsel – Menü aus:',await hudOff(),'idx',await p.evaluate(()=>Album.idx));
 await p.mouse.click(445,200); await p.waitForTimeout(450); console.log('Nach Tippen – Menü an:',!(await hudOff()));
 await p.waitForTimeout(4600); console.log('Nach 4,6 s – Menü wieder aus:',await hudOff());
 console.log('Fehler:',errs.length?errs:'keine');
 await b.close(); })().catch(e=>{ console.error(e); process.exit(1); });
