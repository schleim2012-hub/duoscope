package de.schleim.duoscope;

import android.app.Activity;
import android.app.Presentation;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.content.ContentUris;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.util.LruCache;
import android.util.Size;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import android.graphics.Color;
import android.graphics.Typeface;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.Display;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
  static final String HOST = "appassets.androidplatform.net";
  static final String ORIGIN = "https://" + HOST;
  WebView web;
  FrameLayout root;
  ValueCallback<Uri[]> fileCb;
  final ArrayList<Uri> media = new ArrayList<>();
  final ArrayList<String> mediaMime = new ArrayList<>();
  final Map<Integer, ParcelFileDescriptor> saves = new HashMap<>();
  final Map<Integer, Uri> saveUris = new HashMap<>();
  final Map<Integer, String> saveNames = new HashMap<>();
  int saveSeq = 1;
  Handler ui = new Handler(Looper.getMainLooper());
  DisplayManager dm;
  Presentation pres;
  View remote;
  TextView rTitle, rTime;
  SeekBar rSeek;
  boolean rSeeking = false;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    WebView.setWebContentsDebuggingEnabled(true);
    web = new WebView(this);
    web.setBackgroundColor(Color.BLACK);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setTextZoom(100);
    web.addJavascriptInterface(new Bridge(), "Android");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!HOST.equals(u.getHost())) return null;
        String p = u.getPath();
        if (p == null || p.equals("/")) p = "/index.html";
        if (p.startsWith("/media/")) return serveMedia(p, r.getRequestHeaders());
        if (p.startsWith("/thumb/")) return serveThumb(p);
        return serveAsset(p);
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        if (HOST.equals(u.getHost())) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) {}
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (fileCb != null) fileCb.onReceiveValue(null);
        fileCb = cb;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        String[] acc = p.getAcceptTypes();
        ArrayList<String> types = new ArrayList<>();
        if (acc != null) for (String a : acc) for (String t : a.split(",")) { t = t.trim(); if (t.length() > 0 && t.contains("/")) types.add(t); }
        if (types.size() == 1) i.setType(types.get(0));
        else { i.setType("*/*"); if (types.size() > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0])); }
        if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try { startActivityForResult(i, 41); } catch (Exception e) { fileCb = null; return false; }
        return true;
      }
    });
    root = new FrameLayout(this);
    root.setBackgroundColor(Color.BLACK);
    root.addView(web, new FrameLayout.LayoutParams(-1, -1));
    setContentView(root);
    hideBars();
    handleIntent(getIntent());
    web.loadUrl(ORIGIN + "/index.html");
    dm = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
    dm.registerDisplayListener(new DisplayManager.DisplayListener() {
      public void onDisplayAdded(int id) { notifyDisplays(); }
      public void onDisplayRemoved(int id) { if (pres != null && pres.getDisplay().getDisplayId() == id) stopPres(); notifyDisplays(); }
      public void onDisplayChanged(int id) { notifyDisplays(); }
    }, ui);
    ConvertService.listener = new ConvertService.Listener() { public void onStatus(String j) { js("window.onConvStatus&&onConvStatus(" + JSONObject.quote(j) + ")"); } };
  }

  Display extDisplay() {
    Display[] ds = dm.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION);
    return ds.length > 0 ? ds[0] : null;
  }
  String displayInfo() {
    Display d = extDisplay();
    if (d == null) return "null";
    android.graphics.Point pt = new android.graphics.Point();
    d.getRealSize(pt);
    return "{\"w\":" + pt.x + ",\"h\":" + pt.y + ",\"name\":" + JSONObject.quote(d.getName()) + ",\"active\":" + (pres != null) + "}";
  }
  void notifyDisplays() { js("window.onExtDisplay&&onExtDisplay(" + displayInfo() + ")"); }
  void js(final String code) { ui.post(new Runnable() { public void run() { if (web != null) web.evaluateJavascript(code, null); } }); }

  // ---------- Presentation (Brille als eigenes Display) ----------
  void startPres() {
    Display d = extDisplay();
    if (d == null || pres != null) return;
    pres = new Presentation(this, d);
    pres.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    ((ViewGroup) web.getParent()).removeView(web);
    pres.setContentView(web);
    pres.setOnDismissListener(new android.content.DialogInterface.OnDismissListener() { public void onDismiss(android.content.DialogInterface di) { if (pres != null) { pres = null; restoreWeb(); } } });
    pres.show();
    root.addView(remote = buildRemote(), new FrameLayout.LayoutParams(-1, -1));
    js("window.onPresentation&&onPresentation(true)");
  }
  void stopPres() {
    if (pres == null) return;
    Presentation p = pres; pres = null;
    try { p.dismiss(); } catch (Exception e) {}
    restoreWeb();
  }
  void restoreWeb() {
    ViewGroup par = (ViewGroup) web.getParent();
    if (par != null) par.removeView(web);
    if (remote != null) { root.removeView(remote); remote = null; }
    root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
    hideBars();
    js("window.onPresentation&&onPresentation(false)");
  }
  Button btn(LinearLayout row, String label, final String cmd) {
    Button b = new Button(this);
    b.setText(label); b.setTextSize(18); b.setAllCaps(false); b.setTextColor(Color.WHITE);
    b.setBackgroundColor(0xFF1E2230);
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -1, 1f); lp.setMargins(6, 6, 6, 6);
    row.addView(b, lp);
    b.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { js("window.remote&&remote(" + JSONObject.quote(cmd) + ")"); } });
    return b;
  }
  LinearLayout row(LinearLayout col, float w) {
    LinearLayout r = new LinearLayout(this); r.setOrientation(LinearLayout.HORIZONTAL);
    col.addView(r, new LinearLayout.LayoutParams(-1, 0, w));
    return r;
  }
  View buildRemote() {
    LinearLayout col = new LinearLayout(this);
    col.setOrientation(LinearLayout.VERTICAL); col.setBackgroundColor(0xFF0B0D14); col.setPadding(24, 16, 24, 16);
    rTitle = new TextView(this); rTitle.setTextColor(0xFFB9C3FF); rTitle.setTextSize(16); rTitle.setTypeface(Typeface.DEFAULT_BOLD);
    rTitle.setText("Duoscope – Fernbedienung (Bild läuft auf der Brille)");
    col.addView(rTitle);
    LinearLayout sr = new LinearLayout(this); sr.setGravity(Gravity.CENTER_VERTICAL);
    rTime = new TextView(this); rTime.setTextColor(Color.WHITE); rTime.setTextSize(14); rTime.setText("0:00 / 0:00");
    rSeek = new SeekBar(this); rSeek.setMax(1000);
    rSeek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
      public void onProgressChanged(SeekBar s, int p, boolean user) { if (user) js("window.remote&&remote('seekFrac'," + (p / 1000.0) + ")"); }
      public void onStartTrackingTouch(SeekBar s) { rSeeking = true; }
      public void onStopTrackingTouch(SeekBar s) { rSeeking = false; }
    });
    sr.addView(rTime); sr.addView(rSeek, new LinearLayout.LayoutParams(0, -2, 1f));
    col.addView(sr);
    LinearLayout r1 = row(col, 1);
    btn(r1, "⏪ 10 s", "back10"); btn(r1, "⏯ Play/Pause", "toggle"); btn(r1, "10 s ⏩", "fwd10");
    LinearLayout r2 = row(col, 1);
    btn(r2, "Tiefe −", "depthDown"); btn(r2, "3D-Modus", "depthMode"); btn(r2, "Tiefe +", "depthUp");
    LinearLayout r3 = row(col, 1);
    btn(r3, "Leinwand näher", "distDown"); btn(r3, "Szene", "scene"); btn(r3, "Leinwand weiter", "distUp");
    LinearLayout r4 = row(col, 1);
    btn(r4, "Kleiner", "sizeDown"); btn(r4, "Zentrieren", "recenter"); btn(r4, "Größer", "sizeUp");
    LinearLayout r5 = row(col, 1);
    btn(r5, "Augen tauschen", "swap"); btn(r5, "Zurück", "back");
    Button off = btn(r5, "Bild aufs Handy", "noop");
    off.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { stopPres(); } });
    // Touchpad für Umsehen (360°/Kino)
    TextView pad = new TextView(this); pad.setText("Wischen = umsehen · Doppeltipp = Play/Pause"); pad.setGravity(Gravity.CENTER);
    pad.setTextColor(0xFF6C7393); pad.setBackgroundColor(0xFF141826);
    LinearLayout.LayoutParams plp = new LinearLayout.LayoutParams(-1, 0, 1.4f); plp.setMargins(6, 6, 6, 6);
    col.addView(pad, plp);
    pad.setOnTouchListener(new View.OnTouchListener() {
      float lx, ly; long lastUp;
      public boolean onTouch(View v, MotionEvent e) {
        switch (e.getActionMasked()) {
          case MotionEvent.ACTION_DOWN: lx = e.getX(); ly = e.getY(); return true;
          case MotionEvent.ACTION_MOVE:
            js("window.remote&&remote('look',[" + (e.getX() - lx) / v.getWidth() + "," + (e.getY() - ly) / v.getHeight() + "])");
            lx = e.getX(); ly = e.getY(); return true;
          case MotionEvent.ACTION_UP:
            long now = System.currentTimeMillis();
            if (now - lastUp < 300) js("window.remote&&remote('toggle')");
            lastUp = now; return true;
        }
        return false;
      }
    });
    return col;
  }
  static String fmt(double s) { int t = (int) Math.max(0, s); int h = t / 3600, m = (t / 60) % 60, sec = t % 60; return (h > 0 ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (sec < 10 ? "0" : "") + sec; }

  // ---------- Dateien (Assets + Medien) ----------
  static String mimeOf(String p) {
    String l = p.toLowerCase();
    if (l.endsWith(".html")) return "text/html";
    if (l.endsWith(".js") || l.endsWith(".mjs")) return "text/javascript";
    if (l.endsWith(".css")) return "text/css";
    if (l.endsWith(".wasm")) return "application/wasm";
    if (l.endsWith(".png")) return "image/png";
    if (l.endsWith(".jpg") || l.endsWith(".jpeg")) return "image/jpeg";
    if (l.endsWith(".svg")) return "image/svg+xml";
    if (l.endsWith(".json")) return "application/json";
    if (l.endsWith(".mp4")) return "video/mp4";
    return "application/octet-stream";
  }
  Map<String, String> baseHeaders() {
    Map<String, String> h = new HashMap<>();
    h.put("Cross-Origin-Opener-Policy", "same-origin");
    h.put("Cross-Origin-Embedder-Policy", "require-corp");
    h.put("Cross-Origin-Resource-Policy", "same-origin");
    h.put("Cache-Control", "no-cache");
    return h;
  }
  WebResourceResponse serveAsset(String p) {
    try {
      InputStream in = getAssets().open("www" + p);
      String m = mimeOf(p);
      return new WebResourceResponse(m, m.startsWith("text") ? "utf-8" : null, 200, "OK", baseHeaders(), in);
    } catch (IOException e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", baseHeaders(), null);
    }
  }
  WebResourceResponse serveMedia(String p, Map<String, String> req) {
    try {
      int id = Integer.parseInt(p.substring(7).split("[/.]")[0]);
      Uri u = media.get(id);
      AssetFileDescriptor afd = getContentResolver().openAssetFileDescriptor(u, "r");
      long len = afd.getLength();
      if (len < 0) len = querySize(u);
      String range = null;
      for (Map.Entry<String, String> e : req.entrySet()) if (e.getKey().equalsIgnoreCase("Range")) range = e.getValue();
      long start = 0, end = len - 1;
      boolean suffix = false, single = false;
      if (range != null && range.startsWith("bytes=") && !range.contains(",") && len > 0) {
        String[] se = range.substring(6).split("-", -1);
        if (se[0].trim().length() > 0) { start = Long.parseLong(se[0].trim()); single = true; }
        if (se.length > 1 && se[1].trim().length() > 0) {
          if (se[0].trim().length() == 0) { suffix = true; start = Math.max(0, len - Long.parseLong(se[1].trim())); }
          else end = Math.min(len - 1, Long.parseLong(se[1].trim()));
        }
      } else range = null;
      if (len > 0 && start >= len) {
        afd.close();
        Map<String, String> h = baseHeaders(); h.put("Content-Range", "bytes */" + len);
        return new WebResourceResponse("text/plain", "utf-8", 416, "Range Not Satisfiable", h, null);
      }
      // Android-WebView überspringt bei "bytes=N-" selbst noch einmal N Bytes im Stream (Chromium InputStreamReader).
      // Darum: Vorspann der Länge N, der nur übersprungen, nie gelesen wird. Ohne das liefen nur kurze Videos.
      InputStream in = new RangeStream(afd, start, end + 1, (range != null && single && !suffix) ? start : 0);
      Map<String, String> h = baseHeaders();
      h.put("Accept-Ranges", "bytes");
      h.put("Content-Length", String.valueOf(end - start + 1));
      String mime = mediaMime.get(id);
      if (range != null) {
        h.put("Content-Range", "bytes " + start + "-" + end + "/" + len);
        return new WebResourceResponse(mime, null, 206, "Partial Content", h, in);
      }
      return new WebResourceResponse(mime, null, 200, "OK", h, in);
    } catch (Exception e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", baseHeaders(), null);
    }
  }
  /** Liest Datei-Bereich [pos,end) per positionsgenauem Lesen (pread); optional mit überspringbarem Vorspann. */
  static class RangeStream extends InputStream {
    final AssetFileDescriptor afd; final FileChannel ch; final long base; long pos, end, prefix;
    InputStream seq; // Fallback für nicht-suchbare Quellen (Pipes)
    RangeStream(AssetFileDescriptor a, long start, long endExcl, long prefixLen) throws IOException {
      afd = a; base = Math.max(0, a.getStartOffset()); pos = start; end = endExcl; prefix = prefixLen;
      FileChannel c = null;
      try { c = new FileInputStream(a.getFileDescriptor()).getChannel(); c.size(); c.read(ByteBuffer.allocate(1), base + start); } catch (Exception e) { c = null; }
      ch = c;
      if (ch == null) { seq = a.createInputStream(); long sk = start; while (sk > 0) { long r = seq.skip(sk); if (r <= 0) break; sk -= r; } }
    }
    @Override public int available() { long t = prefix + Math.max(0, end - pos); return t > Integer.MAX_VALUE ? 0 : (int) t; }
    @Override public long skip(long n) throws IOException {
      if (n <= 0) return 0;
      if (prefix > 0) { long s = Math.min(Math.min(n, prefix), Integer.MAX_VALUE); prefix -= s; return s; }
      long s = Math.min(Math.min(n, end - pos), Integer.MAX_VALUE); if (s <= 0) return 0;
      if (seq != null) s = seq.skip(s);
      pos += s; return s;
    }
    @Override public int read() throws IOException { byte[] b = new byte[1]; int r = read(b, 0, 1); return r < 0 ? -1 : b[0] & 0xff; }
    @Override public int read(byte[] b, int off, int l) throws IOException {
      if (pos >= end) return -1;
      int want = (int) Math.min(l, end - pos);
      int r = seq != null ? seq.read(b, off, want) : ch.read(ByteBuffer.wrap(b, off, want), base + pos);
      if (r <= 0) return -1;
      pos += r; return r;
    }
    @Override public void close() throws IOException { try { if (seq != null) seq.close(); } finally { afd.close(); } }
  }
  long querySize(Uri u) {
    try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.SIZE}, null, null, null)) { if (c != null && c.moveToFirst()) return c.getLong(0); } catch (Exception e) {}
    return -1;
  }
  String queryName(Uri u) {
    try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst()) return c.getString(0); } catch (Exception e) {}
    String s = u.getLastPathSegment(); return s == null ? "Datei" : s;
  }
  String registerMedia(Uri u, String mime) {
    if (mime == null) mime = getContentResolver().getType(u);
    if (mime == null) mime = "video/mp4";
    media.add(u); mediaMime.add(mime);
    int id = media.size() - 1;
    try {
      JSONObject o = new JSONObject();
      String name = queryName(u);
      o.put("url", ORIGIN + "/media/" + id); o.put("name", name); o.put("mime", mime); o.put("size", querySize(u));
      return o.toString();
    } catch (Exception e) { return "null"; }
  }
  /** appassets-URL (/media/N) → Original-Uri; http(s) bleibt wie es ist. */
  Uri urlToUri(String url) {
    if (url == null) return null;
    if (url.startsWith(ORIGIN + "/media/")) { try { int id = Integer.parseInt(url.substring((ORIGIN + "/media/").length()).split("[/.?]")[0]); return media.get(id); } catch (Exception e) { return null; } }
    if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("content://")) return Uri.parse(url);
    return null;
  }
  final ArrayList<String> pending = new ArrayList<>();
  void handleIntent(Intent i) {
    if (i == null) return;
    Uri u = null;
    if (Intent.ACTION_VIEW.equals(i.getAction())) u = i.getData();
    else if (Intent.ACTION_SEND.equals(i.getAction())) u = i.getParcelableExtra(Intent.EXTRA_STREAM);
    if (u == null) return;
    String j = registerMedia(u, i.getType());
    synchronized (pending) { pending.add(j); }
    js("window.onExternalMedia&&onExternalMedia()");
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); handleIntent(i); }

  // ---------- Galerie (MediaStore) ----------
  final LruCache<String, byte[]> thumbs = new LruCache<String, byte[]>(24 * 1024 * 1024) { protected int sizeOf(String k, byte[] v) { return v.length; } };
  Uri mediaUri(String type, long id) {
    Uri col = "v".equals(type) ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
    return ContentUris.withAppendedId(col, id);
  }
  WebResourceResponse serveThumb(String p) {
    try {
      String[] a = p.substring(7).split("/");
      String type = a[0]; long id = Long.parseLong(a[1].replaceAll("[^0-9]", ""));
      String key = type + id;
      byte[] data = thumbs.get(key);
      if (data == null) {
        Bitmap bm;
        if (Build.VERSION.SDK_INT >= 29) bm = getContentResolver().loadThumbnail(mediaUri(type, id), new Size(384, 384), null);
        else bm = "v".equals(type) ? MediaStore.Video.Thumbnails.getThumbnail(getContentResolver(), id, MediaStore.Video.Thumbnails.MINI_KIND, null)
                                   : MediaStore.Images.Thumbnails.getThumbnail(getContentResolver(), id, MediaStore.Images.Thumbnails.MINI_KIND, null);
        if (bm == null) throw new IOException("no thumb");
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        bm.compress(Bitmap.CompressFormat.JPEG, 80, bo); bm.recycle();
        data = bo.toByteArray(); thumbs.put(key, data);
      }
      Map<String, String> h = baseHeaders(); h.put("Cache-Control", "max-age=86400");
      return new WebResourceResponse("image/jpeg", null, 200, "OK", h, new ByteArrayInputStream(data));
    } catch (Exception e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", baseHeaders(), null);
    }
  }
  boolean hasMediaPerm() {
    if (Build.VERSION.SDK_INT >= 33) {
      boolean v = checkSelfPermission("android.permission.READ_MEDIA_VIDEO") == PackageManager.PERMISSION_GRANTED;
      boolean i = checkSelfPermission("android.permission.READ_MEDIA_IMAGES") == PackageManager.PERMISSION_GRANTED;
      boolean partial = Build.VERSION.SDK_INT >= 34 && checkSelfPermission("android.permission.READ_MEDIA_VISUAL_USER_SELECTED") == PackageManager.PERMISSION_GRANTED;
      return v || i || partial;
    }
    return checkSelfPermission("android.permission.READ_EXTERNAL_STORAGE") == PackageManager.PERMISSION_GRANTED;
  }
  String permState() {
    if (Build.VERSION.SDK_INT >= 33) {
      boolean v = checkSelfPermission("android.permission.READ_MEDIA_VIDEO") == PackageManager.PERMISSION_GRANTED;
      boolean i = checkSelfPermission("android.permission.READ_MEDIA_IMAGES") == PackageManager.PERMISSION_GRANTED;
      if (v && i) return "full";
      if (v || i || (Build.VERSION.SDK_INT >= 34 && checkSelfPermission("android.permission.READ_MEDIA_VISUAL_USER_SELECTED") == PackageManager.PERMISSION_GRANTED)) return "partial";
      return "none";
    }
    return hasMediaPerm() ? "full" : "none";
  }
  @Override public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
    super.onRequestPermissionsResult(req, perms, res);
    js("window.onMediaPermission&&onMediaPermission(" + JSONObject.quote(permState()) + ")");
  }
  void queryCollection(JSONArray out, boolean video) throws Exception {
    Uri col = video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
    ArrayList<String> cols = new ArrayList<>();
    cols.add(MediaStore.MediaColumns._ID); cols.add(MediaStore.MediaColumns.DISPLAY_NAME); cols.add(MediaStore.MediaColumns.DATE_ADDED);
    cols.add(MediaStore.MediaColumns.SIZE); cols.add(MediaStore.MediaColumns.MIME_TYPE); cols.add(MediaStore.MediaColumns.WIDTH); cols.add(MediaStore.MediaColumns.HEIGHT);
    cols.add(video ? MediaStore.Video.Media.BUCKET_DISPLAY_NAME : MediaStore.Images.Media.BUCKET_DISPLAY_NAME);
    cols.add(video ? MediaStore.Video.Media.DATE_TAKEN : MediaStore.Images.Media.DATE_TAKEN);
    if (video) cols.add(MediaStore.Video.Media.DURATION);
    if (Build.VERSION.SDK_INT >= 29) cols.add(MediaStore.MediaColumns.RELATIVE_PATH);
    try (Cursor c = getContentResolver().query(col, cols.toArray(new String[0]), null, null, MediaStore.MediaColumns.DATE_ADDED + " DESC")) {
      if (c == null) return;
      int n = 0;
      while (c.moveToNext() && n++ < 20000) {
        JSONObject o = new JSONObject();
        long id = c.getLong(0);
        o.put("t", video ? "v" : "i"); o.put("id", id); o.put("name", c.getString(1));
        long taken = c.isNull(8) ? 0 : c.getLong(8);
        o.put("date", taken > 0 ? taken : c.getLong(2) * 1000L);
        o.put("size", c.getLong(3)); o.put("mime", c.getString(4)); o.put("w", c.getInt(5)); o.put("h", c.getInt(6));
        o.put("bucket", c.getString(7) == null ? "" : c.getString(7));
        int k = 9;
        if (video) { o.put("dur", c.isNull(k) ? 0 : c.getLong(k)); k++; }
        if (Build.VERSION.SDK_INT >= 29) { String rp = c.getString(k); o.put("path", rp == null ? "" : rp.replaceAll("/$", "")); }
        o.put("thumb", ORIGIN + "/thumb/" + (video ? "v" : "i") + "/" + id);
        out.put(o);
      }
    }
  }

  class Bridge {
    @JavascriptInterface public String mediaPermission() { return permState(); }
    @JavascriptInterface public void requestMediaPermission() {
      ui.post(new Runnable() { public void run() {
        if (Build.VERSION.SDK_INT >= 34) requestPermissions(new String[]{"android.permission.READ_MEDIA_VIDEO", "android.permission.READ_MEDIA_IMAGES", "android.permission.READ_MEDIA_VISUAL_USER_SELECTED"}, 7);
        else if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{"android.permission.READ_MEDIA_VIDEO", "android.permission.READ_MEDIA_IMAGES"}, 7);
        else requestPermissions(new String[]{"android.permission.READ_EXTERNAL_STORAGE"}, 7);
      } });
    }
    @JavascriptInterface public void queryMedia(final String kind) {
      new Thread(new Runnable() { public void run() {
        JSONArray a = new JSONArray(); String err = "";
        try { if (!"i".equals(kind)) queryCollection(a, true); if (!"v".equals(kind)) queryCollection(a, false); } catch (Exception e) { err = String.valueOf(e.getMessage()); }
        final String js = "window.onMediaList&&onMediaList(" + JSONObject.quote(a.toString()) + "," + JSONObject.quote(err) + ")";
        js(js);
      } }).start();
    }
    @JavascriptInterface public String openMedia(String type, double id) {
      Uri u = mediaUri(type, (long) id);
      return registerMedia(u, null);
    }
    @JavascriptInterface public String takeExternalMedia() {
      synchronized (pending) { JSONArray a = new JSONArray(); for (String s : pending) try { a.put(new JSONObject(s)); } catch (Exception e) {} pending.clear(); return a.toString(); }
    }
    @JavascriptInterface public void pickNative(final String mime) {
      ui.post(new Runnable() { public void run() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT); i.addCategory(Intent.CATEGORY_OPENABLE);
        String[] ts = mime.split(",");
        if (ts.length == 1) i.setType(ts[0]); else { i.setType("*/*"); i.putExtra(Intent.EXTRA_MIME_TYPES, ts); }
        try { startActivityForResult(i, 42); } catch (Exception e) {}
      } });
    }
    @JavascriptInterface public String displayInfo() { return MainActivity.this.displayInfo(); }
    @JavascriptInterface public void startPresentation() { ui.post(new Runnable() { public void run() { startPres(); } }); }
    @JavascriptInterface public void stopPresentation() { ui.post(new Runnable() { public void run() { stopPres(); } }); }
    @JavascriptInterface public boolean inPresentation() { return pres != null; }
    @JavascriptInterface public void status(final String json) {
      ui.post(new Runnable() { public void run() {
        if (remote == null) return;
        try { JSONObject o = new JSONObject(json);
          double t = o.optDouble("t", 0), d = o.optDouble("d", 0);
          rTime.setText((o.optBoolean("playing") ? "▶ " : "⏸ ") + fmt(t) + " / " + fmt(d) + "   " + o.optString("info"));
          rTitle.setText(o.optString("title", "Duoscope"));
          if (!rSeeking && d > 0) rSeek.setProgress((int) (1000 * t / d));
        } catch (Exception e) {}
      } });
    }
    // ---- Nativer Player (ExoPlayer), Links, 3D-Bildschirm, native Umwandlung ----
    @JavascriptInterface public boolean playNative(String json) {
      try {
        JSONObject o = new JSONObject(json);
        Uri u = urlToUri(o.optString("url"));
        if (u == null) return false;
        final Intent i = new Intent(MainActivity.this, PlayerActivity.class).setData(u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.putExtra("name", o.optString("name", "Video")); i.putExtra("size", o.optLong("size", 0));
        if (o.has("output")) i.putExtra("output", o.optString("output"));
        if (o.has("swap")) i.putExtra("swap", o.optBoolean("swap"));
        if (o.has("layout") && !o.isNull("layout")) i.putExtra("layout", o.optString("layout"));
        ui.post(new Runnable() { public void run() { startActivity(i); } });
        return true;
      } catch (Exception e) { return false; }
    }
    @JavascriptInterface public void openLink(String url, boolean stream) {
      final String u = url.trim();
      final Intent i;
      if (stream) i = new Intent(MainActivity.this, PlayerActivity.class).setData(Uri.parse(u)).putExtra("name", Uri.parse(u).getLastPathSegment() == null ? u : Uri.parse(u).getLastPathSegment());
      else i = new Intent(MainActivity.this, BrowserActivity.class).putExtra("url", u);
      ui.post(new Runnable() { public void run() { startActivity(i); } });
    }
    @JavascriptInterface public void screen3D(final boolean on) {
      ui.post(new Runnable() { public void run() {
        if (on) startActivity(new Intent(MainActivity.this, ProjectionRequestActivity.class));
        else stopService(new Intent(MainActivity.this, Screen3DService.class));
      } });
    }
    @JavascriptInterface public boolean screen3DRunning() { return Screen3DService.running(); }
    @JavascriptInterface public boolean convertNative(String json) {
      try {
        JSONObject o = new JSONObject(json);
        Uri u = urlToUri(o.optString("url"));
        if (u == null || ConvertService.running()) return false;
        Intent i = new Intent(MainActivity.this, ConvertService.class).setData(u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.putExtra("out", o.optString("out", "Duoscope_3D.mp4")); i.putExtra("full", o.optBoolean("full")); i.putExtra("strength", (float) o.optDouble("strength", 0.03));
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 9);
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
        return true;
      } catch (Exception e) { return false; }
    }
    @JavascriptInterface public void convertCancel() { startService(new Intent(MainActivity.this, ConvertService.class).setAction(ConvertService.ACT_CANCEL)); }
    @JavascriptInterface public void convertStop() { startService(new Intent(MainActivity.this, ConvertService.class).setAction(ConvertService.ACT_STOP)); }
    @JavascriptInterface public String convertStatus() { return ConvertService.lastStatus; }
    @JavascriptInterface public String probeMedia(String url) {
      Uri u = urlToUri(url); if (u == null) return "null";
      android.media.MediaMetadataRetriever r = new android.media.MediaMetadataRetriever();
      try {
        r.setDataSource(MainActivity.this, u);
        JSONObject o = new JSONObject();
        o.put("w", r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH));
        o.put("h", r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT));
        o.put("rot", r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION));
        o.put("dur", r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION));
        o.put("mime", r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_MIMETYPE));
        o.put("audio", r.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO));
        return o.toString();
      } catch (Exception e) { return "null"; } finally { try { r.release(); } catch (Exception e) {} }
    }
    @JavascriptInterface public void exitApp() { ui.post(new Runnable() { public void run() { finish(); } }); }
    // Speichern in Galerie (Movies/Duoscope bzw. Pictures/Duoscope)
    @JavascriptInterface public int saveBegin(String name, String mime) {
      try {
        boolean video = mime.startsWith("video");
        ContentValues cv = new ContentValues();
        cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        cv.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        cv.put(MediaStore.MediaColumns.RELATIVE_PATH, (video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/Duoscope");
        cv.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri col = video ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY) : MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        Uri u = getContentResolver().insert(col, cv);
        ParcelFileDescriptor pfd = getContentResolver().openFileDescriptor(u, "rw");
        int id = saveSeq++;
        saves.put(id, pfd); saveUris.put(id, u); saveNames.put(id, (video ? "Filme" : "Bilder") + "/Duoscope/" + name);
        return id;
      } catch (Exception e) { return -1; }
    }
    @JavascriptInterface public boolean saveChunk(int id, double pos, String b64) {
      try {
        ParcelFileDescriptor pfd = saves.get(id);
        byte[] data = Base64.decode(b64, Base64.DEFAULT);
        FileOutputStream fo = new FileOutputStream(pfd.getFileDescriptor());
        FileChannel ch = fo.getChannel();
        ch.position((long) pos);
        ByteBuffer bb = ByteBuffer.wrap(data);
        while (bb.hasRemaining()) ch.write(bb);
        return true;
      } catch (Exception e) { return false; }
    }
    @JavascriptInterface public String saveEnd(int id, boolean keep) {
      try {
        ParcelFileDescriptor pfd = saves.remove(id);
        if (pfd != null) pfd.close();
        Uri u = saveUris.remove(id);
        if (!keep) { getContentResolver().delete(u, null, null); return ""; }
        ContentValues cv = new ContentValues(); cv.put(MediaStore.MediaColumns.IS_PENDING, 0);
        getContentResolver().update(u, cv, null, null);
        return saveNames.remove(id);
      } catch (Exception e) { return ""; }
    }
  }

  @Override protected void onActivityResult(int req, int res, Intent data) {
    super.onActivityResult(req, res, data);
    if (req == 42) {
      if (res == RESULT_OK && data != null && data.getData() != null) {
        Uri u = data.getData();
        try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception e) {}
        js("window.onNativePicked&&onNativePicked(" + JSONObject.quote(registerMedia(u, null)) + ")");
      }
      return;
    }
    if (req != 41 || fileCb == null) return;
    Uri[] out = null;
    if (res == RESULT_OK && data != null) {
      if (data.getClipData() != null) {
        int n = data.getClipData().getItemCount(); out = new Uri[n];
        for (int k = 0; k < n; k++) out[k] = data.getClipData().getItemAt(k).getUri();
      } else if (data.getData() != null) out = new Uri[]{data.getData()};
    }
    fileCb.onReceiveValue(out); fileCb = null;
  }
  void hideBars() {
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
  }
  @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) hideBars(); }
  @Override protected void onPause() { super.onPause(); js("window.onAppPause&&onAppPause()"); if (pres == null) web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); notifyDisplays(); }
  @Override protected void onDestroy() { ConvertService.listener = null; stopPres(); super.onDestroy(); }
  @Override public void onBackPressed() {
    web.evaluateJavascript("window.goBack&&window.goBack()", new ValueCallback<String>() { public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); } });
  }
}
