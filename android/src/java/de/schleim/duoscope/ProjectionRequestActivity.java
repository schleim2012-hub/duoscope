package de.schleim.duoscope;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.widget.Toast;

/** Unsichtbare Zwischenseite: holt die Android-Erlaubnis für die Bildschirmaufnahme und startet den 3D-Bildschirm. */
public class ProjectionRequestActivity extends Activity {
  static final int REQ = 77;
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    if (Screen3DService.running()) { finish(); return; }
    if (Screen3DService.findGlasses(this) == null) {
      Toast.makeText(this, "Keine Brille als zweites Display gefunden. Brille per USB-C anschließen (Samsung: „Bildschirm spiegeln“ statt DeX).", Toast.LENGTH_LONG).show();
      finish(); return;
    }
    if (Build.VERSION.SDK_INT >= 23 && !Settings.canDrawOverlays(this)) {
      new AlertDialog.Builder(this).setTitle("Erlaubnis nötig")
          .setMessage("Damit Duoscope das 3D-Bild auf der Brille zeigen und den 3D-Knopf einblenden darf, erlaube bitte „Über anderen Apps einblenden“. Danach den 3D-Bildschirm nochmal starten.")
          .setPositiveButton("Einstellungen öffnen", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) {
            try { startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))); } catch (Exception e) {}
            finish(); } })
          .setNegativeButton("Abbrechen", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) { finish(); } })
          .setOnCancelListener(new DialogInterface.OnCancelListener() { public void onCancel(DialogInterface d) { finish(); } }).show();
      return;
    }
    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != 0) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 3);
    MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
    try { startActivityForResult(mpm.createScreenCaptureIntent(), REQ); } catch (Exception e) { finish(); }
  }
  @Override protected void onActivityResult(int req, int res, Intent data) {
    super.onActivityResult(req, res, data);
    if (req == REQ && res == RESULT_OK && data != null) {
      Intent s = new Intent(this, Screen3DService.class).putExtra("code", res).putExtra("data", data);
      if (Build.VERSION.SDK_INT >= 26) startForegroundService(s); else startService(s);
      Toast.makeText(this, "3D-Bildschirm an – Tippen auf den 3D-Knopf schaltet 3D an/aus, lange drücken beendet.", Toast.LENGTH_LONG).show();
    }
    finish();
  }
}
