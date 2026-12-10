package de.schleim.duoscope;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import org.json.JSONObject;

/** Läuft im Vordergrund, damit die Umwandlung auch bei ausgeschaltetem Bildschirm weiterläuft. */
public class ConvertService extends Service {
  public interface Listener { void onStatus(String json); }
  static volatile Listener listener;
  static volatile String lastStatus = "{\"state\":\"idle\"}";
  static volatile Converter cur;
  static final String CH = "duoconv", ACT_CANCEL = "de.schleim.duoscope.CONV_CANCEL", ACT_STOP = "de.schleim.duoscope.CONV_STOP";
  PowerManager.WakeLock wl;
  Notification.Builder nb;
  NotificationManager nm;

  public static boolean running() { return cur != null; }
  static void emit(String state, float p, String msg, int frames, long eta) {
    try {
      JSONObject o = new JSONObject(); o.put("state", state); o.put("p", p); o.put("msg", msg); o.put("frames", frames); o.put("eta", eta);
      lastStatus = o.toString();
      Listener l = listener; if (l != null) l.onStatus(lastStatus);
    } catch (Exception e) {}
  }

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public int onStartCommand(Intent i, int f, int id) {
    if (i != null && ACT_CANCEL.equals(i.getAction())) { Converter c = cur; if (c != null) c.cancel = true; return START_NOT_STICKY; }
    if (i != null && ACT_STOP.equals(i.getAction())) { Converter c = cur; if (c != null) c.stop = true; return START_NOT_STICKY; }
    if (cur != null || i == null || i.getData() == null) return START_NOT_STICKY;
    nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CH, "Video umwandeln", NotificationManager.IMPORTANCE_LOW));
    PendingIntent cancel = PendingIntent.getService(this, 11, new Intent(this, ConvertService.class).setAction(ACT_CANCEL), PendingIntent.FLAG_IMMUTABLE);
    PendingIntent open = PendingIntent.getActivity(this, 12, new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
    nb = new Notification.Builder(this, CH).setSmallIcon(R.drawable.ic_3d).setContentTitle("Video wird in 3D umgewandelt").setContentText("Start …")
        .setOngoing(true).setOnlyAlertOnce(true).setProgress(1000, 0, false).setContentIntent(open)
        .addAction(new Notification.Action.Builder(null, "Abbrechen", cancel).build());
    if (Build.VERSION.SDK_INT >= 29) startForeground(8, nb.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(8, nb.build());
    PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
    wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "duoscope:convert"); wl.acquire(12 * 3600 * 1000L);
    final Uri src = i.getData();
    final Converter c = new Converter(getApplicationContext(), src, i.getStringExtra("out"), i.getBooleanExtra("full", false), i.getFloatExtra("strength", 0.03f));
    cur = c;
    emit("run", 0, "Start …", 0, -1);
    new Thread(new Runnable() { public void run() {
      final long t0 = System.currentTimeMillis();
      try {
        c.run(new Converter.Progress() { public void on(float frac, long doneUs, long totalUs, int frames) {
          long el = System.currentTimeMillis() - t0; long eta = frac > 0.01f ? (long) (el / frac - el) / 1000 : -1;
          String m = Ui.fmt(doneUs / 1000) + " / " + Ui.fmt(totalUs / 1000) + " · " + frames + " Bilder" + (eta >= 0 ? " · Rest ca. " + Ui.fmt(eta * 1000) : "");
          emit("run", frac, m, frames, eta);
          nb.setProgress(1000, (int) (frac * 1000), false).setContentText(m); nm.notify(8, nb.build());
        } });
        emit("done", 1, "Fertig! Gespeichert in " + c.savedAs + " (" + c.frames + " Bilder)" + (c.audioSkipped ? " – Tonformat konnte nicht übernommen werden" : ""), c.frames, 0);
      } catch (InterruptedException e) {
        emit("cancel", 0, "Abgebrochen", c.frames, 0);
      } catch (Throwable e) {
        emit("error", 0, "Umwandlung nicht möglich: " + e.getMessage(), c.frames, 0);
      } finally {
        cur = null;
        try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception e) {}
        stopForeground(true);
        stopSelf();
      }
    } }, "duoscope-convert").start();
    return START_NOT_STICKY;
  }
}
