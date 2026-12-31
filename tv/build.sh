#!/bin/sh
# Se ejecuta dentro del contenedor (lo lanza compilar.sh)
set -eu
OUT=/app/tv/out; W=/tmp/w; JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf "$W"; mkdir -p "$W/gen" "$W/cls" "$W/res" "$W/assets" /usr/share/fonts/bingo
cp -r tv/res/. "$W/res"; cp -r "$OUT/www" "$W/assets/www"; mkdir -p "$W/res/drawable-xhdpi"
python3 -c "
from fontTools.ttLib import TTFont
f=TTFont('public/vendor/bowlby.woff2'); f.flavor=None; f.save('/usr/share/fonts/bingo/bowlby.ttf')"
fc-cache -f
# La portada nativa de la app usa la misma tipografía que la web
cp /usr/share/fonts/bingo/bowlby.ttf "$W/assets/www/vendor/bowlby.ttf"
rsvg-convert -w 640 -h 360 tv/banner.svg -o "$W/res/drawable-xhdpi/banner.png"
sed 's/Arial Black/Bowlby One/' public/icon.svg | rsvg-convert -w 192 -h 192 -o "$W/res/drawable-xhdpi/icon.png"
aapt package ${DEPURAR:+--debug-mode} -f -m -J "$W/gen" -S "$W/res" -M tv/AndroidManifest.xml -I "$JAR" -A "$W/assets" -F "$W/base.apk"
javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 -bootclasspath "$JAR" -d "$W/cls" $(find tv/src "$W/gen" -name '*.java')
dalvik-exchange --dex --output="$W/classes.dex" "$W/cls"
(cd "$W" && aapt add base.apk classes.dex >/dev/null)
zipalign -f 4 "$W/base.apk" "$W/aligned.apk"
# La misma clave firma siempre: si se pierde, hay que desinstalar la app antes de actualizarla
[ -f "$OUT/firma.jks" ] || keytool -genkeypair -keystore "$OUT/firma.jks" -storepass bingotv -keypass bingotv -alias bingo -keyalg RSA -keysize 2048 -validity 20000 -dname 'CN=Bingo' 2>/dev/null
apksigner sign --ks "$OUT/firma.jks" --ks-pass pass:bingotv --out "$OUT/bingo-tv.apk" "$W/aligned.apk"
apksigner verify --verbose --min-sdk-version 23 "$OUT/bingo-tv.apk" | grep Verifies
aapt dump badging "$OUT/bingo-tv.apk" | grep -E '^package|application-label:'
cp "$W/res/drawable-xhdpi/banner.png" "$OUT/banner.png"
