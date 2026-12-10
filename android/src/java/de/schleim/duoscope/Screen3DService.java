package de.schleim.duoscope;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.service.quicksettings.TileService;
import android.util.DisplayMetrics;
import android.view.Display;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Systemweiter 3D-Modus: Bildschirmaufnahme (MediaProjection) des Handys → OpenGL → 3D-SBS auf der Brille
 * (Brille als zweites Display). Das Handy bleibt normal bedienbar. Schalter: Schnelleinstellungs-Kachel,
 * schwebender 3D-Knopf, Benachrichtigung.
 */
public class Screen3DService extends Service {
  static volatile Screen3DService instance;
  static final String CH = "duo3d", ACT_STOP = "de.schleim.duoscope.STOP3D", ACT_TOGGLE = "de.schleim.duoscope.TOGGLE3D";
  static final float[] NO_CROP = {0, 0, 1, 1};
  static volatile float[] crop = NO_CROP;

  final StereoGL.Opts o = new StereoGL.Opts();
  final Handler ui = new Handler(Looper.getMainLooper());
  MediaProjection mp;
  VirtualDisplay vd;
  StereoView view;
  WindowManager extWm, wm;
  TextView bubble;
  DisplayManager dm;
  Display ext;
  int capW, capH, capDpi;
  int savedMode = 2;
  DisplayManager.DisplayListener dl;

  public static boolean running() { return instance != null; }
  /** Ausschnitt (normiert, y nach unten) – z. B. nur der Inhalt des 3D-Browsers. null = ganzer Bildschirm. */
  public static void setCrop(float[] c) { crop = c == null ? NO_CROP : c; Screen3DService s = instance; if (s != null) s.applyCrop(); }

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public int onStartCommand(Intent i, int flags, int startId) {
    if (i != null && ACT_STOP.equals(i.getAction())) { stopSelf(); return START_NOT_STICKY; }
    if (i != null && ACT_TOGGLE.equals(i.getAction())) { toggle3D(); return START_NOT_STICKY; }
    if (mp != null) return START_NOT_STICKY;
    startFg();
    int code = i == null ? 0 : i.getIntExtra("code", 0);
    Intent data = i == null ? null : (Intent) i.getParcelableExtra("data");
    if (data == null) { stopSelf(); return START_NOT_STICKY; }
    try {
      MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
      mp = mpm.getMediaProjection(code, data);
    } catch (Exception e) { mp = null; }
    if (mp == null) { toast("3D-Bildschirm: Aufnahme nicht erlaubt"); stopSelf(); return START_NOT_STICKY; }
    mp.registerCallback(new MediaProjection.Callback() { @Override public void onStop() { ui.post(new Runnable() { public void run() { stopSelf(); } }); } }, ui);
    instance = this;
    Prefs3D.load(this, o, "screen.");
    savedMode = o.depthMode == 0 ? 2 : o.depthMode;
    dm = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
    wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
    if (!showOnGlasses()) { toast("Keine Brille als zweites Display gefunden – Brille per USB-C anschließen (Bildschirm spiegeln)."); stopSelf(); return START_NOT_STICKY; }
    showBubble();
    dl = new DisplayManager.DisplayListener() {
      public void onDisplayAdded(int id) {}
      public void onDisplayRemoved(int id) { if (ext != null && ext.getDisplayId() == id) stopSelf(); }
      public void onDisplayChanged(int id) { if (id == Display.DEFAULT_DISPLAY) resizeCapture(); }
    };
    dm.registerDisplayListener(dl, ui);
    updateTile();
    return START_NOT_STICKY;
  }

