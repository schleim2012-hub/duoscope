// Galerie: eigener Medien-Browser (MediaStore über die Android-Brücke) mit Vorschaubildern, Alben und Datumsgruppen
'use strict';
const Gallery={items:null,purpose:'video',type:'v',bucket:'',sel:new Set(),shown:0,list:[],
  native(){ return !!(BR&&BR.queryMedia); },
  open(purpose){ this.purpose=purpose; this.sel.clear(); this.bucket='';
    this.type=purpose==='album'?'i':purpose==='vr'?'all':'v';
    const fixed=purpose==='album'||purpose==='convert'; $('#galType').classList.toggle('hidden',fixed);
    $('#galTitle').textContent=purpose==='album'?t('choosePhotos'):purpose==='convert'?t('chooseVideo'):t('gallery');
    go('gallery'); this.updAdd();
    const st=BR.mediaPermission(); if(st==='none'){ this.permUI(false); return; }
    this.load(st); },
  permUI(denied){ const m=$('#galMsg'); m.classList.remove('hidden'); $('#galGrid').innerHTML=''; $('#galBuckets').innerHTML='';
    m.innerHTML=`<span>${denied?t('permDenied'):t('permNeed')}</span><button class="pri" id="galPerm">${t('permBtn')}</button>`; $('#galPerm').onclick=()=>BR.requestMediaPermission(); },
  load(st){ const m=$('#galMsg'); m.classList.remove('hidden'); m.innerHTML=`<span>${t('loading')}</span>`; this.permSt=st;
    BR.queryMedia(this.purpose==='album'?'i':this.purpose==='convert'?'v':'all'); },
  onList(json,err){ let a=[]; try{ a=JSON.parse(json); }catch(e){} a.sort((x,y)=>y.date-x.date); this.items=a;
    const m=$('#galMsg'); if(this.permSt==='partial'){ m.classList.remove('hidden'); m.innerHTML=`<span>${t('permPartial')}</span><button class="ghost" id="galPerm">${t('permMore')}</button>`; $('#galPerm').onclick=()=>BR.requestMediaPermission(); }
    else if(!a.length){ m.classList.remove('hidden'); m.innerHTML=`<span>${t('noMedia')}${err?' ('+err+')':''}</span>`; } else m.classList.add('hidden');
    this.render(); },
  bucketOf(it){ return it.path||it.bucket||'?'; },
  bucketLabel(b){ const n=b.split('/'); if(n[0]==='DCIM'&&n[1]==='Camera') return '📷 '+(LANG==='de'?'Kamera':'Camera'); if(/^Download/i.test(b)) return '⬇ Download'; if(/Screenshots/i.test(b)) return '📱 Screenshots'; return '📁 '+(n.length>1?n.slice(-2).join('/'):b); },
  render(){
    const g=$('#galGrid'), all=this.items||[];
    const byType=all.filter(it=>this.type==='all'||it.t===this.type);
    // Alben-Leiste
    const counts=new Map(); for(const it of byType){ const b=this.bucketOf(it); const c=counts.get(b)||{n:0,d:0}; c.n++; c.d=Math.max(c.d,it.date); counts.set(b,c); }
    const bs=[...counts.entries()].sort((a,b)=>b[1].d-a[1].d); if(this.bucket&&!counts.has(this.bucket)) this.bucket='';
    $('#galBuckets').innerHTML=`<button data-b="" class="${this.bucket?'':'on'}">${t('allAlbums')}<em>${byType.length}</em></button>`+bs.map(([b,c])=>`<button data-b="${esc(b)}" class="${this.bucket===b?'on':''}">${esc(this.bucketLabel(b))}<em>${c.n}</em></button>`).join('');
    $$('#galType button').forEach(b=>b.classList.toggle('on',b.dataset.ty===this.type));
    this.list=byType.filter(it=>!this.bucket||this.bucketOf(it)===this.bucket);
    g.innerHTML=''; this.shown=0; this.lastHead=''; this.more(); g.parentElement.scrollTop=0; },
  head(d){ const now=new Date(), x=new Date(d); const day=k=>new Date(k.getFullYear(),k.getMonth(),k.getDate()).getTime(); const diff=(day(now)-day(x))/864e5;
    if(diff<1) return t('today'); if(diff<2) return t('yesterday'); if(diff<7) return t('thisWeek');
    return x.toLocaleDateString(LANG,{month:'long',year:'numeric'}); },
  more(){ const g=$('#galGrid'); const end=Math.min(this.list.length,this.shown+240); let html='';
    for(let i=this.shown;i<end;i++){ const it=this.list[i]; const h=this.head(it.date); if(h!==this.lastHead){ html+=`<h4>${esc(h)}</h4>`; this.lastHead=h; }
      const key=it.t+it.id; html+=`<div class="gi${this.sel.has(key)?' sel':''}" data-i="${i}"><img loading="lazy" decoding="async" src="${it.thumb}" onload="this.classList.add('ok')" alt="">${it.t==='v'?`<span class="dur">▶ ${fmtT((it.dur||0)/1000)}</span>`:''}<span class="nm">${esc(it.name||'')}</span></div>`; }
    this.shown=end; const old=g.querySelector('.sentinel'); if(old) old.remove(); g.insertAdjacentHTML('beforeend',html);
    if(this.shown<this.list.length){ const s=document.createElement('div'); s.className='sentinel'; s.style.gridColumn='1/-1'; s.style.height='2px'; g.appendChild(s);
      (this.io||(this.io=new IntersectionObserver(es=>{ if(es.some(e=>e.isIntersecting)) this.more(); },{root:$('#gallery'),rootMargin:'800px'}))).observe(s); } },
  updAdd(){ const b=$('#galAdd'); b.classList.toggle('hidden',this.purpose!=='album'||!this.sel.size); b.textContent=`＋ ${t('addN')} (${this.sel.size})`; },
  async tap(i,el){ const it=this.list[i]; if(!it) return;
    if(this.purpose==='album'){ const k=it.t+it.id; if(this.sel.has(k)) this.sel.delete(k); else this.sel.add(k); el.classList.toggle('sel',this.sel.has(k)); this.updAdd(); return; }
    const m=JSON.parse(BR.openMedia(it.t,it.id)); if(!m) return; const name=it.name||m.name;
    if(this.purpose==='convert'){ goBack(); Conv.setFile(new UrlFile(m.url,name,it.size||m.size)); return; }
    const kind=it.t==='i'?'image':'video';
    Player.open({url:m.url,name,size:it.size||m.size,kind},{want:this.purpose==='vr'?'vr':null,scene:this.purpose==='cinema'?'cinema':undefined}); },
  async addSelected(){ const keys=[...this.sel]; const its=(this.items||[]).filter(it=>keys.includes(it.t+it.id)); goBack();
    const files=[]; for(const it of its){ const m=JSON.parse(BR.openMedia(it.t,it.id)); if(m) files.push({url:m.url,name:it.name||m.name}); }
    Album.addFiles(files.map(f=>({name:f.name,lazy:()=>fetch(f.url).then(r=>r.blob())}))); },
  other(){ const p=this.purpose; goBack();
    if(p==='album') Album.add(true); else if(p==='convert') Conv.pick(true); else pickAndPlay(p,true); }
};
// Datei-Ersatz für große Videos: liest Bereiche per Range-Anfrage (für die Umwandlung)
class UrlFile{ constructor(url,name,size){ this.url=url; this.name=name; this.size=size; this.type='video/mp4'; }
  slice(a,b){ const url=this.url, end=Math.min(this.size,b)-1; return {arrayBuffer:async()=>{ const r=await fetch(url,{headers:{Range:`bytes=${a}-${end}`}}); const ab=await r.arrayBuffer(); if(r.status===200&&a>0) return ab.slice(a,end+1); return ab; }}; } }
function esc(s){ return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
window.onMediaList=(j,e)=>Gallery.onList(j,e);
window.onMediaPermission=st=>{ if(!$('#gallery').classList.contains('on')) return; if(st==='none') Gallery.permUI(true); else Gallery.load(st); };
document.addEventListener('DOMContentLoaded',()=>{});
(function(){
  $('#galGrid').addEventListener('click',e=>{ const g=e.target.closest('.gi'); if(g) Gallery.tap(+g.dataset.i,g); });
  $('#galBuckets').addEventListener('click',e=>{ const b=e.target.closest('[data-b]'); if(b){ Gallery.bucket=b.dataset.b; Gallery.render(); } });
  $('#galType').addEventListener('click',e=>{ const b=e.target.closest('[data-ty]'); if(b){ Gallery.type=b.dataset.ty; Gallery.render(); } });
  $('#galOther').onclick=()=>Gallery.other(); $('#galAdd').onclick=()=>Gallery.addSelected();
  applyI18n($('#gallery'));
})();
