#!/bin/sh
# Crea tv/out/bingo-tv.apk. Hace falta Docker y Node.
set -eu
cd "$(dirname "$0")/.."
[ -d node_modules/esbuild ] || npm ci
node tv/web.mjs
docker build -q -t bingo-apk tv >/dev/null
docker run --rm -e DEPURAR -v "$PWD:/app" bingo-apk sh tv/build.sh
