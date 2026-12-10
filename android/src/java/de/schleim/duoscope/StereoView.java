package de.schleim.duoscope;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.opengl.GLSurfaceView;
import android.os.Handler;
import android.os.Looper;
import android.view.Surface;

import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/** GL-Ansicht: nimmt Bilder über eine Surface entgegen (Player, Bildschirmaufnahme) und zeichnet sie stereo. */
public class StereoView extends GLSurfaceView implements GLSurfaceView.Renderer, SurfaceTexture.OnFrameAvailableListener {
  public interface Listener { void onSurface(Surface s, SurfaceTexture st); }
  public final StereoGL gl;
  SurfaceTexture st;
  Surface surface;
  Listener listener;
  int bufW, bufH;
  int vw = 1, vh = 1;
  final Handler main = new Handler(Looper.getMainLooper());

  public StereoView(Context c, StereoGL.Opts o, Listener l) {
    super(c);
    gl = new StereoGL(o);
    listener = l;
    setEGLContextClientVersion(2);
    setPreserveEGLContextOnPause(true);
    setRenderer(this);
    setRenderMode(RENDERMODE_WHEN_DIRTY);
  }

  /** Puffergröße für Bildschirmaufnahme (VirtualDisplay) setzen. */
  public void setBufferSize(final int w, final int h) {
    bufW = w; bufH = h;
    queueEvent(new Runnable() { public void run() { if (st != null) st.setDefaultBufferSize(w, h); } });
  }
  public void setSourceSize(int w, int h) { gl.setSourceSize(w, h); requestRender(); }

  @Override public void onSurfaceCreated(GL10 unused, EGLConfig cfg) {
    final SurfaceTexture old = st;
    final Surface oldS = surface;
    int tex = gl.init();
    final SurfaceTexture nst = new SurfaceTexture(tex);
    if (bufW > 0) nst.setDefaultBufferSize(bufW, bufH);
    nst.setOnFrameAvailableListener(this);
    final Surface s = new Surface(nst);
    st = nst; surface = s;
    main.post(new Runnable() { public void run() {
      if (listener != null) listener.onSurface(s, nst);
      if (oldS != null) oldS.release();
      if (old != null) old.release();
    } });
  }
  @Override public void onSurfaceChanged(GL10 unused, int w, int h) { vw = w; vh = h; }
  @Override public void onDrawFrame(GL10 unused) {
    SurfaceTexture s = st;
    if (s == null) return;
    try { s.updateTexImage(); s.getTransformMatrix(gl.texMatrix()); } catch (Exception e) { return; }
    gl.draw(vw, vh, 0);
  }
  @Override public void onFrameAvailable(SurfaceTexture s) { requestRender(); }

  public void releaseAll() {
    listener = null;
    final SurfaceTexture s = st; final Surface su = surface;
    st = null; surface = null;
    if (su != null) su.release();
    if (s != null) s.release();
  }
}
