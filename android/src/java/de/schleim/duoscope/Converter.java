package de.schleim.duoscope;

import android.content.ContentValues;
import android.content.Context;
import android.graphics.SurfaceTexture;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.net.Uri;
import android.opengl.EGL14;
import android.opengl.EGLConfig;
import android.opengl.EGLContext;
import android.opengl.EGLDisplay;
import android.opengl.EGLExt;
import android.opengl.EGLSurface;
import android.opengl.Matrix;
import android.os.Environment;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.view.Surface;

import java.nio.ByteBuffer;

/**
 * Vorab-Umwandlung 2D → 3D-SBS ohne Längenlimit: MediaExtractor → MediaCodec-Decoder → SurfaceTexture →
 * OpenGL (beide Augen mit Live-Tiefe) → MediaCodec-Encoder (H.264) → MediaMuxer direkt in die Galerie-Datei.
 * Es liegt nie das ganze Video im Speicher, nur einzelne Bilder. Ton wird unverändert übernommen.
 */
public class Converter {
  public interface Progress { void on(float frac, long doneUs, long totalUs, int frames); }
  final Context ctx; final Uri src; final String outName; final boolean full; final float strength;
  public volatile boolean cancel, stop;
  public boolean audioSkipped;
  public String savedAs = "";
  public int frames;

  public Converter(Context c, Uri src, String outName, boolean full, float strength) {
    this.ctx = c; this.src = src; this.outName = outName; this.full = full; this.strength = strength;
  }

  static int intOr(MediaFormat f, String k, int d) { try { return f.containsKey(k) ? f.getInteger(k) : d; } catch (Exception e) { try { return Math.round(f.getFloat(k)); } catch (Exception x) { return d; } } }

  /** Matrix für Drehung (Grad im Uhrzeigersinn) in Texturkoordinaten: Anzeige → Quelle. */
  static float[] rotM(int rot) {
    float[] m = new float[16]; Matrix.setIdentityM(m, 0);
    if (rot == 90) { m[0] = 0; m[1] = 1; m[4] = -1; m[5] = 0; m[12] = 1; m[13] = 0; }
    else if (rot == 180) { m[0] = -1; m[5] = -1; m[12] = 1; m[13] = 1; }
    else if (rot == 270) { m[0] = 0; m[1] = -1; m[4] = 1; m[5] = 0; m[12] = 0; m[13] = 1; }
    return m;
  }

