package de.schleim.duoscope;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Point;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Eingebauter 3D-Browser: YouTube- und andere Web-Links laufen hier, der Inhalt der Webseite
 * (ohne Adressleiste) erscheint live in 3D-SBS auf der Brille (über den 3D-Bildschirm mit Ausschnitt).
 */
public class BrowserActivity extends Activity {
  WebView web;
  EditText url;
  Button b3d;
  LinearLayout bar;
  FrameLayout root, full;
  View customView;
  WebChromeClient.CustomViewCallback customCb;
  boolean startedHere;
  final Handler ui = new Handler(Looper.getMainLooper());

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    final Context c = this;
    root = new FrameLayout(c); root.setBackgroundColor(Ui.BG);
    LinearLayout col = new LinearLayout(c); col.setOrientation(LinearLayout.VERTICAL);
    bar = Ui.row(c); bar.setPadding(Ui.dp(c, 6), Ui.dp(c, 4), Ui.dp(c, 6), Ui.dp(c, 4)); bar.setBackgroundColor(Ui.BG);
    bar.addView(Ui.btn(c, "←", new View.OnClickListener() { public void onClick(View v) { if (web.canGoBack()) web.goBack(); else finish(); } }), Ui.wrap(c));
    url = new EditText(c); url.setSingleLine(true); url.setTextColor(Color.WHITE); url.setHintTextColor(Ui.MUT); url.setTextSize(15);
    url.setHint("YouTube- oder Web-Link"); url.setImeOptions(EditorInfo.IME_ACTION_GO); url.setInputType(android.text.InputType.TYPE_TEXT_VARIATION_URI | android.text.InputType.TYPE_CLASS_TEXT);
    url.setBackground(Ui.round(Ui.CARD, Ui.dp(c, 10))); url.setPadding(Ui.dp(c, 12), Ui.dp(c, 6), Ui.dp(c, 12), Ui.dp(c, 6));
    url.setOnEditorActionListener(new TextView.OnEditorActionListener() { public boolean onEditorAction(TextView v, int a, KeyEvent e) { go(url.getText().toString()); return true; } });
    bar.addView(url, Ui.w(c, 1));
    bar.addView(Ui.btn(c, "Los", new View.OnClickListener() { public void onClick(View v) { go(url.getText().toString()); } }), Ui.wrap(c));
    b3d = Ui.btn(c, "", new View.OnClickListener() { public void onClick(View v) { toggle3D(); } });
    bar.addView(b3d, Ui.wrap(c));
    col.addView(bar, new LinearLayout.LayoutParams(-1, -2));
    web = new WebView(c);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
    s.setLoadWithOverviewMode(true); s.setUseWideViewPort(true); s.setSupportMultipleWindows(false);
    web.setBackgroundColor(Color.BLACK);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        String sc = r.getUrl().getScheme();
        if ("http".equals(sc) || "https".equals(sc)) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception e) {}
        return true;
      }
      @Override public void onPageFinished(WebView v, String u) { if (!url.hasFocus()) url.setText(u); }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public void onShowCustomView(View v, CustomViewCallback cb) {
        if (customView != null) { cb.onCustomViewHidden(); return; }
        customView = v; customCb = cb;
        full = new FrameLayout(c); full.setBackgroundColor(Color.BLACK);
        full.addView(v, new FrameLayout.LayoutParams(-1, -1));
        root.addView(full, new FrameLayout.LayoutParams(-1, -1));
        immersive(true); ui.postDelayed(updCrop, 300);
      }
      @Override public void onHideCustomView() { exitFull(); }
    });
    col.addView(web, new LinearLayout.LayoutParams(-1, 0, 1f));
    root.addView(col, new FrameLayout.LayoutParams(-1, -1));
    setContentView(root);
    web.addOnLayoutChangeListener(new View.OnLayoutChangeListener() { public void onLayoutChange(View v, int l, int t, int r, int bt, int ol, int ot, int or, int ob) { ui.post(updCrop); } });
    String u = extractUrl(getIntent());
    if (u == null) u = "https://m.youtube.com/";
    go(u);
    upd3dBtn();
  }

  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); String u = extractUrl(i); if (u != null) go(u); }

  static String extractUrl(Intent i) {
    if (i == null) return null;
    String s = i.getStringExtra("url");
    if (s == null && i.getData() != null) s = i.getData().toString();
    if (s == null) s = i.getStringExtra(Intent.EXTRA_TEXT);
    if (s == null) return null;
    java.util.regex.Matcher m = java.util.regex.Pattern.compile("https?://\\S+").matcher(s);
    return m.find() ? m.group() : s.trim();
  }

  void go(String u) {
    u = u.trim(); if (u.isEmpty()) return;
    if (!u.matches("^[a-zA-Z][a-zA-Z0-9+.-]*://.*")) u = u.contains(".") && !u.contains(" ") ? "https://" + u : "https://duckduckgo.com/?q=" + Uri.encode(u);
    url.setText(u); url.clearFocus();
    InputMethodManager im = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE); if (im != null) im.hideSoftInputFromWindow(url.getWindowToken(), 0);
    web.loadUrl(u);
  }

  void toggle3D() {
    if (Screen3DService.running()) { stopService(new Intent(this, Screen3DService.class)); startedHere = false; ui.postDelayed(upd3d, 300); return; }
    startedHere = true;
    startActivity(new Intent(this, ProjectionRequestActivity.class));
  }
  final Runnable upd3d = new Runnable() { public void run() { upd3dBtn(); } };
  void upd3dBtn() { b3d.setText(Screen3DService.running() ? "3D an ✓" : "3D auf Brille"); b3d.setBackground(Ui.round(Screen3DService.running() ? Ui.ACC : Ui.CARD, Ui.dp(this, 10))); }

  /** Nur den Webseiten-Inhalt (bzw. das Vollbild-Video) auf die Brille geben. */
  final Runnable updCrop = new Runnable() { public void run() {
    if (!hasWindowFocus() && customView == null) return;
    View v = customView != null ? full : web;
    if (v == null || v.getWidth() == 0) return;
    Point p = new Point(); getWindowManager().getDefaultDisplay().getRealSize(p);
    int[] loc = new int[2]; v.getLocationOnScreen(loc);
    float x = loc[0] / (float) p.x, y = loc[1] / (float) p.y, w = v.getWidth() / (float) p.x, h = v.getHeight() / (float) p.y;
    Screen3DService.setCrop(new float[]{clamp(x), clamp(y), Math.min(w, 1 - clamp(x)), Math.min(h, 1 - clamp(y))});
  } };
  static float clamp(float v) { return Math.max(0, Math.min(1, v)); }

  void exitFull() {
    if (customView == null) return;
    root.removeView(full); full = null; customView = null;
    if (customCb != null) customCb.onCustomViewHidden(); customCb = null;
    immersive(false); ui.postDelayed(updCrop, 300);
  }
  void immersive(boolean on) {
    getWindow().getDecorView().setSystemUiVisibility(on ? (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION) : 0);
  }

  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); upd3dBtn(); if (f) ui.postDelayed(updCrop, 200); }
  @Override protected void onResume() { super.onResume(); web.onResume(); upd3dBtn(); ui.postDelayed(updCrop, 300); }
  @Override protected void onPause() { super.onPause(); Screen3DService.setCrop(null); }
  @Override public void onBackPressed() { if (customView != null) { exitFull(); return; } if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
  @Override protected void onDestroy() {
    Screen3DService.setCrop(null);
    if (startedHere && Screen3DService.running()) stopService(new Intent(this, Screen3DService.class));
    ui.removeCallbacksAndMessages(null);
    ViewGroup p = (ViewGroup) web.getParent(); if (p != null) p.removeView(web);
    web.destroy();
    super.onDestroy();
  }
}
