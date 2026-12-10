package de.schleim.duoscope;

import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** Schnelleinstellungs-Kachel „3D“ – wie der 3D-Schalter früherer 3D-Handys. */
public class Screen3DTile extends TileService {
  @Override public void onStartListening() { upd(); }
  void upd() {
    Tile t = getQsTile(); if (t == null) return;
    t.setState(Screen3DService.running() ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
    t.setLabel("3D-Bildschirm");
    t.updateTile();
  }
  @Override public void onClick() {
    if (Screen3DService.running()) {
      startService(new Intent(this, Screen3DService.class).setAction(Screen3DService.ACT_STOP));
      Tile t = getQsTile(); if (t != null) { t.setState(Tile.STATE_INACTIVE); t.updateTile(); }
      return;
    }
    Intent i = new Intent(this, ProjectionRequestActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 5, i, PendingIntent.FLAG_IMMUTABLE));
    else startActivityAndCollapse(i);
  }
}
