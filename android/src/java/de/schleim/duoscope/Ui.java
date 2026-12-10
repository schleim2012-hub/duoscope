package de.schleim.duoscope;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Kleine Helfer für die nativen Bedienelemente (gleicher Look wie die Web-Oberfläche). */
public class Ui {
  public static final int BG = 0xFF0B0D14, CARD = 0xFF1E2230, ACC = 0xFF3B4BFF, MUT = 0xFF8A93B5;
  public static int dp(Context c, float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }
  public static GradientDrawable round(int color, float r) { GradientDrawable g = new GradientDrawable(); g.setColor(color); g.setCornerRadius(r); return g; }
  public static Button btn(Context c, String label, View.OnClickListener l) {
    Button b = new Button(c);
    b.setText(label); b.setAllCaps(false); b.setTextColor(Color.WHITE); b.setTextSize(15);
    b.setBackground(round(CARD, dp(c, 10)));
    b.setMinHeight(dp(c, 40)); b.setMinimumHeight(dp(c, 40)); b.setMinWidth(0); b.setMinimumWidth(0);
    b.setPadding(dp(c, 10), 0, dp(c, 10), 0);
    b.setOnClickListener(l);
    return b;
  }
  public static TextView text(Context c, String s, float size, int color) {
    TextView t = new TextView(c); t.setText(s); t.setTextSize(size); t.setTextColor(color); t.setGravity(Gravity.CENTER_VERTICAL); return t;
  }
  public static TextView title(Context c, String s) { TextView t = text(c, s, 16, 0xFFB9C3FF); t.setTypeface(Typeface.DEFAULT_BOLD); t.setSingleLine(true); return t; }
  public static LinearLayout row(Context c) { LinearLayout r = new LinearLayout(c); r.setOrientation(LinearLayout.HORIZONTAL); r.setGravity(Gravity.CENTER_VERTICAL); return r; }
  public static LinearLayout.LayoutParams w(Context c, float weight) { LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, weight); lp.setMargins(dp(c, 3), dp(c, 3), dp(c, 3), dp(c, 3)); return lp; }
  public static LinearLayout.LayoutParams wrap(Context c) { LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-2, -2); lp.setMargins(dp(c, 3), dp(c, 3), dp(c, 3), dp(c, 3)); return lp; }
  public static String fmt(long ms) { long t = Math.max(0, ms / 1000); long h = t / 3600, m = (t / 60) % 60, s = t % 60; return (h > 0 ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (s < 10 ? "0" : "") + s; }
  public static final String[] MODE_DE = {"2D", "Versatz", "Live-Tiefe"};
  public static final String[] LAYOUT_DE = {"2D", "SBS halb", "SBS voll", "Oben/Unten", "O/U voll"};
  public static final String[] OUT_KEYS = {"auto", "half", "full", "2d"};
  public static final String[] OUT_DE = {"Auto", "SBS halb", "SBS voll", "2D"};
  public static int idx(String[] a, String v) { for (int i = 0; i < a.length; i++) if (a[i].equals(v)) return i; return 0; }
}
