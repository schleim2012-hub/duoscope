# Duoscope – 3D & VR für AR-Brillen

Android-App (WebView + WebGL2, ohne Gradle gebaut) zum Ansehen von Videos und Bildern in 3D auf AR-Brillen mit SBS-3D-Modus (Rokid Max/Max 2, Xreal, Viture …).

- `www/` – App (HTML/JS). `js/render.js` Stereo-Renderer, `js/depth*.js` KI-Tiefe (Depth Anything V2 Small int8, ONNX Runtime Web/WASM im Worker), `js/convert.js` Vorab-Umwandlung (WebCodecs + mp4box.js + mp4-muxer), `js/app.js` UI.
- `android/` – Java-Hülle: liefert `www` über https://appassets.androidplatform.net (COOP/COEP → Multi-Thread-WASM), Datei-Auswahl (SAF), „Öffnen mit“, Speichern in Galerie (MediaStore), Presentation-API (Brille als eigenes Display + Handy-Fernbedienung).
- Bauen: `android/build.sh <versionCode> <versionName>`
- Test lokal: `node test/serve.js` → http://localhost:18720

Lizenzen: Depth Anything V2 Small (Apache-2.0), onnxruntime-web (MIT), mp4box.js (BSD-3), mp4-muxer (MIT).
