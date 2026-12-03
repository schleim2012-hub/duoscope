// Duoscope – Stereo-Renderer (WebGL2). Ein Decoder, eine Textur-Kopie pro Frame, GPU zeichnet beide Augen.
'use strict';
(function(){
const VS2D = `#version 300 es
in vec2 aPos; uniform vec4 uRect; out vec2 vUV;
void main(){ vUV=vec2(aPos.x*0.5+0.5, 0.5-aPos.y*0.5); gl_Position=vec4(uRect.xy+aPos*uRect.zw,0.,1.); }`;
const VS3D = `#version 300 es
in vec3 aPos; in vec2 aUV; uniform mat4 uMVP; out vec2 vUV; out vec3 vW;
void main(){ vUV=aUV; vW=aPos; gl_Position=uMVP*vec4(aPos,1.); }`;
// Gemeinsame Abtast-Funktionen: Quellformat (mono/SBS/TB), Tiefe (aus/leicht/KI)
const COMMON = `
precision highp float;
uniform sampler2D uTex, uDepth, uLow;
uniform int uLayout;      // 0 mono, 1 SBS, 2 TB
uniform float uEyeSel;    // 0 links, 1 rechts (für Stereo-Quellen)
uniform float uShift;     // -1..1 Augenposition für Tiefe
uniform int uDepthMode;   // 0 aus, 1 leicht, 2 KI
uniform float uStrength, uFocus, uBright;
uniform vec4 uCrop;       // Zoom/Crop: x0,y0,w,h innerhalb des Augenbilds
vec2 layoutUV(vec2 uv){
  if(uLayout==1) return vec2(uv.x*0.5+uEyeSel*0.5, uv.y);
  if(uLayout==2) return vec2(uv.x, uv.y*0.5+uEyeSel*0.5);
  return uv;
}
float depthAt(vec2 uv){
  if(uDepthMode==2) return texture(uDepth, uv).r;
  vec3 c=texture(uLow, uv).rgb;
  float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b));
  float sat=(mx-mn)/(mx+0.05);
  float ground=smoothstep(0.15,1.0,uv.y);
  float center=1.0-length((uv-vec2(0.5,0.55))*vec2(1.2,1.6));
  return clamp(0.55*ground+0.25*sat+0.2*center,0.,1.);
}
vec4 contentAt(vec2 uv){
  uv=uCrop.xy+uv*uCrop.zw;
  if(uDepthMode>0 && uLayout==0){
    vec2 p=uv;
    for(int i=0;i<4;i++){ float d=depthAt(p); p.x=uv.x+uShift*uStrength*(d-uFocus); }
    uv=p;
  }
  uv=clamp(uv,vec2(0.0005),vec2(0.9995));
  vec4 c=texture(uTex, layoutUV(uv));
  c.rgb*=uBright; return vec4(c.rgb,1.);
}`;
const FS_CONTENT = `#version 300 es
${COMMON}
in vec2 vUV; out vec4 o;
uniform float uEdge;
void main(){ vec4 c=contentAt(vUV);
  float e=uEdge>0.? smoothstep(0.,uEdge,min(min(vUV.x,1.-vUV.x),min(vUV.y,1.-vUV.y))) : 1.;
  o=vec4(c.rgb*e,1.); }`;
// Kinoleinwand im 3D-Saal (leichte Rundung der Ecken + Lichtabfall)
const FS_SCREEN = `#version 300 es
${COMMON}
in vec2 vUV; in vec3 vW; out vec4 o;
void main(){ vec4 c=contentAt(vUV); float e=smoothstep(0.,0.004,min(min(vUV.x,1.-vUV.x),min(vUV.y,1.-vUV.y))); o=vec4(c.rgb*e,1.); }`;
// 360°/180° Kugel: Strahl pro Pixel -> Equirektangular
const FS_SPHERE = `#version 300 es
${COMMON}
in vec2 vUV; out vec4 o;
uniform mat3 uRot; uniform float uTanX, uTanY; uniform int uSphere; // 1=360, 2=180
const float PI=3.14159265;
void main(){
  vec2 n=vec2(vUV.x*2.-1., 1.-vUV.y*2.);
  vec3 d=normalize(uRot*vec3(n.x*uTanX, n.y*uTanY, -1.));
  float lon=atan(d.x,-d.z), lat=asin(clamp(d.y,-1.,1.));
  vec2 uv;
  if(uSphere==1) uv=vec2(0.5+lon/(2.*PI), 0.5-lat/PI);
  else { if(abs(lon)>PI*0.5){ o=vec4(0.,0.,0.,1.); return; } uv=vec2(0.5+lon/PI, 0.5-lat/PI); }
  uv=fract(vec2(uv.x,0.))+vec2(0.,uv.y);
  vec4 c=texture(uTex, layoutUV(clamp(uv,vec2(0.0005),vec2(0.9995))));
  o=vec4(c.rgb*uBright,1.);
}`;
// Kinosaal: Wände/Sitze werden vom Leinwandlicht angestrahlt
const VS_ROOM = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec3 aCol; uniform mat4 uMVP; out vec3 vN; out vec3 vC; out vec3 vW;
void main(){ vN=aNor; vC=aCol; vW=aPos; gl_Position=uMVP*vec4(aPos,1.); }`;
const FS_ROOM = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vC; in vec3 vW; out vec4 o;
uniform sampler2D uLow; uniform vec3 uScrC; uniform vec2 uScrS; uniform float uBright;
void main(){
  vec3 glow=textureLod(uLow, vec2(0.5), 8.0).rgb;
  vec3 tl=textureLod(uLow, vec2(0.2,0.5), 6.0).rgb, tr=textureLod(uLow, vec2(0.8,0.5), 6.0).rgb;
  vec3 L=uScrC-vW; float dist=length(L); L/=dist;
  float facing=(max(dot(normalize(vN),L),0.)*0.7+0.3)*max(dot(-L,vec3(0.,0.,1.)),0.);
  float side=clamp((vW.x-uScrC.x)/uScrS.x*0.5+0.5,0.,1.);
  vec3 light=mix(tl,tr,side)*0.5+glow*0.5;
  float area=uScrS.x*uScrS.y;
  vec3 col=vC*(0.05+light*facing*area/(dist*dist+4.)*2.6);
  col+=vC*light*0.5*exp(-dist/5.);
  if(vC.g>1.5) col=vec3(0.1,0.9,0.3); // Notausgang-Schild
  if(vC.r>1.5) col=vec3(1.,0.65,0.25)*0.6; // Stufenlicht
  o=vec4(col*uBright,1.);
}`;
const FS_ANA = `#version 300 es
precision highp float; in vec2 vUV; out vec4 o; uniform sampler2D uL, uR;
void main(){ vec3 l=texture(uL,vec2(vUV.x,1.-vUV.y)).rgb, r=texture(uR,vec2(vUV.x,1.-vUV.y)).rgb;
  // Dubois-ähnliche Mischung für Rot/Cyan
  vec3 c=vec3(dot(l,vec3(0.299,0.587,0.114)), r.g, r.b); // Halbfarb-Anaglyphe
  o=vec4(clamp(c,0.,1.),1.); }`;
const FS_OVERLAY = `#version 300 es
precision highp float; in vec2 vUV; out vec4 o; uniform sampler2D uTex;
void main(){ o=texture(uTex,vUV); }`;

function mat4mul(a,b){ const o=new Float32Array(16); for(let i=0;i<4;i++)for(let j=0;j<4;j++){ let s=0; for(let k=0;k<4;k++) s+=a[k*4+j]*b[i*4+k]; o[i*4+j]=s; } return o; }
function persp(fovy,asp,n,f){ const t=1/Math.tan(fovy/2); return new Float32Array([t/asp,0,0,0, 0,t,0,0, 0,0,(f+n)/(n-f),-1, 0,0,2*f*n/(n-f),0]); }
function rotYXZ(yaw,pitch,roll){ // Rotationsmatrix (Spalten-Major, 3x3) für Blickrichtung
  const cy=Math.cos(yaw), sy=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch), cr=Math.cos(roll), sr=Math.sin(roll);
  // R = Ry(yaw)*Rx(pitch)*Rz(roll)
  const Ry=[cy,0,-sy, 0,1,0, sy,0,cy], Rx=[1,0,0, 0,cp,sp, 0,-sp,cp], Rz=[cr,sr,0, -sr,cr,0, 0,0,1];
  return m3mul(m3mul(Ry,Rx),Rz);
}
function m3mul(a,b){ const o=new Array(9); for(let c=0;c<3;c++)for(let r=0;r<3;r++){ let s=0; for(let k=0;k<3;k++) s+=a[k*3+r]*b[c*3+k]; o[c*3+r]=s; } return o; }
function viewFrom(R,eye){ // R: Kamera->Welt (3x3), eye: Position
  const m=new Float32Array(16);
  m[0]=R[0]; m[4]=R[1]; m[8]=R[2];
  m[1]=R[3]; m[5]=R[4]; m[9]=R[5];
  m[2]=R[6]; m[6]=R[7]; m[10]=R[8];
  m[12]=-(m[0]*eye[0]+m[4]*eye[1]+m[8]*eye[2]);
  m[13]=-(m[1]*eye[0]+m[5]*eye[1]+m[9]*eye[2]);
  m[14]=-(m[2]*eye[0]+m[6]*eye[1]+m[10]*eye[2]);
  m[15]=1; return m;
}

class StereoRenderer{
  constructor(canvas, opts={}){
    this.c=canvas; this.offscreen=!!opts.offscreen;
    this.o={ output:'auto', layout:'mono', scene:'screen', depthMode:0, strength:0.035, focus:0.35, dist:0.012,
      size:0.92, seat:0.5, fov:90, bright:1, swap:false, zoom:1, wiggle:false, ipd:0.064, edge:0 };
    this.view={yaw:0,pitch:0,roll:0};
    this.srcW=16; this.srcH=9; this.hasSrc=false; this.sub=null; this.subTex=null;
    this.lost=false;
    canvas.addEventListener('webglcontextlost',e=>{ e.preventDefault(); this.lost=true; });
    canvas.addEventListener('webglcontextrestored',()=>{ this.lost=false; this.init(); if(this.onRestored) this.onRestored(); });
    this.init();
  }
  init(){
    const gl=this.gl=this.c.getContext('webgl2',{antialias:false,alpha:false,preserveDrawingBuffer:!!this.offscreen,powerPreference:'high-performance',desynchronized:false});
    if(!gl) throw new Error('WebGL2 nicht verfügbar');
    const P=(vs,fs)=>{ const p=gl.createProgram(); for(const [t,s] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){ const sh=gl.createShader(t); gl.shaderSource(sh,s); gl.compileShader(sh); if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p,sh); }
      gl.bindAttribLocation(p,0,'aPos'); gl.bindAttribLocation(p,1,'aUV'); gl.bindAttribLocation(p,2,'aCol'); gl.bindAttribLocation(p,1,'aNor');
      gl.linkProgram(p); if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u={}; const n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS); for(let i=0;i<n;i++){ const a=gl.getActiveUniform(p,i); u[a.name]=gl.getUniformLocation(p,a.name); } return {p,u}; };
    this.pContent=P(VS2D,FS_CONTENT); this.pSphere=P(VS2D,FS_SPHERE); this.pScreen=P(VS3D,FS_SCREEN); this.pRoom=P(VS_ROOM,FS_ROOM); this.pAna=P(VS2D,FS_ANA); this.pOver=P(VS2D,FS_OVERLAY);
    // Fullscreen-Quad
    this.quad=gl.createVertexArray(); gl.bindVertexArray(this.quad);
    const qb=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,qb); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    const mk=(filter,mip)=>{ const t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:filter); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE); return t; };
    this.mk=mk;
    this.tex=mk(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));
    this.depthTex=mk(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,1,1,0,gl.RED,gl.UNSIGNED_BYTE,new Uint8Array([90]));
    // Niedrig aufgelöste Kopie (Heuristik-Tiefe + Saal-Licht), mit Mipmaps
    this.lowW=128; this.lowH=72;
    this.lowTex=mk(gl.LINEAR,true); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,this.lowW,this.lowH,0,gl.RGBA,gl.UNSIGNED_BYTE,null); gl.generateMipmap(gl.TEXTURE_2D);
    this.lowFB=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,this.lowFB); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.lowTex,0);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    this.eyeFB=null; this.room=null; this.buildRoom();
    this.depthW=1; this.depthH=1;
  }
  // ---------- Quellen ----------
  setSourceSize(w,h){ this.srcW=w||16; this.srcH=h||9; }
  upload(el){ // Video, Bild, Canvas oder VideoFrame
    if(this.lost) return; const gl=this.gl;
    gl.bindTexture(gl.TEXTURE_2D,this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,el);
    this.hasSrc=true; if(this.o.depthMode===1||this.o.scene==='cinema'||this.lowDirty){ this.updateLow(); this.lowDirty=false; } else this.lowDirty=true;
  }
  updateLow(){ const gl=this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER,this.lowFB); gl.viewport(0,0,this.lowW,this.lowH);
    this.useContent(this.pContent,{eyeSel:0,shift:0,depth:0,layoutOverride:this.o.layout==='mono'?0:this.layoutCode()}); gl.uniform4f(this.pContent.u.uRect,0,0,1,1); gl.uniform1f(this.pContent.u.uEdge,0);
    gl.uniform4f(this.pContent.u.uCrop,0,0,1,1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,this.depthTex); // keine Rückkopplung mit lowTex
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.bindTexture(gl.TEXTURE_2D,this.lowTex); gl.generateMipmap(gl.TEXTURE_2D); }
  setDepth(u8,w,h){ if(this.lost) return; const gl=this.gl; gl.bindTexture(gl.TEXTURE_2D,this.depthTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT,1); gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,w,h,0,gl.RED,gl.UNSIGNED_BYTE,u8); gl.pixelStorei(gl.UNPACK_ALIGNMENT,4); this.depthW=w; this.depthH=h; }
  setSubtitle(canvas){ const gl=this.gl; if(!canvas){ this.sub=null; return; } if(!this.subTex) this.subTex=this.mk(gl.LINEAR); gl.bindTexture(gl.TEXTURE_2D,this.subTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false); this.sub={w:canvas.width,h:canvas.height}; }
  layoutCode(){ const l=this.o.layout; return l.startsWith('sbs')?1:l.startsWith('tb')?2:0; }
  contentAspect(){ const l=this.o.layout, a=this.srcW/this.srcH; if(l==='sbs-full') return a/2; if(l==='tb-full') return a*2; return a; }
  // ---------- Ausgabe-Layout ----------
  outputMode(){ // 'half' | 'full' | '2d' | 'anaglyph' | 'wiggle'
    const o=this.o.output; if(o!=='auto') return o;
    return (this.c.width/this.c.height>=3.0)?'full':'half';
  }
  eyes(){
    const W=this.c.width, H=this.c.height, m=this.outputMode();
    if(m==='half'||m==='full'){ const w=Math.floor(W/2); const asp=(m==='half'?2*w:w)/H;
      return [{x:0,y:0,w,h:H,asp,side:-1},{x:w,y:0,w:W-w,h:H,asp,side:1}]; }
    return [{x:0,y:0,w:W,h:H,asp:W/H,side:0}];
  }
  useContent(prog,{eyeSel,shift,depth,layoutOverride}){
    const gl=this.gl,u=prog.u; gl.useProgram(prog.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,this.tex); gl.uniform1i(u.uTex,0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,this.depthTex); gl.uniform1i(u.uDepth,1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,this.lowTex); if(u.uLow) gl.uniform1i(u.uLow,2);
    gl.uniform1i(u.uLayout, layoutOverride!=null?layoutOverride:this.layoutCode());
    gl.uniform1f(u.uEyeSel,eyeSel); gl.uniform1f(u.uShift,shift);
    gl.uniform1i(u.uDepthMode,depth); gl.uniform1f(u.uStrength,this.o.strength); gl.uniform1f(u.uFocus,this.o.focus);
    gl.uniform1f(u.uBright,this.o.bright);
    const z=this.o.zoom||1; if(u.uCrop) gl.uniform4f(u.uCrop,0.5-0.5/z,0.5-0.5/z,1/z,1/z);
    gl.bindVertexArray(this.quad);
  }
  // ---------- Zeichnen ----------
  render(t){
    if(this.lost) return; const gl=this.gl; const m=this.outputMode();
    gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,this.c.width,this.c.height); gl.clearColor(0,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT);
    if(!this.hasSrc) return;
    if(this.lowDirty&&(this.o.depthMode===1||this.o.scene==='cinema')){ this.updateLow(); this.lowDirty=false; gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,this.c.width,this.c.height); }
    if(m==='anaglyph'){ this.renderAnaglyph(); return; }
    const E=this.eyes();
    for(const e of E){
      let side=e.side;
      if(m==='wiggle'||m==='2d'){ side = m==='wiggle' ? (this.o.layout==='mono' ? Math.sin((t||performance.now())/1000*Math.PI*2*0.9) : ((Math.floor((t||performance.now())/140)%2)?1:-1)) : 0; }
      if(this.o.swap && (m==='half'||m==='full')) side=-side;
      this.drawEye(e,side,m);
    }
  }
  drawEye(e,side,m){
    const gl=this.gl; gl.viewport(e.x,e.y,e.w,e.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(e.x,e.y,e.w,e.h);
    const sc=this.o.scene, eyeSel=side>0?1:0;
    const depth=(this.o.layout==='mono')?this.o.depthMode:0;
    if(sc==='screen'){
      const A=this.contentAspect(), EA=e.asp; let w=1,h=1; if(A>EA) h=EA/A; else w=A/EA;
      const s=this.o.size; w*=s; h*=s;
      const dx=side*this.o.dist; // Versatz: positiv = Leinwand weiter weg
      this.useContent(this.pContent,{eyeSel,shift:side,depth});
      gl.uniform4f(this.pContent.u.uRect,dx,0,w,h); gl.uniform1f(this.pContent.u.uEdge,this.o.edge);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      if(this.sub&&this.subTex){ this.drawSub2D(dx,h,w,e.asp); }
    } else if(sc==='sphere360'||sc==='sphere180'){
      this.useContent(this.pSphere,{eyeSel,shift:0,depth:0});
      const u=this.pSphere.u; const fy=this.o.fov*Math.PI/180; const ty=Math.tan(fy/2);
      gl.uniform1f(u.uTanY,ty); gl.uniform1f(u.uTanX,ty*e.asp);
      gl.uniformMatrix3fv(u.uRot,false,new Float32Array(rotYXZ(this.view.yaw,this.view.pitch,this.view.roll)));
      gl.uniform1i(u.uSphere,sc==='sphere360'?1:2); gl.uniform4f(u.uRect,0,0,1,1);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    } else if(sc==='cinema'){
      this.drawCinema(e,side,eyeSel,depth);
    }
    gl.disable(gl.SCISSOR_TEST);
  }
  drawSub2D(dx,h,w,asp){ const gl=this.gl; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.pOver.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,this.subTex); gl.uniform1i(this.pOver.u.uTex,0);
    const sw=Math.min(0.95,w*0.95), sh=sw*asp*this.sub.h/this.sub.w;
    gl.uniform4f(this.pOver.u.uRect,dx,-h+sh*1.1,sw,sh); gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP,0,4); gl.disable(gl.BLEND); }
  // ---------- Kino ----------
  screenGeom(){ const A=this.contentAspect(); const W=Math.min(13,7.4*A)*this.o.size/0.92, H=W/A; return {W,H,cx:0,cy:1.5+H/2,z:-16}; }
  buildRoom(){
    const gl=this.gl; const P=[],N=[],C=[];
    const box=(x0,y0,z0,x1,y1,z1,col,inside)=>{ const f=(a,b,c,d,n)=>{ for(const v of [a,b,c,a,c,d]){ P.push(...v); N.push(...n); C.push(...col); } };
      const s=inside?-1:1;
      f([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[0,0,s]); f([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[0,0,-s]);
      f([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],[0,s,0]); f([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[0,-s,0]);
      f([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[s,0,0]); f([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[-s,0,0]); };
    // Saal: 26 breit, 11 hoch, von z=-17 bis z=12
    box(-13,0,-17.2,13,11,12,[0.34,0.30,0.32],true);
    // Wandpaneele (Akustik) seitlich
    for(let z=-14;z<11;z+=3.2){ box(-12.95,2,z,-12.7,9,z+2.6,[0.55,0.12,0.15]); box(12.7,2,z,12.95,9,z+2.6,[0.55,0.12,0.15]); }
    // Bühne vor der Leinwand
    box(-11,0,-17,11,0.9,-14.2,[0.25,0.25,0.28]);
    // Rahmen der Leinwand (schwarz) – wird bei Größe in drawCinema nicht verändert
    // Stufen + Sitzreihen
    for(let r=0;r<11;r++){
      const z=-9+r*1.9, y=r*0.42;
      box(-12,0,z-0.95,12,y,z+0.95,[0.22,0.18,0.2]);
      box(-12,y,z+0.86,-11.6,y+0.04,z+0.95,[2,0.5,0.2]); box(11.6,y,z+0.86,12,y+0.04,z+0.95,[2,0.5,0.2]);
      for(let s=-8;s<=8;s++){ const x=s*1.15;
        box(x-0.5,y+0.42,z-0.25,x+0.5,y+0.62,z+0.35,[0.85,0.12,0.16]);
        box(x-0.5,y+0.62,z+0.3,x+0.5,y+1.45,z+0.48,[0.75,0.1,0.14]);
        box(x-0.58,y,z-0.25,x-0.5,y+0.85,z+0.45,[0.25,0.25,0.27]); }
    }
    // Vorhänge links/rechts der Leinwand + Deckenleiste
    for(const sx of [-1,1]){ for(let k=0;k<6;k++){ const x0=sx*(6.9+k*0.45), x1=x0+sx*0.45, zz=-16.4+((k%2)?0.12:0);
      box(Math.min(x0,x1),0.9,zz,Math.max(x0,x1),10.6,zz+0.2,[0.62,0.07,0.1]); } }
    box(-9.6,10.2,-16.6,9.6,11,-15.9,[0.5,0.06,0.09]);
    box(-6.9,0.9,-16.25,6.9,1.45,-16.05,[0.05,0.05,0.06]);
    // Notausgang-Schilder
    box(-12.9,7.6,9,-12.85,8.1,10.2,[0.1,2,0.3]); box(12.85,7.6,9,12.9,8.1,10.2,[0.1,2,0.3]);
    const vao=gl.createVertexArray(); gl.bindVertexArray(vao);
    const buf=(arr,loc,n)=>{ const b=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,n,gl.FLOAT,false,0,0); };
    buf(P,0,3); buf(N,1,3); buf(C,2,3);
    this.room={vao,n:P.length/3};
    this.scrVao=gl.createVertexArray(); gl.bindVertexArray(this.scrVao);
    this.scrBuf=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,this.scrBuf); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(20),gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12);
    gl.bindVertexArray(null);
  }
  seatPos(){ const r=Math.round(this.o.seat*10); const z=-9+r*1.9, y=r*0.42; return [0,y+1.25,z+0.2]; }
  drawCinema(e,side,eyeSel,depth){
    const gl=this.gl; const S=this.screenGeom();
    const base=this.seatPos(); const aim=Math.atan2(S.cy-base[1],base[2]-S.z);
    const R=rotYXZ(this.view.yaw,this.view.pitch+aim,this.view.roll); const off=side*this.o.ipd/2;
    const eye=[base[0]+R[0]*off,base[1]+R[1]*off,base[2]+R[2]*off];
    const V=viewFrom(R,eye), Pm=persp(this.o.fov*Math.PI/180,e.asp,0.1,80), MVP=mat4mul(Pm,V);
    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    // Saal
    gl.useProgram(this.pRoom.p); const u=this.pRoom.u;
    gl.uniformMatrix4fv(u.uMVP,false,MVP); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D,this.lowTex); gl.uniform1i(u.uLow,2);
    gl.uniform3f(u.uScrC,S.cx,S.cy,S.z); gl.uniform2f(u.uScrS,S.W,S.H); gl.uniform1f(u.uBright,this.o.bright);
    gl.bindVertexArray(this.room.vao); gl.drawArrays(gl.TRIANGLES,0,this.room.n);
    // Leinwand
    const x0=-S.W/2,x1=S.W/2,y0=S.cy-S.H/2,y1=S.cy+S.H/2,z=S.z;
    gl.bindBuffer(gl.ARRAY_BUFFER,this.scrBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,new Float32Array([x0,y0,z,0,1, x1,y0,z,1,1, x0,y1,z,0,0, x1,y1,z,1,0]));
    this.useContent(this.pScreen,{eyeSel,shift:side,depth});
    gl.uniformMatrix4fv(this.pScreen.u.uMVP,false,MVP);
    gl.bindVertexArray(this.scrVao); gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    gl.disable(gl.DEPTH_TEST);
    if(this.sub&&this.subTex){ // Untertitel knapp unter der Leinwand-Unterkante, auf Leinwandtiefe
      const sw=S.W*0.9, sh=sw*this.sub.h/this.sub.w; const yy0=y0+0.2, yy1=yy0+sh;
      gl.bufferSubData(gl.ARRAY_BUFFER,0,new Float32Array([-sw/2,yy0,z+0.05,0,1, sw/2,yy0,z+0.05,1,1, -sw/2,yy1,z+0.05,0,0, sw/2,yy1,z+0.05,1,0]));
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,this.subTex);
      gl.useProgram(this.pOver3D||(this.pOver3D=this.mkOver3D())); gl.uniformMatrix4fv(this.pOver3D.u.uMVP,false,MVP); gl.uniform1i(this.pOver3D.u.uTex,0);
      gl.bindVertexArray(this.scrVao); gl.drawArrays(gl.TRIANGLE_STRIP,0,4); gl.disable(gl.BLEND);
    }
  }
  mkOver3D(){ const gl=this.gl; const fs=`#version 300 es
precision highp float; in vec2 vUV; in vec3 vW; out vec4 o; uniform sampler2D uTex; void main(){ o=texture(uTex,vUV); }`;
    const p=gl.createProgram(); for(const [t,s] of [[gl.VERTEX_SHADER,VS3D],[gl.FRAGMENT_SHADER,fs]]){ const sh=gl.createShader(t); gl.shaderSource(sh,s); gl.compileShader(sh); gl.attachShader(p,sh); }
    gl.bindAttribLocation(p,0,'aPos'); gl.bindAttribLocation(p,1,'aUV'); gl.linkProgram(p); return {p,u:{uMVP:gl.getUniformLocation(p,'uMVP'),uTex:gl.getUniformLocation(p,'uTex')}}; }
  // ---------- Rot/Cyan ----------
  renderAnaglyph(){
    const gl=this.gl, W=this.c.width, H=this.c.height;
    if(!this.eyeFB||this.eyeFB.w!==W||this.eyeFB.h!==H){
      const mkfb=()=>{ const t=this.mk(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,W,H,0,gl.RGBA,gl.UNSIGNED_BYTE,null); const f=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,f); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
        const rb=gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER,rb); gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,W,H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb); return {t,f}; };
      this.eyeFB={w:W,h:H,L:mkfb(),R:mkfb()};
    }
    for(const [k,side] of [['L',-1],['R',1]]){ gl.bindFramebuffer(gl.FRAMEBUFFER,this.eyeFB[k].f); gl.viewport(0,0,W,H); gl.clearColor(0,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      this.drawEyeFB({x:0,y:0,w:W,h:H,asp:W/H}, this.o.swap?-side:side); }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,W,H); gl.useProgram(this.pAna.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,this.eyeFB.L.t); gl.uniform1i(this.pAna.u.uL,0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,this.eyeFB.R.t); gl.uniform1i(this.pAna.u.uR,1);
    gl.uniform4f(this.pAna.u.uRect,0,0,1,1); gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  drawEyeFB(e,side){ this.drawEye(e,side,'anaglyph'); }
}
window.StereoRenderer=StereoRenderer;
window.R3={rotYXZ,m3mul};
})();
