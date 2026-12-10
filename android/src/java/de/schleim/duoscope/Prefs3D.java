package de.schleim.duoscope;

import android.content.Context;
import android.content.SharedPreferences;

/** Gemeinsame 3D-Einstellungen für Player, 3D-Bildschirm und Browser. */
public class Prefs3D {
  static SharedPreferences sp(Context c) { return c.getSharedPreferences("duo3d", Context.MODE_PRIVATE); }
  public static void load(Context c, StereoGL.Opts o, String prefix) {
    SharedPreferences p = sp(c);
    o.depthMode = p.getInt(prefix + "mode", 2);
    o.strength = p.getFloat("strength", 0.022f);
    o.focus = p.getFloat("focus", 0.35f);
    o.dist = p.getFloat("dist", 0.012f);
    o.size = p.getFloat(prefix + "size", "screen.".equals(prefix) ? 1f : 0.92f);
    o.swap = p.getBoolean("swap", false);
    o.output = p.getString("output", "auto");
  }
  public static void save(Context c, StereoGL.Opts o, String prefix) {
    sp(c).edit().putInt(prefix + "mode", o.depthMode).putFloat("strength", o.strength).putFloat("focus", o.focus)
        .putFloat("dist", o.dist).putFloat(prefix + "size", o.size).putBoolean("swap", o.swap).putString("output", o.output).apply();
  }
  public static long getPos(Context c, String key) { return sp(c).getLong("pos:" + key, 0); }
  public static void setPos(Context c, String key, long ms) { sp(c).edit().putLong("pos:" + key, ms).apply(); }
}
