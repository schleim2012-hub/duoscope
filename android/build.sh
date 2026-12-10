#!/bin/bash
# Baut die Duoscope-APK ohne Gradle. Passwort kommt aus der Datei (nie ausgeben).
set -euo pipefail
cd /workspace/duoscope/android
VC=${1:-1}; VN=${2:-0.1}
SDK=/workspace/android/sdk; BT=$SDK/build-tools/34.0.0; AJ=$SDK/platforms/android-34/android.jar
export JAVA_HOME=/workspace/android/jdk; export PATH=$JAVA_HOME/bin:$PATH
rm -rf build; mkdir -p build/classes build/dex build/gen build/assets
cp -a ../www build/assets/www
sed -e "s/android:versionCode=\"[0-9]*\"/android:versionCode=\"$VC\"/" -e "s/android:versionName=\"[^\"]*\"/android:versionName=\"$VN\"/" src/AndroidManifest.xml > build/AndroidManifest.xml
$BT/aapt2 compile --dir src/res -o build/res.zip
$BT/aapt2 link -o build/base.apk -I $AJ --manifest build/AndroidManifest.xml -A build/assets --java build/gen build/res.zip --min-sdk-version 26 --target-sdk-version 34
LIBS=$(ls libs/*.jar | tr '\n' ':')
javac -source 8 -target 8 -nowarn -encoding UTF-8 -bootclasspath $AJ -classpath "$AJ:$LIBS" -d build/classes $(find src/java build/gen -name '*.java') 2>build/javac.log || { cat build/javac.log; exit 1; }
# Media3/ExoPlayer (Apache-2.0) + Guava – d8 erzeugt bei Bedarf mehrere classesN.dex
# neueres D8 (die Media3-Klassen brauchen es); wird bei Bedarf von Google Maven geladen
R8=/workspace/android/r8/r8-9.5.34.jar
[ -f $R8 ] || { mkdir -p $(dirname $R8); curl -sfL -o $R8 https://dl.google.com/android/maven2/com/android/tools/r8/9.5.34/r8-9.5.34.jar; }
java -cp $R8 com.android.tools.r8.D8 --release --min-api 26 --lib $AJ --output build/dex $(find build/classes -name '*.class') libs/*.jar 2>build/d8.log || { cat build/d8.log; exit 1; }
cp build/base.apk build/unsigned.apk
python3 -c "import zipfile,glob,os;z=zipfile.ZipFile('build/unsigned.apk','a',zipfile.ZIP_DEFLATED);[z.write(f,os.path.basename(f)) for f in sorted(glob.glob('build/dex/classes*.dex'))];z.close()"
$BT/zipalign -f -p 4 build/unsigned.apk build/aligned.apk
KS_PASS=$(cat /workspace/gissapk/keys/release.pass) $BT/apksigner sign --ks /workspace/gissapk/keys/gissmoe-release.jks --ks-key-alias gissmoe --ks-pass env:KS_PASS --key-pass env:KS_PASS --out Duoscope.apk build/aligned.apk
$BT/apksigner verify Duoscope.apk && ls -l Duoscope.apk
