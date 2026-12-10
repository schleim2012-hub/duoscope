# Duoscope Stand (2026-12-10)
- 1.2 (versionCode 3) gebaut, APK auf gh-pages: https://schleim2012-hub.github.io/duoscope/Duoscope.apk
- Ursache „Videos nur kurz / Umwandeln geht nicht“: Android-WebView überspringt bei Range-Anfragen an shouldInterceptRequest die Startposition ein zweites Mal (Chromium InputStreamReader) → ab dem 2. Abschnitt falsche Daten. Behoben mit RangeStream (überspringbarer Vorspann, pread). Test: test/unit/RangeTest.java.
- Neu: nativer Player (Media3) für normale Videos + Links/Streams, Live-2D→3D (Versatz/Live-Tiefe), 3D für alle Apps (MediaProjection → Brille, Kachel + schwebender Knopf), 3D-Browser, native Umwandlung jeder Länge (Filme/Duoscope), Diashow ohne Menü.
- Getestet: Kompilieren, RangeTest, Web-Oberfläche (Playwright). Nicht auf echtem Gerät getestet.
- Grenzen: DRM-Apps schwarz; 3D-Bildschirm braucht Brille als 2. Display + Überlagern-Erlaubnis + jedes Mal Aufnahme-Zustimmung; Live-Tiefe ist Heuristik, keine KI; Codecs je nach Gerätedecoder (AC3/DTS-Ton evtl. nicht).
