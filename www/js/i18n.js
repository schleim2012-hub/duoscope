// Texte – Deutsch zuerst, Englisch vorbereitet (für spätere Store-Veröffentlichung)
'use strict';
const I18N={
de:{
 link:'Link / Stream', linkD:'YouTube, Webseiten und Video-Streams direkt in 3D', screen3d:'3D für alle Apps', screen3dD:'Wie ein 3D-Handy: YouTube & Co. live in 3D auf der Brille',
 linkTitle:'Link öffnen', linkHint:'YouTube- und Web-Links laufen im eingebauten 3D-Browser. Direkte Video-Links (MP4, MKV, WebM, M3U8/HLS, MPD/DASH …) laufen als Stream im 3D-Player – ohne Herunterladen.', openBrowser:'Im 3D-Browser öffnen', playStream:'Als Video-Stream abspielen',
 s3dTitle:'3D für alle Apps', s3dText:'Duoscope nimmt den Handy-Bildschirm live auf und zeigt ihn als 3D-Bild (SBS) auf der Brille – YouTube, Browser, Galerie, jede App. Das Handy bleibt ganz normal bedienbar. Ein schwebender 3D-Knopf schaltet 3D an/aus (lange drücken = beenden). Voraussetzung: Die Brille ist als zweites Display angeschlossen und im 3D-Modus.',
 drmNote:'Hinweis: Kopiergeschützte Apps (z. B. Netflix, Disney+, Prime Video) sperren die Bildschirmaufnahme aus Sicherheitsgründen – dort bleibt das Bild schwarz. Das ist eine Android-Sperre und lässt sich nicht umgehen.',
 s3dTip:'Tipp: In den Schnelleinstellungen (zweimal von oben wischen → Stift) die Kachel „3D-Bildschirm“ hinzufügen – dann geht 3D an/aus mit einem Tipp, wie beim 3D-Schalter früherer 3D-Handys.', s3dStart:'3D-Bildschirm starten', s3dStop:'3D-Bildschirm beenden', close:'Schließen',
 cvMode:'Verfahren', cm_gpu:'Live-Tiefe (schnell, jede Länge, alle Formate)', cm_ai:'KI-Tiefe (beste Qualität, sehr langsam, nur MP4/MOV)', pickAny:'Video auswählen', running:'Läuft …',
 appSub:'3D & VR für AR-Brillen', play:'Video in 3D', playD:'Filme vom Handy direkt in 3D – ohne doppelte Dateien',
 album:'3D-Fotoalbum', albumD:'Fotos mit KI-Tiefe in 3D ansehen und speichern', cinema:'Virtuelles Kino', cinemaD:'Großer dunkler Kinosaal mit Leinwand',
 vr:'180° / 360° VR', vrD:'Rundum-Videos und -Fotos mit Umsehen', convert:'Video umwandeln', convertD:'2D-Video in beste 3D-Qualität als SBS-Datei',
 settings:'Einstellungen', help:'Anleitung', back:'Zurück', extFound:'Brille als eigenes Display erkannt', extUse:'Bild auf die Brille, Handy als Fernbedienung',
 scene:'Szene', s_screen:'Leinwand', s_cinema:'Kino', s_sphere360:'360°', s_sphere180:'180°',
 depth:'3D', d0:'Aus', d1:'Leicht', d2:'KI', format:'Format', f_mono:'2D', 'f_sbs-half':'SBS halb', 'f_sbs-full':'SBS voll', 'f_tb-half':'Oben/Unten', 'f_tb-full':'O/U voll',
 k_strength:'Tiefe', k_focus:'Tiefen-Ebene', k_dist:'Leinwand-Abstand', k_size:'Bildgröße', k_seat:'Sitzreihe', k_fov:'Sichtfeld', k_bright:'Helligkeit', k_zoom:'Zoom',
 swap:'Augen tauschen', gyro:'Handy-Bewegung', recenter:'Zentrieren', subs:'Untertitel (.srt)', subsOff:'Untertitel aus', toGlasses:'Auf die Brille',
 output:'Ausgabe', o_auto:'Auto (SBS)', o_half:'SBS halb (Spiegeln)', o_full:'SBS voll (3840×1080)', o_2d:'2D (ohne Brille)', o_anaglyph:'Rot/Cyan-Brille', o_wiggle:'Wackel-3D',
 aiLoading:'KI-Tiefe wird geladen …', aiOn:'KI-Tiefe aktiv', aiErr:'KI-Tiefe nicht verfügbar', resume:'Weiter bei', fromStart:'Von vorn',
 addPhotos:'Fotos hinzufügen', slideshow:'Diashow', saveSbs:'Als 3D-Bild speichern', saved:'Gespeichert in', saveFail:'Speichern fehlgeschlagen', emptyAlbum:'Noch keine Fotos. Tippe auf „Fotos hinzufügen“.',
 processing:'Verarbeite', del:'Löschen', delQ:'Foto aus dem Album entfernen? (Originaldatei bleibt erhalten)',
 pickVideo:'Video auswählen (MP4/MOV)', start:'Umwandlung starten', stop:'Stoppen & speichern', cancel:'Abbrechen', quality:'Qualität', q_fast:'Schnell (Tiefe jedes 3. Bild)', q_best:'Beste (Tiefe jedes Bild)',
 outFmt:'Zielformat', of_half:'SBS halb 1920×1080 (passt überall)', of_full:'SBS voll 3840×1080 (beste Schärfe)', eta:'Rest ca.', done:'Fertig! Gespeichert in', convErr:'Umwandlung nicht möglich',
 lang:'Sprache', aiRes:'KI-Qualität live', r_spar:'Spar (kühl)', r_mid:'Mittel', r_high:'Hoch (warm)', aiEvery:'KI-Takt live', every:'alle', gyro360:'Handy-Bewegung bei 360°/180°', gyroCin:'Handy-Bewegung im Kino', on:'An', off:'Aus',
 tapHint:'Tippen = Menü · Doppeltipp links/rechts = 10 s · Wischen = spulen/umsehen', glassesHint:'Brille: Helligkeitstaste 1,5 s halten = 3D-Modus',
 noWebgl:'Dieses Gerät unterstützt kein WebGL2.', unsupported:'Dieses Video kann das Handy nicht abspielen (Codec?).', image:'Bild', video:'Video', prev:'Zurück', next:'Weiter',
 depthCalc:'Tiefe wird berechnet …', gallery:'Galerie', g_all:'Alle', g_videos:'Videos', g_photos:'Fotos', allAlbums:'Alle Alben', otherFile:'Andere Datei …', today:'Heute', yesterday:'Gestern', thisWeek:'Diese Woche', permNeed:'Duoscope braucht Zugriff auf deine Fotos und Videos, um sie als Galerie mit Vorschaubildern zu zeigen.', permBtn:'Zugriff erlauben', permDenied:'Kein Zugriff erteilt. Du kannst den Zugriff in den Android-Einstellungen erlauben oder „Andere Datei …“ nutzen.', permPartial:'Nur ausgewählte Medien freigegeben.', permMore:'Mehr freigeben', loading:'Lade Galerie …', noMedia:'Keine Medien gefunden.', addN:'Hinzufügen', chooseVideo:'Video wählen', choosePhotos:'Fotos wählen', nativePick:'Alternativer Dateizugriff (falls Videos nicht starten)', tryNative:'Tipp: Einstellungen → Alternativer Dateizugriff.', photo3d:'Foto in 3D', stereoPhoto:'3D-Foto (SBS)'
},
en:{
 link:'Link / stream', linkD:'YouTube, websites and video streams directly in 3D', screen3d:'3D for all apps', screen3dD:'Like a 3D phone: YouTube & co. live in 3D on the glasses',
 linkTitle:'Open link', linkHint:'YouTube and web links open in the built-in 3D browser. Direct video links (MP4, MKV, WebM, M3U8/HLS, MPD/DASH …) stream in the 3D player – no download.', openBrowser:'Open in 3D browser', playStream:'Play as video stream',
 s3dTitle:'3D for all apps', s3dText:'Duoscope captures the phone screen live and shows it as 3D (SBS) on the glasses – YouTube, browser, gallery, any app. The phone stays fully usable. A floating 3D button toggles 3D (long press = stop). Requires the glasses connected as a second display and in 3D mode.',
 drmNote:'Note: copy-protected apps (e.g. Netflix, Disney+, Prime Video) block screen capture for security reasons – they stay black. This is an Android restriction.',
 s3dTip:'Tip: add the “3D-Bildschirm” tile in Quick Settings to toggle 3D with one tap.', s3dStart:'Start 3D screen', s3dStop:'Stop 3D screen', close:'Close',
 cvMode:'Method', cm_gpu:'Live depth (fast, any length, all formats)', cm_ai:'AI depth (best quality, very slow, MP4/MOV only)', pickAny:'Choose video', running:'Running …',
 appSub:'3D & VR for AR glasses', play:'3D video', playD:'Watch your phone videos in 3D – no duplicate files',
 album:'3D photo album', albumD:'View and save photos in 3D with AI depth', cinema:'Virtual cinema', cinemaD:'Big dark theater with a huge screen',
 vr:'180° / 360° VR', vrD:'Immersive videos and photos, look around', convert:'Convert video', convertD:'Turn 2D video into best-quality 3D SBS file',
 settings:'Settings', help:'Guide', back:'Back', extFound:'Glasses detected as separate display', extUse:'Picture on glasses, phone as remote',
 scene:'Scene', s_screen:'Screen', s_cinema:'Cinema', s_sphere360:'360°', s_sphere180:'180°',
 depth:'3D', d0:'Off', d1:'Light', d2:'AI', format:'Format', f_mono:'2D', 'f_sbs-half':'Half SBS', 'f_sbs-full':'Full SBS', 'f_tb-half':'Top/Bottom', 'f_tb-full':'Full T/B',
 k_strength:'Depth', k_focus:'Depth plane', k_dist:'Screen distance', k_size:'Picture size', k_seat:'Seat row', k_fov:'Field of view', k_bright:'Brightness', k_zoom:'Zoom',
 swap:'Swap eyes', gyro:'Phone motion', recenter:'Recenter', subs:'Subtitles (.srt)', subsOff:'Subtitles off', toGlasses:'Show on glasses',
 output:'Output', o_auto:'Auto (SBS)', o_half:'Half SBS (mirroring)', o_full:'Full SBS (3840×1080)', o_2d:'2D (no glasses)', o_anaglyph:'Red/cyan glasses', o_wiggle:'Wiggle 3D',
 aiLoading:'Loading AI depth …', aiOn:'AI depth active', aiErr:'AI depth unavailable', resume:'Resume at', fromStart:'From start',
 addPhotos:'Add photos', slideshow:'Slideshow', saveSbs:'Save as 3D image', saved:'Saved to', saveFail:'Saving failed', emptyAlbum:'No photos yet. Tap “Add photos”.',
 processing:'Processing', del:'Delete', delQ:'Remove photo from album? (original file stays)',
 pickVideo:'Choose video (MP4/MOV)', start:'Start conversion', stop:'Stop & save', cancel:'Cancel', quality:'Quality', q_fast:'Fast (depth every 3rd frame)', q_best:'Best (depth every frame)',
 outFmt:'Output format', of_half:'Half SBS 1920×1080 (works everywhere)', of_full:'Full SBS 3840×1080 (sharpest)', eta:'Remaining ~', done:'Done! Saved to', convErr:'Conversion not possible',
 lang:'Language', aiRes:'Live AI quality', r_spar:'Eco (cool)', r_mid:'Medium', r_high:'High (warm)', aiEvery:'Live AI interval', every:'every', gyro360:'Phone motion in 360°/180°', gyroCin:'Phone motion in cinema', on:'On', off:'Off',
 tapHint:'Tap = menu · double-tap left/right = 10 s · swipe = seek/look', glassesHint:'Glasses: hold the 3D/brightness button to enable 3D mode',
 noWebgl:'This device does not support WebGL2.', unsupported:'This phone cannot play this video (codec?).', image:'Image', video:'Video', prev:'Previous', next:'Next',
 depthCalc:'Computing depth …', gallery:'Gallery', g_all:'All', g_videos:'Videos', g_photos:'Photos', allAlbums:'All albums', otherFile:'Other file …', today:'Today', yesterday:'Yesterday', thisWeek:'This week', permNeed:'Duoscope needs access to your photos and videos to show them as a gallery with thumbnails.', permBtn:'Allow access', permDenied:'No access granted. Allow it in Android settings or use “Other file …”.', permPartial:'Only selected media shared.', permMore:'Share more', loading:'Loading gallery …', noMedia:'No media found.', addN:'Add', chooseVideo:'Choose video', choosePhotos:'Choose photos', nativePick:'Alternative file access (if videos fail)', tryNative:'Tip: Settings → Alternative file access.', photo3d:'Photo in 3D', stereoPhoto:'3D photo (SBS)'
}};
let LANG=(()=>{ try{ const s=JSON.parse(localStorage.getItem('duo_settings')||'{}'); if(s.lang) return s.lang; }catch(e){} return (navigator.language||'de').startsWith('de')?'de':'en'; })();
function t(k){ return (I18N[LANG]&&I18N[LANG][k])||I18N.de[k]||k; }
function applyI18n(root){ (root||document).querySelectorAll('[data-i18n]').forEach(e=>{ e.textContent=t(e.dataset.i18n); }); }