  void startFg() {
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CH, "3D-Bildschirm", NotificationManager.IMPORTANCE_LOW));
    PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, Screen3DService.class).setAction(ACT_STOP), PendingIntent.FLAG_IMMUTABLE);
    PendingIntent tog = PendingIntent.getService(this, 2, new Intent(this, Screen3DService.class).setAction(ACT_TOGGLE), PendingIntent.FLAG_IMMUTABLE);
    Notification n = new Notification.Builder(this, CH).setSmallIcon(R.drawable.ic_3d).setContentTitle("3D-Bildschirm aktiv")
        .setContentText("Alle Apps erscheinen in 3D auf der Brille. Kopiergeschützte Apps (z. B. Netflix) bleiben schwarz.")
        .setOngoing(true)
        .addAction(new Notification.Action.Builder(null, "3D an/aus", tog).build())
        .addAction(new Notification.Action.Builder(null, "Beenden", stop).build()).build();
    if (Build.VERSION.SDK_INT >= 29) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
    else startForeground(7, n);
  }

  public static Display findGlasses(Context c) {
    DisplayManager d = (DisplayManager) c.getSystemService(Context.DISPLAY_SERVICE);
    Display[] ds = d.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION);
    return ds.length > 0 ? ds[0] : null;
  }

  boolean showOnGlasses() {
    ext = findGlasses(this);
    if (ext == null) return false;
    Context dc = Build.VERSION.SDK_INT >= 30 ? createWindowContext(ext, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, null) : createDisplayContext(ext);
    extWm = (WindowManager) dc.getSystemService(Context.WINDOW_SERVICE);
    view = new StereoView(dc, o, new StereoView.Listener() { public void onSurface(Surface s, android.graphics.SurfaceTexture st) { startCapture(s); } });
    computeCapSize();
    view.setBufferSize(capW, capH);
    view.setSourceSize(capW, capH);
    applyCrop();
    WindowManager.LayoutParams lp = new WindowManager.LayoutParams(-1, -1, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
            | WindowManager.LayoutParams.FLAG_FULLSCREEN | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON, PixelFormat.OPAQUE);
    if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    try { extWm.addView(view, lp); } catch (Exception e) { toast("3D-Bildschirm: Anzeige auf der Brille nicht erlaubt (Überlagern-Recht?)"); view = null; return false; }
    return true;
  }

  /** Aufnahmegröße = Handy-Bildschirm, lange Seite auf max. 1920 begrenzt (spart Akku, Brille hat 1920 je Auge). */
  void computeCapSize() {
    Display d = wm.getDefaultDisplay();
    Point p = new Point(); d.getRealSize(p);
    DisplayMetrics dmx = new DisplayMetrics(); d.getRealMetrics(dmx);
    float k = Math.min(1f, 1920f / Math.max(p.x, p.y));
    capW = Math.max(2, Math.round(p.x * k) & ~1); capH = Math.max(2, Math.round(p.y * k) & ~1);
    capDpi = Math.max(120, Math.round(dmx.densityDpi * k));
  }

  void startCapture(Surface s) {
    if (mp == null) return;
    try {
      if (vd != null) { vd.setSurface(s); return; }
      vd = mp.createVirtualDisplay("Duoscope3D", capW, capH, capDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, s, null, ui);
    } catch (Exception e) { toast("3D-Bildschirm: Aufnahme fehlgeschlagen"); stopSelf(); }
  }

  void resizeCapture() {
    if (vd == null || view == null) return;
    int ow = capW, oh = capH;
    computeCapSize();
    if (ow == capW && oh == capH) return;
    view.setBufferSize(capW, capH);
    view.setSourceSize(capW, capH);
    try { vd.resize(capW, capH, capDpi); } catch (Exception e) {}
  }

  void applyCrop() { float[] c = crop; o.cropX = c[0]; o.cropY = c[1]; o.cropW = c[2]; o.cropH = c[3]; if (view != null) view.requestRender(); }

  void toggle3D() {
    if (instance == null) return;
    if (o.depthMode == 0) o.depthMode = savedMode; else { savedMode = o.depthMode; o.depthMode = 0; }
    Prefs3D.save(this, o, "screen.");
    if (view != null) view.requestRender();
    if (bubble != null) bubble.setText(o.depthMode == 0 ? "2D" : "3D");
    toast(o.depthMode == 0 ? "3D aus (2D auf der Brille)" : "3D an");
  }

  /** Schwebender Knopf auf dem Handy: Tippen = 3D an/aus, Lange drücken = Beenden, Ziehen = verschieben. */
  void showBubble() {
    if (Build.VERSION.SDK_INT >= 23 && !Settings.canDrawOverlays(this)) return;
    bubble = new TextView(this);
    bubble.setText(o.depthMode == 0 ? "2D" : "3D");
    bubble.setTextColor(0xFFFFFFFF); bubble.setTextSize(15); bubble.setGravity(Gravity.CENTER);
    bubble.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
    android.graphics.drawable.GradientDrawable g = new android.graphics.drawable.GradientDrawable();
    g.setShape(android.graphics.drawable.GradientDrawable.OVAL); g.setColor(0xCC3B4BFF); g.setStroke(Ui.dp(this, 2), 0xFFFFFFFF);
    bubble.setBackground(g);
    int sz = Ui.dp(this, 52);
    final WindowManager.LayoutParams lp = new WindowManager.LayoutParams(sz, sz, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT);
    lp.gravity = Gravity.TOP | Gravity.START; lp.x = Ui.dp(this, 8); lp.y = Ui.dp(this, 160);
    bubble.setOnTouchListener(new View.OnTouchListener() {
      float sx, sy; int lx, ly; long down; boolean moved;
      final Runnable longPress = new Runnable() { public void run() { if (!moved) { toast("3D-Bildschirm beendet"); stopSelf(); } } };
      public boolean onTouch(View v, MotionEvent e) {
        switch (e.getActionMasked()) {
          case MotionEvent.ACTION_DOWN: sx = e.getRawX(); sy = e.getRawY(); lx = lp.x; ly = lp.y; moved = false; down = System.currentTimeMillis(); ui.postDelayed(longPress, 700); return true;
          case MotionEvent.ACTION_MOVE:
            if (Math.abs(e.getRawX() - sx) + Math.abs(e.getRawY() - sy) > Ui.dp(Screen3DService.this, 8)) { moved = true; ui.removeCallbacks(longPress); }
            if (moved) { lp.x = lx + (int) (e.getRawX() - sx); lp.y = ly + (int) (e.getRawY() - sy); try { wm.updateViewLayout(bubble, lp); } catch (Exception x) {} }
            return true;
          case MotionEvent.ACTION_UP:
            ui.removeCallbacks(longPress);
            if (!moved && System.currentTimeMillis() - down < 700) toggle3D();
            return true;
          case MotionEvent.ACTION_CANCEL: ui.removeCallbacks(longPress); return true;
        }
        return false;
      }
    });
    try { wm.addView(bubble, lp); } catch (Exception e) { bubble = null; }
  }

  void toast(final String m) { ui.post(new Runnable() { public void run() { Toast.makeText(getApplicationContext(), m, Toast.LENGTH_LONG).show(); } }); }
  void updateTile() { if (Build.VERSION.SDK_INT >= 24) try { TileService.requestListeningState(this, new ComponentName(this, Screen3DTile.class)); } catch (Exception e) {} }

  @Override public void onDestroy() {
    instance = null;
    if (dl != null && dm != null) dm.unregisterDisplayListener(dl);
    if (vd != null) { try { vd.release(); } catch (Exception e) {} vd = null; }
    if (mp != null) { try { mp.stop(); } catch (Exception e) {} mp = null; }
    if (view != null) { try { extWm.removeView(view); } catch (Exception e) {} view.releaseAll(); view = null; }
    if (bubble != null) { try { wm.removeView(bubble); } catch (Exception e) {} bubble = null; }
    updateTile();
    super.onDestroy();
  }
}
