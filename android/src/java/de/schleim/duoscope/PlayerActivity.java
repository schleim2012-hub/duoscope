package de.schleim.duoscope;

import android.app.Activity;
import android.app.Presentation;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.VideoSize;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;

import java.util.ArrayList;

/**
 * Nativer 3D-Player: ExoPlayer (Media3) streamt jede Datei/URL direkt (keine Kopie im Speicher),
 * dekodiert in eine SurfaceTexture, OpenGL zeichnet beide Augen (SBS halb/voll).
 * Mit Brille als eigenem Display: Bild auf der Brille, Handy = Fernbedienung.
 */
public class PlayerActivity extends Activity {
  ExoPlayer player;
  StereoView view;
  final StereoGL.Opts o = new StereoGL.Opts();
  Presentation pres;
  DisplayManager dm;
  FrameLayout root;
  Uri uri;
  String name = "", key = "";
  boolean isNet, triedHls, layoutFixed, forcePhone, hudOn = true, seeking;
  final Handler ui = new Handler(Looper.getMainLooper());
  final ArrayList<TextView> tTime = new ArrayList<>(), tMode = new ArrayList<>(), tFmt = new ArrayList<>(), tPlay = new ArrayList<>(), tMsg = new ArrayList<>(), tOut = new ArrayList<>(), tSwap = new ArrayList<>();
  final ArrayList<SeekBar> seeks = new ArrayList<>();
  final ArrayList<View> huds = new ArrayList<>();
  String msg = "";
  long lastInteract;
  int hudW = -1, hudH = -1;
  DisplayManager.DisplayListener dl;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
    if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    hideBars();
    Intent it = getIntent();
    uri = it.getData();
    if (uri == null) { finish(); return; }
    name = it.getStringExtra("name"); if (name == null) name = uri.getLastPathSegment() == null ? "Video" : uri.getLastPathSegment();
    key = name + "|" + it.getLongExtra("size", 0);
    isNet = "http".equals(uri.getScheme()) || "https".equals(uri.getScheme());
    Prefs3D.load(this, o, "player.");
    if (it.hasExtra("output")) o.output = it.getStringExtra("output");
    if (it.hasExtra("swap")) o.swap = it.getBooleanExtra("swap", false);
    String lay = it.getStringExtra("layout");
    if (lay != null) { int k = Ui.idx(StereoGL.LAYOUT_KEYS, lay); o.layout = k; layoutFixed = true; }
    root = new FrameLayout(this);
    root.setBackgroundColor(Color.BLACK);
    setContentView(root);
    dm = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
    initPlayer();
    setupOutput();
    dl = new DisplayManager.DisplayListener() {
      public void onDisplayAdded(int id) { ui.postDelayed(new Runnable() { public void run() { if (pres == null && !forcePhone) setupOutput(); } }, 600); }
      public void onDisplayRemoved(int id) { if (pres != null && pres.getDisplay().getDisplayId() == id) { ui.post(new Runnable() { public void run() { setupOutput(); } }); } }
      public void onDisplayChanged(int id) {}
    };
    dm.registerDisplayListener(dl, ui);
    root.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
      public void onLayoutChange(View v, int l, int t, int r, int bt, int ol, int ot, int or, int ob) {
        if (pres == null && (r - l != hudW || bt - t != hudH)) ui.post(new Runnable() { public void run() { buildHud(); } });
      }
    });
    ui.post(tick);
  }

  void initPlayer() {
    DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(true).setUserAgent("Duoscope/1.2 (Android)");
    DefaultDataSource.Factory ds = new DefaultDataSource.Factory(this, http);
    player = new ExoPlayer.Builder(this, new DefaultRenderersFactory(this).setEnableDecoderFallback(true))
        .setMediaSourceFactory(new DefaultMediaSourceFactory(ds)).build();
    player.setAudioAttributes(AudioAttributes.DEFAULT, true);
    player.addListener(new Player.Listener() {
      @Override public void onVideoSizeChanged(VideoSize vs) {
        if (vs.width <= 0 || vs.height <= 0) return;
        int w = Math.round(vs.width * (vs.pixelWidthHeightRatio > 0 ? vs.pixelWidthHeightRatio : 1f)), h = vs.height;
        if (!layoutFixed) { o.layout = StereoGL.detectLayout(name, w, h); layoutFixed = true; }
        if (view != null) view.setSourceSize(w, h);
        updUi();
      }
      @Override public void onIsPlayingChanged(boolean p) { updUi(); if (!p) savePos(); }
      @Override public void onPlaybackStateChanged(int s) {
        if (s == Player.STATE_BUFFERING) setMsg("Lädt …"); else if (s == Player.STATE_READY) setMsg(""); else if (s == Player.STATE_ENDED) { setMsg("Ende"); Prefs3D.setPos(PlayerActivity.this, key, 0); }
        updUi();
      }
      @Override public void onPlayerError(PlaybackException e) {
        if (isNet && !triedHls && e.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED) {
          triedHls = true; player.setMediaItem(new MediaItem.Builder().setUri(uri).setMimeType(MimeTypes.APPLICATION_M3U8).build()); player.prepare(); player.play(); return;
        }
        String why;
        switch (e.errorCode) {
          case PlaybackException.ERROR_CODE_DECODER_INIT_FAILED: case PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED: case PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES:
            why = "Dieses Handy kann den Video-Codec nicht abspielen"; break;
          case PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED: why = "Dateiformat wird nicht unterstützt"; break;
          case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED: case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT: why = "Keine Verbindung zum Stream"; break;
          case PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS: why = "Stream nicht erreichbar (HTTP-Fehler)"; break;
          case PlaybackException.ERROR_CODE_DRM_UNSPECIFIED: case PlaybackException.ERROR_CODE_DRM_SCHEME_UNSUPPORTED: why = "Kopiergeschützt (DRM)"; break;
          default: why = "Wiedergabefehler";
        }
        setMsg("⚠ " + why + " (" + e.getErrorCodeName() + ")");
      }
    });
    MediaItem.Builder mi = new MediaItem.Builder().setUri(uri);
    String p = uri.getPath() == null ? "" : uri.getPath().toLowerCase();
    if (p.endsWith(".m3u8")) mi.setMimeType(MimeTypes.APPLICATION_M3U8);
    else if (p.endsWith(".mpd")) mi.setMimeType(MimeTypes.APPLICATION_MPD);
    player.setMediaItem(mi.build());
    long pos = Prefs3D.getPos(this, key);
    if (!isNet && pos > 20000) { player.seekTo(pos); toastLater("Weiter bei " + Ui.fmt(pos)); }
    player.prepare();
    player.play();
  }

  Display extDisplay() {
    Display[] ds = dm.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION);
    return ds.length > 0 ? ds[0] : null;
  }

  /** Ausgabe wählen: Brille als eigenes Display (Handy = Fernbedienung) oder alles auf dem Handy (Spiegeln). */
  void setupOutput() {
    if (isFinishing()) return;
    if (pres != null) { Presentation p = pres; pres = null; try { p.dismiss(); } catch (Exception e) {} }
    if (view != null) { if (player != null) player.clearVideoSurface(); ViewGroup par = (ViewGroup) view.getParent(); if (par != null) par.removeView(view); view.releaseAll(); }
    root.removeAllViews(); clearUi();
    view = new StereoView(this, o, new StereoView.Listener() {
      public void onSurface(android.view.Surface s, android.graphics.SurfaceTexture st) { if (player != null) player.setVideoSurface(s); }
    });
    VideoSize vs = player.getVideoSize();
    if (vs.width > 0) view.setSourceSize(Math.round(vs.width * vs.pixelWidthHeightRatio), vs.height);
    Display d = forcePhone ? null : extDisplay();
    if (d != null) {
      try {
        pres = new Presentation(this, d);
        pres.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        pres.setContentView(view);
        pres.setOnDismissListener(new android.content.DialogInterface.OnDismissListener() { public void onDismiss(android.content.DialogInterface di) { if (pres != null) { pres = null; ui.post(new Runnable() { public void run() { setupOutput(); } }); } } });
        pres.show();
        root.addView(buildRemote(), new FrameLayout.LayoutParams(-1, -1));
        updUi();
        return;
      } catch (Exception e) { pres = null; }
    }
    root.addView(view, new FrameLayout.LayoutParams(-1, -1));
    final GestureDetector gd = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
      @Override public boolean onSingleTapConfirmed(MotionEvent e) { setHud(!hudOn); return true; }
      @Override public boolean onDoubleTap(MotionEvent e) {
        float W = root.getWidth(); String m = StereoGL.outputMode(o.output, root.getWidth(), root.getHeight());
        float eyeW = "2d".equals(m) ? W : W / 2f; float x = (e.getX() % eyeW) / eyeW;
        if (x < 0.33f) seekBy(-10000); else if (x > 0.67f) seekBy(10000); else toggle();
        return true;
      }
    });
    view.setOnTouchListener(new View.OnTouchListener() { public boolean onTouch(View v, MotionEvent e) { gd.onTouchEvent(e); return true; } });
    buildHud();
  }

  void clearUi() { tTime.clear(); tMode.clear(); tFmt.clear(); tPlay.clear(); tMsg.clear(); seeks.clear(); huds.clear(); tOut.clear(); tSwap.clear(); }

  /** Bedienleiste auf dem Handy – bei SBS-Ausgabe für jedes Auge einmal (sonst wäre sie in der Brille zerschnitten). */
  void buildHud() {
    if (pres != null || view == null) return;
    int W = root.getWidth(), H = root.getHeight();
    if (W <= 0) return;
    hudW = W; hudH = H;
    for (View h : new ArrayList<>(huds)) { ViewGroup p = (ViewGroup) h.getParent(); if (p != null) p.removeView(h); }
    for (int i = root.getChildCount() - 1; i >= 0; i--) if (root.getChildAt(i) != view) root.removeViewAt(i);
    clearUi();
    String m = StereoGL.outputMode(o.output, W, H);
    boolean st = "half".equals(m) || "full".equals(m);
    int n = st ? 2 : 1, hw = W / n;
    for (int i = 0; i < n; i++) {
      FrameLayout half = new FrameLayout(this);
      half.setClipChildren(true);
      FrameLayout.LayoutParams hl = new FrameLayout.LayoutParams(hw, -1); hl.leftMargin = i * hw;
      root.addView(half, hl);
      int iw = "half".equals(m) ? W : hw;
      View c = buildHudPanel();
      half.addView(c, new FrameLayout.LayoutParams(iw, -1));
      if ("half".equals(m)) { c.setPivotX(0); c.setScaleX(0.5f); }
      huds.add(c);
    }
    setHud(true);
  }

  View buildHudPanel() {
    final Context c = this;
    FrameLayout f = new FrameLayout(c);
    LinearLayout top = Ui.row(c);
    top.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0xCC000000, 0x00000000}));
    top.setPadding(Ui.dp(c, 10), Ui.dp(c, 6), Ui.dp(c, 10), Ui.dp(c, 18));
    top.addView(Ui.btn(c, "←", new View.OnClickListener() { public void onClick(View v) { finish(); } }), Ui.wrap(c));
    TextView t = Ui.title(c, name); top.addView(t, Ui.w(c, 1));
    Button mode = Ui.btn(c, "", new View.OnClickListener() { public void onClick(View v) { cycleMode(); } }); top.addView(mode, Ui.wrap(c)); tMode.add(mode);
    Button fm = Ui.btn(c, "", new View.OnClickListener() { public void onClick(View v) { cycleLayout(); } }); top.addView(fm, Ui.wrap(c)); tFmt.add(fm);
    top.addView(Ui.btn(c, "Tiefe −", new View.OnClickListener() { public void onClick(View v) { stepDepth(-1); } }), Ui.wrap(c));
    top.addView(Ui.btn(c, "Tiefe +", new View.OnClickListener() { public void onClick(View v) { stepDepth(1); } }), Ui.wrap(c));
    f.addView(top, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));
    TextView mm = Ui.text(c, msg, 18, Color.WHITE); mm.setGravity(Gravity.CENTER); mm.setShadowLayer(6, 0, 0, Color.BLACK);
    f.addView(mm, new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER)); tMsg.add(mm);
    LinearLayout bot = Ui.row(c);
    bot.setBackground(new GradientDrawable(GradientDrawable.Orientation.BOTTOM_TOP, new int[]{0xCC000000, 0x00000000}));
    bot.setPadding(Ui.dp(c, 10), Ui.dp(c, 18), Ui.dp(c, 10), Ui.dp(c, 8));
    bot.addView(Ui.btn(c, "⏪", new View.OnClickListener() { public void onClick(View v) { seekBy(-10000); } }), Ui.wrap(c));
    Button pl = Ui.btn(c, "⏯", new View.OnClickListener() { public void onClick(View v) { toggle(); } }); bot.addView(pl, Ui.wrap(c)); tPlay.add(pl);
    bot.addView(Ui.btn(c, "⏩", new View.OnClickListener() { public void onClick(View v) { seekBy(10000); } }), Ui.wrap(c));
    TextView tt = Ui.text(c, "0:00", 13, Color.WHITE); bot.addView(tt, Ui.wrap(c)); tTime.add(tt);
    bot.addView(seekBar(), Ui.w(c, 1));
    f.addView(bot, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
    return f;
  }

  SeekBar seekBar() {
    SeekBar s = new SeekBar(this); s.setMax(1000);
    s.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
      long target = -1;
      public void onProgressChanged(SeekBar sb, int p, boolean user) { if (user) { long d = player.getDuration(); if (d > 0) { target = d * p / 1000; poke(); for (TextView t : tTime) t.setText(Ui.fmt(target) + " / " + Ui.fmt(d)); } } }
      public void onStartTrackingTouch(SeekBar sb) { seeking = true; target = -1; }
      public void onStopTrackingTouch(SeekBar sb) { seeking = false; if (target >= 0) player.seekTo(target); }
    });
    seeks.add(s);
    return s;
  }

  /** Fernbedienung auf dem Handy, während das Bild auf der Brille läuft. */
  View buildRemote() {
    final Context c = this;
    LinearLayout col = new LinearLayout(c); col.setOrientation(LinearLayout.VERTICAL); col.setBackgroundColor(Ui.BG);
    col.setPadding(Ui.dp(c, 14), Ui.dp(c, 10), Ui.dp(c, 14), Ui.dp(c, 10));
    LinearLayout r0 = Ui.row(c);
    r0.addView(Ui.btn(c, "← Zurück", new View.OnClickListener() { public void onClick(View v) { finish(); } }), Ui.wrap(c));
    r0.addView(Ui.title(c, name + "  ·  Bild läuft auf der Brille"), Ui.w(c, 1));
    r0.addView(Ui.btn(c, "Bild aufs Handy", new View.OnClickListener() { public void onClick(View v) { forcePhone = true; setupOutput(); } }), Ui.wrap(c));
    col.addView(r0);
    LinearLayout r1 = Ui.row(c);
    TextView tt = Ui.text(c, "0:00 / 0:00", 14, Color.WHITE); r1.addView(tt, Ui.wrap(c)); tTime.add(tt);
    r1.addView(seekBar(), Ui.w(c, 1));
    col.addView(r1);
    TextView mm = Ui.text(c, "", 14, 0xFFFFC266); col.addView(mm); tMsg.add(mm);
    LinearLayout r2 = Ui.row(c);
    r2.addView(Ui.btn(c, "⏪ 10 s", new View.OnClickListener() { public void onClick(View v) { seekBy(-10000); } }), Ui.w(c, 1));
    Button pl = Ui.btn(c, "⏯", new View.OnClickListener() { public void onClick(View v) { toggle(); } }); r2.addView(pl, Ui.w(c, 1)); tPlay.add(pl);
    r2.addView(Ui.btn(c, "10 s ⏩", new View.OnClickListener() { public void onClick(View v) { seekBy(10000); } }), Ui.w(c, 1));
    col.addView(r2);
    LinearLayout r3 = Ui.row(c);
    Button mode = Ui.btn(c, "", new View.OnClickListener() { public void onClick(View v) { cycleMode(); } }); r3.addView(mode, Ui.w(c, 1)); tMode.add(mode);
    r3.addView(Ui.btn(c, "Tiefe −", new View.OnClickListener() { public void onClick(View v) { stepDepth(-1); } }), Ui.w(c, 1));
    r3.addView(Ui.btn(c, "Tiefe +", new View.OnClickListener() { public void onClick(View v) { stepDepth(1); } }), Ui.w(c, 1));
    Button fm = Ui.btn(c, "", new View.OnClickListener() { public void onClick(View v) { cycleLayout(); } }); r3.addView(fm, Ui.w(c, 1)); tFmt.add(fm);
    col.addView(r3);
    LinearLayout r4 = Ui.row(c);
    r4.addView(Ui.btn(c, "Leinwand näher", new View.OnClickListener() { public void onClick(View v) { o.dist = clamp(o.dist - 0.003f, -0.03f, 0.06f); changed("Leinwand-Abstand " + Math.round(o.dist * 1000)); } }), Ui.w(c, 1));
    r4.addView(Ui.btn(c, "Leinwand weiter", new View.OnClickListener() { public void onClick(View v) { o.dist = clamp(o.dist + 0.003f, -0.03f, 0.06f); changed("Leinwand-Abstand " + Math.round(o.dist * 1000)); } }), Ui.w(c, 1));
    r4.addView(Ui.btn(c, "Kleiner", new View.OnClickListener() { public void onClick(View v) { o.size = clamp(o.size - 0.04f, 0.4f, 1f); changed("Bildgröße " + Math.round(o.size * 100) + " %"); } }), Ui.w(c, 1));
    r4.addView(Ui.btn(c, "Größer", new View.OnClickListener() { public void onClick(View v) { o.size = clamp(o.size + 0.04f, 0.4f, 1f); changed("Bildgröße " + Math.round(o.size * 100) + " %"); } }), Ui.w(c, 1));
    col.addView(r4);
    LinearLayout r5 = Ui.row(c);
    Button sw = Ui.btn(c, "", new View.OnClickListener() { public void onClick(View v) { o.swap = !o.swap; changed(o.swap ? "Augen getauscht" : "Augen normal"); } }); r5.addView(sw, Ui.w(c, 1)); tSwap.add(sw);
    Button out = Ui.btn(c, "", new View.OnClickListener() { public void onClick(View v) { o.output = Ui.OUT_KEYS[(Ui.idx(Ui.OUT_KEYS, o.output) + 1) % Ui.OUT_KEYS.length]; changed("Ausgabe: " + Ui.OUT_DE[Ui.idx(Ui.OUT_KEYS, o.output)]); } });
    r5.addView(out, Ui.w(c, 1)); tOut.add(out);
    col.addView(r5);
    TextView pad = Ui.text(c, "Touchpad: Doppeltipp links/rechts = 10 s · Mitte = Play/Pause · Wischen = spulen", 14, 0xFF6C7393);
    pad.setGravity(Gravity.CENTER); pad.setBackground(Ui.round(0xFF141826, Ui.dp(c, 12)));
    LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(-1, 0, 1f); plp.setMargins(Ui.dp(c, 3), Ui.dp(c, 6), Ui.dp(c, 3), 0);
    col.addView(pad, plp);
    final GestureDetector gd = new GestureDetector(c, new GestureDetector.SimpleOnGestureListener() {
      float sx; long st;
      @Override public boolean onDown(MotionEvent e) { sx = e.getX(); st = player.getCurrentPosition(); return true; }
      @Override public boolean onDoubleTap(MotionEvent e) { float x = e.getX() / Math.max(1f, pad.getWidth()); if (x < 0.33f) seekBy(-10000); else if (x > 0.67f) seekBy(10000); else toggle(); return true; }
      @Override public boolean onScroll(MotionEvent a, MotionEvent e, float dx, float dy) {
        long d = player.getDuration(); if (d <= 0 || a == null) return false;
        long tgt = Math.max(0, Math.min(d, st + (long) ((e.getX() - a.getX()) / Math.max(1f, pad.getWidth()) * 120000)));
        player.seekTo(tgt); return true;
      }
    });
    pad.setOnTouchListener(new View.OnTouchListener() { public boolean onTouch(View v, MotionEvent e) { return gd.onTouchEvent(e); } });
    return col;
  }

  static float clamp(float v, float a, float b) { return Math.max(a, Math.min(b, v)); }
  void changed(String m) { if (view != null) view.requestRender(); Prefs3D.save(this, o, "player."); toast(m); updUi(); if (pres == null) buildHudIfOutputChanged(); }
  String lastOut;
  void buildHudIfOutputChanged() { if (!o.output.equals(lastOut)) { lastOut = o.output; buildHud(); } }
  void cycleMode() {
    if (o.layout == StereoGL.LAYOUT_MONO) o.depthMode = (o.depthMode + 1) % 3; else o.depthMode = o.depthMode == 0 ? 2 : 0;
    changed("3D: " + modeLabel());
  }
  String modeLabel() { return o.layout == StereoGL.LAYOUT_MONO ? Ui.MODE_DE[o.depthMode] : (o.depthMode == 0 ? "2D" : "3D"); }
  void cycleLayout() { o.layout = (o.layout + 1) % 5; layoutFixed = true; changed("Format: " + Ui.LAYOUT_DE[o.layout]); }
  void stepDepth(int d) {
    if (o.layout == StereoGL.LAYOUT_MONO && o.depthMode == 2) { o.strength = clamp(o.strength + d * 0.003f, 0f, 0.06f); changed("Tiefe " + Math.round(o.strength * 1000)); }
    else { o.dist = clamp(o.dist + d * 0.003f, -0.03f, 0.06f); if (o.layout == StereoGL.LAYOUT_MONO && o.depthMode == 0) o.depthMode = 1; changed("Leinwand-Abstand " + Math.round(o.dist * 1000)); }
  }
  void toggle() { if (player.isPlaying()) player.pause(); else { if (player.getPlaybackState() == Player.STATE_ENDED) player.seekTo(0); player.play(); } poke(); }
  void seekBy(long ms) { long d = player.getDuration(); long t = player.getCurrentPosition() + ms; if (d > 0) t = Math.min(d, t); player.seekTo(Math.max(0, t)); poke(); toast((ms > 0 ? "+" : "−") + Math.abs(ms / 1000) + " s"); }

  void setMsg(String m) { msg = m; for (TextView t : tMsg) t.setText(m); if (m.length() > 0 && pres == null) setHud(true); }
  Runnable clearToast = new Runnable() { public void run() { setMsg(""); } };
  void toast(String m) { setMsg(m); ui.removeCallbacks(clearToast); ui.postDelayed(clearToast, 2200); }
  void toastLater(final String m) { ui.postDelayed(new Runnable() { public void run() { toast(m); } }, 800); }
  void poke() { lastInteract = System.currentTimeMillis(); if (!hudOn) setHud(true); }
  void setHud(boolean on) { hudOn = on; lastInteract = System.currentTimeMillis(); for (View h : huds) h.setVisibility(on ? View.VISIBLE : View.INVISIBLE); }

  void updUi() {
    if (player == null) return;
    String ml = "3D: " + modeLabel();
    for (TextView t : tMode) t.setText(ml);
    for (TextView t : tFmt) t.setText("▦ " + Ui.LAYOUT_DE[o.layout]);
    for (TextView t : tPlay) t.setText(player.isPlaying() ? "⏸" : "▶");
    for (TextView t : tOut) t.setText("Ausgabe: " + Ui.OUT_DE[Ui.idx(Ui.OUT_KEYS, o.output)]);
    for (TextView t : tSwap) t.setText(o.swap ? "⇄ Augen getauscht" : "⇄ Augen tauschen");
    long d = player.getDuration(), p = player.getCurrentPosition();
    if (!seeking) {
      String s = Ui.fmt(p) + (d > 0 && d != C.TIME_UNSET ? " / " + Ui.fmt(d) : " · Live");
      for (TextView t : tTime) t.setText(s);
      for (SeekBar sb : seeks) { sb.setEnabled(d > 0 && d != C.TIME_UNSET); if (d > 0) { sb.setProgress((int) (1000 * p / d)); sb.setSecondaryProgress((int) (1000 * player.getBufferedPosition() / d)); } }
    }
  }
  final Runnable tick = new Runnable() { public void run() {
    updUi();
    if (pres == null && hudOn && player != null && player.isPlaying() && System.currentTimeMillis() - lastInteract > 4000 && msg.length() == 0) setHud(false);
    ui.postDelayed(this, 500);
  } };
  long lastSave;
  void savePos() { if (player != null && !isNet && player.getDuration() > 0) { long p = player.getCurrentPosition(); Prefs3D.setPos(this, key, (p > 20000 && p < player.getDuration() - 30000) ? p : 0); } }

  void hideBars() {
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
  }
  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) hideBars(); }
  @Override protected void onPause() { super.onPause(); savePos(); if (pres == null && player != null) player.pause(); }
  @Override protected void onDestroy() {
    ui.removeCallbacksAndMessages(null);
    if (dm != null && dl != null) dm.unregisterDisplayListener(dl);
    savePos();
    if (player != null) { player.release(); player = null; }
    if (pres != null) { Presentation p = pres; pres = null; try { p.dismiss(); } catch (Exception e) {} }
    if (view != null) view.releaseAll();
    super.onDestroy();
  }
}
