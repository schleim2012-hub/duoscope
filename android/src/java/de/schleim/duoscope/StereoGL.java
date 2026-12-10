package de.schleim.duoscope;

import android.opengl.GLES11Ext;
import android.opengl.GLES20;
import android.opengl.Matrix;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;

/**
 * Stereo-Renderer (OpenGL ES 2) für eine externe Textur (Video-Decoder, Bildschirmaufnahme).
 * Ein Decoder-Bild, die GPU zeichnet beide Augen (Side-by-Side halb/voll oder 2D).
 * Tiefe: 0 = aus (2D-Duplikat), 1 = Versatz (ganze Leinwand vor/zurück), 2 = sparsame Live-Tiefe (GPU-Schätzung).
 * Muss im GL-Thread benutzt werden.
 */
public class StereoGL {
  public static final int LAYOUT_MONO = 0, LAYOUT_SBS_HALF = 1, LAYOUT_SBS_FULL = 2, LAYOUT_TB_HALF = 3, LAYOUT_TB_FULL = 4;
  public static final String[] LAYOUT_KEYS = {"mono", "sbs-half", "sbs-full", "tb-half", "tb-full"};

  /** Einstellungen – von jedem Thread änderbar. */
  public static class Opts {
    public volatile int layout = LAYOUT_MONO;
    public volatile int depthMode = 2;        // 0 aus, 1 Versatz, 2 Live-Tiefe
    public volatile float strength = 0.022f;  // Stärke der Live-Tiefe
    public volatile float focus = 0.35f;      // Tiefen-Ebene
    public volatile float dist = 0.012f;      // Leinwand-Abstand (Versatz je Auge, Anteil der Augenbreite)
    public volatile float size = 0.92f;       // Bildgröße
    public volatile boolean swap = false;
    public volatile String output = "auto";   // auto | half | full | 2d
    public volatile float cropX = 0, cropY = 0, cropW = 1, cropH = 1; // Ausschnitt der Quelle (normiert, y nach unten)
  }

  static final String VS =
      "attribute vec2 aPos; uniform vec4 uRect; varying vec2 vQ;\n" +
      "void main(){ vQ=vec2(aPos.x*0.5+0.5, aPos.y*0.5+0.5); gl_Position=vec4(uRect.xy+aPos*uRect.zw,0.,1.); }";
  static final String FS_LOW =
      "#extension GL_OES_EGL_image_external : require\n" +
      "precision mediump float; varying vec2 vQ; uniform samplerExternalOES uTex; uniform mat4 uTexM; uniform vec4 uCrop;\n" +
      "void main(){ vec2 q=uCrop.xy+vQ*uCrop.zw; gl_FragColor=texture2D(uTex,(uTexM*vec4(q,0.,1.)).xy); }";
  static final String FS_MAIN =
      "#extension GL_OES_EGL_image_external : require\n" +
      "precision highp float; varying vec2 vQ;\n" +
      "uniform samplerExternalOES uTex; uniform sampler2D uLow; uniform mat4 uTexM;\n" +
      "uniform int uLayout; uniform float uEye; uniform float uShift; uniform int uMode; uniform float uStrength, uFocus; uniform vec4 uCrop;\n" +
      "float depthAt(vec2 uv){ vec3 c=texture2D(uLow, vec2(uv.x,1.0-uv.y)).rgb; float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b));\n" +
      "  float sat=(mx-mn)/(mx+0.05); float ground=smoothstep(0.15,1.0,uv.y); float center=1.0-length((uv-vec2(0.5,0.55))*vec2(1.2,1.6));\n" +
      "  return clamp(0.55*ground+0.25*sat+0.2*center,0.,1.); }\n" +
      "vec2 layoutUV(vec2 q){ if(uLayout==1) return vec2(q.x*0.5+uEye*0.5,q.y); if(uLayout==2) return vec2(q.x,q.y*0.5+(1.0-uEye)*0.5); return q; }\n" +
      "void main(){ vec2 uv=vec2(vQ.x,1.0-vQ.y);\n" +
      "  if(uMode==2 && uLayout==0){ vec2 p=uv; for(int i=0;i<4;i++){ float d=depthAt(p); p.x=uv.x+uShift*uStrength*(d-uFocus); } uv=p; }\n" +
      "  uv=clamp(uv,vec2(0.0005),vec2(0.9995)); vec2 q=vec2(uv.x,1.0-uv.y); q=uCrop.xy+q*uCrop.zw; q=layoutUV(q);\n" +
      "  gl_FragColor=vec4(texture2D(uTex,(uTexM*vec4(q,0.,1.)).xy).rgb,1.); }";

