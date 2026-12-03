const pw=require('/usr/local/lib/pnpm/5/.pnpm/playwright-core@1.59.1/node_modules/playwright-core');
(async()=>{ const b=await pw.chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const ctx=await b.newContext({viewport:{width:891,height:411},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'de-DE'});
 await ctx.addInitScript(()=>{ const now=Date.now(); const items=[]; const B=[['Movies/youcut','v'],['DCIM/Camera','v'],['DCIM/Camera','i'],['Download','v'],['Pictures/Screenshots','i'],['Movies/Filme','v']];
  for(let k=0;k<40;k++){ const [p,t]=B[k%B.length]; items.push({t,id:k+1,name:(p.includes('youcut')?'YouCut_20261'+(100+k)+'_'+(1e5+k*137):p.includes('Camera')?(t==='v'?'VID_':'IMG_')+'2026112'+(k%9)+'_1830'+k:'Datei_'+k)+(t==='v'?'.mp4':'.jpg'),date:now-k*k*3600e3*2,size:t==='v'?582106:48385,mime:t==='v'?'video/mp4':'image/jpeg',w:1920,h:1080,bucket:p.split('/').pop(),path:p,dur:t==='v'?(15000+k*61000):0,thumb:'/test/th_'+(k%6)+'.jpg'}); }
  window.Android={ displayInfo:()=> 'null', takeExternalMedia:()=>'[]', mediaPermission:()=>window.__perm||'none', requestMediaPermission:()=>{ window.__perm='full'; setTimeout(()=>onMediaPermission('full'),100); },
   queryMedia:k=>setTimeout(()=>onMediaList(JSON.stringify(items.filter(x=>k==='all'||x.t===k)),''),150),
   openMedia:(t,id)=>JSON.stringify(t==='v'?{url:'/test/clip.mp4',name:'clip.mp4',mime:'video/mp4',size:582106}:{url:'/test/photo.jpg',name:'photo.jpg',mime:'image/jpeg',size:48385}),
   status:()=>{}, startPresentation:()=>{}, stopPresentation:()=>{}, saveBegin:()=>1, saveChunk:()=>true, saveEnd:()=>'Bilder/Duoscope/x.jpg' }; });
 const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{ if(m.type()==='error'&&!m.text().includes('404')) errs.push(m.text()); });
 await p.goto('http://localhost:18720/index.html'); await p.waitForTimeout(500);
 await p.click('[data-pick=video]'); await p.waitForTimeout(400); await p.screenshot({path:'/workspace/duoscope/shots/20_gallery_perm.png'});
 await p.click('#galPerm'); await p.waitForTimeout(1200); await p.screenshot({path:'/workspace/duoscope/shots/21_gallery.png'});
 await p.click('#galBuckets [data-b="Movies/youcut"]'); await p.waitForTimeout(500); await p.screenshot({path:'/workspace/duoscope/shots/22_gallery_youcut.png'});
 await p.click('#galGrid .gi'); await p.waitForTimeout(1500); console.log('player',await p.evaluate(()=>[Player.active,Player.name,Player.el&&Player.el.videoWidth]));
 await p.evaluate(()=>goBack()); await p.waitForTimeout(300); console.log('back on',await p.evaluate(()=>document.querySelector('.screen.on').id));
 await p.evaluate(()=>{ goBack(); go('album'); }); await p.click('#addPhotos'); await p.waitForTimeout(800);
 const gs=await p.$$('#galGrid .gi'); await gs[0].click(); await gs[1].click(); await p.screenshot({path:'/workspace/duoscope/shots/23_gallery_album_select.png'});
 await p.click('#galAdd'); await p.waitForFunction(()=>document.querySelectorAll('#grid .ph').length>=2,null,{timeout:90000}); console.log('album ok');
 await p.evaluate(()=>{ goBack(); go('convert'); }); await p.click('#cvPick'); await p.waitForTimeout(800); await p.click('#galGrid .gi'); await p.waitForTimeout(1500); console.log('conv',await p.textContent('#cvInfo'),await p.textContent('#cvMsg'));
 console.log('errs',errs); await b.close(); })();