  public void run(Progress cb) throws Exception {
    MediaExtractor vex = new MediaExtractor(), aex = null;
    MediaCodec dec = null, enc = null;
    MediaMuxer mux = null;
    ParcelFileDescriptor pfd = null;
    Uri out = null;
    EGLDisplay dpy = EGL14.EGL_NO_DISPLAY; EGLContext egc = EGL14.EGL_NO_CONTEXT; EGLSurface esf = EGL14.EGL_NO_SURFACE;
    SurfaceTexture st = null; Surface decSurf = null, encSurf = null;
    HandlerThread ht = new HandlerThread("conv-frames");
    boolean ok = false;
    try {
      vex.setDataSource(ctx, src, null);
      int vt = -1, at = -1; MediaFormat vf = null, af = null;
      for (int i = 0; i < vex.getTrackCount(); i++) {
        MediaFormat f = vex.getTrackFormat(i); String m = f.getString(MediaFormat.KEY_MIME);
        if (m == null) continue;
        if (vt < 0 && m.startsWith("video/")) { vt = i; vf = f; }
        else if (at < 0 && m.startsWith("audio/")) { at = i; af = f; }
      }
      if (vt < 0) throw new Exception("Keine Videospur gefunden");
      vex.selectTrack(vt);
      int sw = intOr(vf, MediaFormat.KEY_WIDTH, 1920), sh = intOr(vf, MediaFormat.KEY_HEIGHT, 1080);
      int rot = ((intOr(vf, "rotation-degrees", 0) % 360) + 360) % 360;
      vf.setInteger("rotation-degrees", 0); // Drehung machen wir selbst in OpenGL (geräteunabhängig)
      int dw = rot % 180 == 0 ? sw : sh, dh = rot % 180 == 0 ? sh : sw;
      long dur = vf.containsKey(MediaFormat.KEY_DURATION) ? vf.getLong(MediaFormat.KEY_DURATION) : 0;
      int fps = Math.max(10, Math.min(120, intOr(vf, MediaFormat.KEY_FRAME_RATE, 30)));
      String vmime = vf.getString(MediaFormat.KEY_MIME);
      // Encoder (H.264) mit Fallback auf kleinere Größe
      int[][] sizes = full ? new int[][]{{3840, 1080}, {2560, 720}} : new int[][]{{1920, 1080}, {1280, 720}};
      int OW = 0, OH = 0; Exception last = null;
      for (int[] s : sizes) {
        try {
          MediaFormat ef = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, s[0], s[1]);
          ef.setInteger(MediaFormat.KEY_COLOR_FORMAT, android.media.MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
          ef.setInteger(MediaFormat.KEY_BIT_RATE, (int) (s[0] * s[1] * Math.min(fps, 60) * 0.11f));
          ef.setInteger(MediaFormat.KEY_FRAME_RATE, fps);
          ef.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2);
          enc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
          enc.configure(ef, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
          OW = s[0]; OH = s[1]; break;
        } catch (Exception e) { last = e; if (enc != null) { try { enc.release(); } catch (Exception x) {} enc = null; } }
      }
      if (enc == null) throw new Exception("H.264-Encoder nicht verfügbar" + (last != null ? ": " + last.getMessage() : ""));
      encSurf = enc.createInputSurface();
      enc.start();
      // EGL auf die Encoder-Surface
      dpy = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
      int[] ver = new int[2]; EGL14.eglInitialize(dpy, ver, 0, ver, 1);
      int[] attr = {EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, 0x3142 /*EGL_RECORDABLE_ANDROID*/, 1, EGL14.EGL_NONE};
      EGLConfig[] cfg = new EGLConfig[1]; int[] n = new int[1];
      if (!EGL14.eglChooseConfig(dpy, attr, 0, cfg, 0, 1, n, 0) || n[0] == 0) throw new Exception("EGL-Konfiguration");
      egc = EGL14.eglCreateContext(dpy, cfg[0], EGL14.EGL_NO_CONTEXT, new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE}, 0);
      esf = EGL14.eglCreateWindowSurface(dpy, cfg[0], encSurf, new int[]{EGL14.EGL_NONE}, 0);
      if (!EGL14.eglMakeCurrent(dpy, esf, esf, egc)) throw new Exception("EGL");
      StereoGL.Opts o = new StereoGL.Opts();
      o.layout = StereoGL.LAYOUT_MONO; o.depthMode = 2; o.strength = strength; o.focus = 0.35f; o.dist = 0f; o.size = 1f; o.swap = false; o.output = full ? "full" : "half";
      StereoGL gl = new StereoGL(o);
      int tex = gl.init();
      gl.setSourceSize(dw, dh);
      st = new SurfaceTexture(tex);
      final Object lock = new Object(); final boolean[] avail = {false};
      ht.start();
      st.setOnFrameAvailableListener(new SurfaceTexture.OnFrameAvailableListener() { public void onFrameAvailable(SurfaceTexture s) { synchronized (lock) { avail[0] = true; lock.notifyAll(); } } }, new Handler(ht.getLooper()));
      decSurf = new Surface(st);
      dec = MediaCodec.createDecoderByType(vmime);
      dec.configure(vf, decSurf, null, 0);
      dec.start();
      // Ziel-Datei in Filme/Duoscope
      ContentValues cv = new ContentValues();
      cv.put(MediaStore.MediaColumns.DISPLAY_NAME, outName);
      cv.put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4");
      cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Duoscope");
      cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
      out = ctx.getContentResolver().insert(MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), cv);
      if (out == null) throw new Exception("Galerie-Datei konnte nicht angelegt werden");
      pfd = ctx.getContentResolver().openFileDescriptor(out, "rw");
      mux = new MediaMuxer(pfd.getFileDescriptor(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
      if (at >= 0) { aex = new MediaExtractor(); aex.setDataSource(ctx, src, null); aex.selectTrack(at); }
      ByteBuffer abuf = ByteBuffer.allocateDirect(Math.max(256 * 1024, af != null ? intOr(af, MediaFormat.KEY_MAX_INPUT_SIZE, 0) : 0));
      MediaCodec.BufferInfo bi = new MediaCodec.BufferInfo(), ebi = new MediaCodec.BufferInfo(), abi = new MediaCodec.BufferInfo();
      float[] tmp = new float[16], rm = rotM(rot);
      boolean inDone = false, decDone = false, encDone = false, started = false, audioDone = aex == null;
      int vTrack = -1, aTrack = -1;
      long lastPts = 0, lastUi = 0, waitSince = 0;
      while (!encDone) {
        if (cancel) break;
        if (!inDone) {
          int ii = dec.dequeueInputBuffer(5000);
          if (ii >= 0) {
            ByteBuffer b = dec.getInputBuffer(ii);
            int sz = stop ? -1 : vex.readSampleData(b, 0);
            if (sz < 0) { dec.queueInputBuffer(ii, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inDone = true; }
            else { dec.queueInputBuffer(ii, 0, sz, vex.getSampleTime(), 0); vex.advance(); }
          }
        }
        // Encoder leeren
        while (true) {
          int oi = enc.dequeueOutputBuffer(ebi, decDone ? 10000 : 0);
          if (oi == MediaCodec.INFO_TRY_AGAIN_LATER) {
            if (!decDone) break;
            if (waitSince == 0) waitSince = System.currentTimeMillis();
            if (System.currentTimeMillis() - waitSince > 5000) { encDone = true; break; }
            continue;
          }
          waitSince = 0;
          if (oi == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
            vTrack = mux.addTrack(enc.getOutputFormat());
            if (aex != null) { try { aTrack = mux.addTrack(af); } catch (Exception e) { aTrack = -1; audioSkipped = true; audioDone = true; } }
            mux.start(); started = true;
          } else if (oi >= 0) {
            ByteBuffer ob = enc.getOutputBuffer(oi);
            if ((ebi.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) ebi.size = 0;
            if (ebi.size > 0 && started && ob != null) { ob.position(ebi.offset); ob.limit(ebi.offset + ebi.size); mux.writeSampleData(vTrack, ob, ebi); }
            enc.releaseOutputBuffer(oi, false);
            if ((ebi.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) { encDone = true; break; }
          }
        }
        if (encDone) break;
        if (!decDone) {
          int oi = dec.dequeueOutputBuffer(bi, 5000);
          if (oi >= 0) {
            boolean render = bi.size > 0;
            boolean eos = (bi.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
            dec.releaseOutputBuffer(oi, render);
            if (render) {
              boolean got;
              synchronized (lock) { long t0 = System.currentTimeMillis(); while (!avail[0]) { lock.wait(500); if (System.currentTimeMillis() - t0 > 3000) break; } got = avail[0]; avail[0] = false; }
              render = got;
            }
            if (render) {
              st.updateTexImage();
              st.getTransformMatrix(tmp);
              Matrix.multiplyMM(gl.texMatrix(), 0, tmp, 0, rm, 0);
              gl.draw(OW, OH, 0);
              EGLExt.eglPresentationTimeANDROID(dpy, esf, bi.presentationTimeUs * 1000L);
              EGL14.eglSwapBuffers(dpy, esf);
              frames++; lastPts = bi.presentationTimeUs;
              long now = System.currentTimeMillis();
              if (cb != null && now - lastUi > 400) { lastUi = now; cb.on(dur > 0 ? Math.min(1f, lastPts / (float) dur) : 0f, lastPts, dur, frames); }
            }
            if (eos) { decDone = true; enc.signalEndOfInputStream(); }
          }
        }
        // Ton bis zur aktuellen Bildzeit mitschreiben
        if (started && !audioDone && aTrack >= 0) {
          while (true) {
            long t = aex.getSampleTime();
            if (t < 0) { audioDone = true; break; }
            if (t > lastPts && !decDone) break;
            if (decDone && stop && t > lastPts) { audioDone = true; break; }
            abuf.clear(); int sz = aex.readSampleData(abuf, 0);
            if (sz < 0) { audioDone = true; break; }
            abi.set(0, sz, t, (aex.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0 ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0);
            mux.writeSampleData(aTrack, abuf, abi);
            aex.advance();
          }
        }
      }
      if (cancel) throw new InterruptedException("abgebrochen");
      if (!started || frames == 0) throw new Exception("Keine Bilder dekodiert (Codec nicht unterstützt?)");
      // restlichen Ton schreiben
      if (!audioDone && aTrack >= 0) {
        while (true) { long t = aex.getSampleTime(); if (t < 0 || (stop && t > lastPts)) break; abuf.clear(); int sz = aex.readSampleData(abuf, 0); if (sz < 0) break;
          abi.set(0, sz, t, (aex.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0 ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0); mux.writeSampleData(aTrack, abuf, abi); aex.advance(); }
      }
      mux.stop(); mux.release(); mux = null;
      pfd.close(); pfd = null;
      ContentValues done = new ContentValues(); done.put(MediaStore.MediaColumns.IS_PENDING, 0);
      ctx.getContentResolver().update(out, done, null, null);
      savedAs = "Filme/Duoscope/" + outName;
      ok = true;
    } finally {
      try { if (dec != null) { dec.stop(); dec.release(); } } catch (Exception e) {}
      try { if (enc != null) { enc.stop(); enc.release(); } } catch (Exception e) {}
      try { if (mux != null) { if (!ok) { try { mux.stop(); } catch (Exception e) {} } mux.release(); } } catch (Exception e) {}
      try { if (pfd != null) pfd.close(); } catch (Exception e) {}
      if (!ok && out != null) try { ctx.getContentResolver().delete(out, null, null); } catch (Exception e) {}
      try { vex.release(); } catch (Exception e) {}
      try { if (aex != null) aex.release(); } catch (Exception e) {}
      if (dpy != EGL14.EGL_NO_DISPLAY) { EGL14.eglMakeCurrent(dpy, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT); if (esf != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(dpy, esf); if (egc != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(dpy, egc); EGL14.eglReleaseThread(); EGL14.eglTerminate(dpy); }
      if (decSurf != null) decSurf.release();
      if (encSurf != null) encSurf.release();
      if (st != null) st.release();
      ht.quitSafely();
    }
  }
}