  int pMain, pLow, lowFbo, lowTex, oesTex;
  final FloatBuffer quad;
  final float[] texM = new float[16];
  public final Opts o;
  public volatile int srcW = 16, srcH = 9; // angezeigte Quellgröße (nach Drehung)
  static final int LW = 96, LH = 54;

  public StereoGL(Opts opts) {
    o = opts;
    Matrix.setIdentityM(texM, 0);
    float[] v = {-1, -1, 1, -1, -1, 1, 1, 1};
    quad = ByteBuffer.allocateDirect(v.length * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
    quad.put(v).position(0);
  }

  /** Legt GL-Objekte an und liefert die externe Textur-ID (für SurfaceTexture). */
  public int init() {
    pMain = prog(VS, FS_MAIN); pLow = prog(VS, FS_LOW);
    int[] t = new int[2];
    GLES20.glGenTextures(2, t, 0);
    oesTex = t[0]; lowTex = t[1];
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oesTex);
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
    GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, lowTex);
    GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, LW, LH, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null);
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
    GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);
    int[] f = new int[1];
    GLES20.glGenFramebuffers(1, f, 0); lowFbo = f[0];
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, lowFbo);
    GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, lowTex, 0);
    GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, 0);
    return oesTex;
  }

  public float[] texMatrix() { return texM; }
  public void setSourceSize(int w, int h) { if (w > 0 && h > 0) { srcW = w; srcH = h; } }

  /** Seitenverhältnis eines Auges im Quellmaterial (berücksichtigt SBS/TB und Ausschnitt). */
  public float contentAspect() {
    float a = (srcW * o.cropW) / Math.max(1f, srcH * o.cropH);
    if (o.layout == LAYOUT_SBS_FULL) a /= 2f;
    else if (o.layout == LAYOUT_TB_FULL) a *= 2f;
    return a;
  }

  /** half | full | 2d – Auto: Breitbild ≥ 3:1 = voll, sonst halb. */
  public static String outputMode(String output, int w, int h) {
    if ("half".equals(output) || "full".equals(output) || "2d".equals(output)) return output;
    return (w / (float) Math.max(1, h) >= 3.0f) ? "full" : "half";
  }

  /** Zeichnet beide Augen in das aktuell gebundene Ziel der Größe w×h. */
  public void draw(int w, int h, int fboOrZero) {
    // Stereo-Quellen: 3D aus = -1 (beide Augen linkes Bild), an = 0
    int depthMode = o.layout == LAYOUT_MONO ? o.depthMode : (o.depthMode == 0 ? -1 : 0);
    if (depthMode == 2) { // kleine, verschwommene Kopie für die Live-Tiefe
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, lowFbo);
      GLES20.glViewport(0, 0, LW, LH);
      GLES20.glUseProgram(pLow);
      bindCommon(pLow);
      GLES20.glUniform4f(GLES20.glGetUniformLocation(pLow, "uRect"), 0, 0, 1, 1);
      quadDraw(pLow);
      GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fboOrZero);
    }
    GLES20.glViewport(0, 0, w, h);
    GLES20.glClearColor(0, 0, 0, 1);
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT);
    String m = outputMode(o.output, w, h);
    GLES20.glUseProgram(pMain);
    bindCommon(pMain);
    GLES20.glActiveTexture(GLES20.GL_TEXTURE1);
    GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, lowTex);
    GLES20.glUniform1i(GLES20.glGetUniformLocation(pMain, "uLow"), 1);
    GLES20.glUniform1i(GLES20.glGetUniformLocation(pMain, "uLayout"), (o.layout == LAYOUT_SBS_HALF || o.layout == LAYOUT_SBS_FULL) ? 1 : (o.layout == LAYOUT_TB_HALF || o.layout == LAYOUT_TB_FULL) ? 2 : 0);
    GLES20.glUniform1f(GLES20.glGetUniformLocation(pMain, "uStrength"), o.strength);
    GLES20.glUniform1f(GLES20.glGetUniformLocation(pMain, "uFocus"), o.focus);
    int eyes = "2d".equals(m) ? 1 : 2;
    float ca = contentAspect();
    for (int e = 0; e < eyes; e++) {
      int vx = eyes == 1 ? 0 : e * (w / 2), vw = eyes == 1 ? w : w / 2;
      GLES20.glViewport(vx, 0, vw, h);
      // logisches Seitenverhältnis des Auges (bei „halb“ zeigt die Brille jede Hälfte doppelt so breit)
      float ea = "half".equals(m) ? (w / (float) h) : (vw / (float) h);
      float sw, sh;
      if (ca > ea) { sw = 1f; sh = ea / ca; } else { sh = 1f; sw = ca / ea; }
      sw *= o.size; sh *= o.size;
      int side = e == 0 ? -1 : 1; // links = -1
      if (o.swap && eyes == 2) side = -side;
      boolean shiftOn = eyes == 2 && (o.layout == LAYOUT_MONO ? depthMode >= 1 : depthMode == 0);
      float off = shiftOn ? side * o.dist * 2f : 0f; // positiv = Leinwand weiter weg
      GLES20.glUniform4f(GLES20.glGetUniformLocation(pMain, "uRect"), off, 0, sw, sh);
      float eyeSel = (eyes == 2 && depthMode >= 0 && side > 0) ? 1 : 0;
      GLES20.glUniform1f(GLES20.glGetUniformLocation(pMain, "uEye"), (o.layout != LAYOUT_MONO) ? eyeSel : 0);
      GLES20.glUniform1f(GLES20.glGetUniformLocation(pMain, "uShift"), eyes == 2 ? side : 0);
      GLES20.glUniform1i(GLES20.glGetUniformLocation(pMain, "uMode"), eyes == 2 ? depthMode : 0);
      quadDraw(pMain);
    }
  }

  void bindCommon(int p) {
    GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
    GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oesTex);
    GLES20.glUniform1i(GLES20.glGetUniformLocation(p, "uTex"), 0);
    GLES20.glUniformMatrix4fv(GLES20.glGetUniformLocation(p, "uTexM"), 1, false, texM, 0);
    GLES20.glUniform4f(GLES20.glGetUniformLocation(p, "uCrop"), o.cropX, 1f - o.cropY - o.cropH, o.cropW, o.cropH);
  }

  void quadDraw(int p) {
    int a = GLES20.glGetAttribLocation(p, "aPos");
    GLES20.glEnableVertexAttribArray(a);
    GLES20.glVertexAttribPointer(a, 2, GLES20.GL_FLOAT, false, 8, quad);
    GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
    GLES20.glDisableVertexAttribArray(a);
  }

  static int shader(int type, String src) {
    int s = GLES20.glCreateShader(type);
    GLES20.glShaderSource(s, src);
    GLES20.glCompileShader(s);
    int[] ok = new int[1];
    GLES20.glGetShaderiv(s, GLES20.GL_COMPILE_STATUS, ok, 0);
    if (ok[0] == 0) { String log = GLES20.glGetShaderInfoLog(s); GLES20.glDeleteShader(s); throw new RuntimeException("Shader: " + log); }
    return s;
  }
  static int prog(String vs, String fs) {
    int p = GLES20.glCreateProgram();
    GLES20.glAttachShader(p, shader(GLES20.GL_VERTEX_SHADER, vs));
    GLES20.glAttachShader(p, shader(GLES20.GL_FRAGMENT_SHADER, fs));
    GLES20.glLinkProgram(p);
    int[] ok = new int[1];
    GLES20.glGetProgramiv(p, GLES20.GL_LINK_STATUS, ok, 0);
    if (ok[0] == 0) throw new RuntimeException("Link: " + GLES20.glGetProgramInfoLog(p));
    return p;
  }

  /** Format-Erkennung wie in der Web-App (Dateiname + Seitenverhältnis). */
  public static int detectLayout(String name, int w, int h) {
    String n = name == null ? "" : name.toLowerCase().replaceAll("\\.[a-z0-9]+$", "");
    float a = w / (float) Math.max(1, h);
    if (n.matches(".*(^|[^a-z0-9])(h-?sbs|half-?sbs|hsbs)([^a-z0-9]|$).*")) return LAYOUT_SBS_HALF;
    if (n.matches(".*(^|[^a-z0-9])(f-?sbs|full-?sbs|fsbs)([^a-z0-9]|$).*")) return LAYOUT_SBS_FULL;
    if (n.matches(".*(^|[^a-z0-9])(h-?ou|h-?tab|half-?ou|hou)([^a-z0-9]|$).*")) return LAYOUT_TB_HALF;
    if (n.matches(".*(^|[^a-z0-9])(ou|tab|tb|top-?bottom|overunder)([^a-z0-9]|$).*")) return a < 1.2f ? LAYOUT_TB_FULL : LAYOUT_TB_HALF;
    if (n.matches(".*(^|[^a-z0-9])(sbs|lr|3d|stereo)([^a-z0-9]|$).*")) return a >= 2.8f ? LAYOUT_SBS_FULL : LAYOUT_SBS_HALF;
    if (a >= 3.0f) return LAYOUT_SBS_FULL;
    return LAYOUT_MONO;
  }
}
