const http=require('http'),fs=require('fs'),path=require('path');
const root='/workspace/duoscope/www', T='/workspace/duoscope/test';
const mt={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.onnx':'application/octet-stream'};
http.createServer((q,r)=>{ let p=decodeURIComponent(q.url.split('?')[0]); if(p==='/') p='/index.html'; let f=p.startsWith('/test/')?path.join(T,p.slice(6)):path.join(root,p);
 fs.stat(f,(e,st)=>{ if(e){ console.log('404',p); r.writeHead(404); return r.end(); } const h={'Content-Type':mt[path.extname(f)]||'application/octet-stream','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin','Accept-Ranges':'bytes'};
  const rg=q.headers.range; if(rg){ const [a,b]=rg.slice(6).split('-'); const s=+a, en=b?+b:st.size-1; h['Content-Range']=`bytes ${s}-${en}/${st.size}`; h['Content-Length']=en-s+1; r.writeHead(206,h); fs.createReadStream(f,{start:s,end:en}).pipe(r); }
  else { h['Content-Length']=st.size; r.writeHead(200,h); fs.createReadStream(f).pipe(r); } }); }).listen(18720);
