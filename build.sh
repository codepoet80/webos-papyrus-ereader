#!/bin/bash
# Usage:
#   ./build.sh            bump build number, package webOS .ipk (default)
#   ./build.sh android    bump build number, build Android debug .apk
#   ./build.sh web        bump build number, build the PWA site: bin/papyrus-web/ (upload its
#                         contents to the web server) and bin/papyrus-<version>-v<build>-web.zip
#   ./build.sh all        bump once, build webOS, Android and web
#   ./build.sh enyo       only refresh app/enyo from the SDK (no bump, no package)
#   add --release         Android: signed release build (cordova-wrapper/build.json, or
#                         PAPYRUS_BUILD_JSON=/path/outside/repo/build.json)
#
# Every build first fills app/enyo/ (git-ignored) with Enyo from webos-sdk-redux's latest
# main. PAPYRUS_SDK is that repository's checkout (default ../webos-sdk-redux) and
# PAPYRUS_SDK_REF the commit to take (default origin/main, fetched first; a branch name
# works for trying an SDK change before it merges).
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

SW_FILE="app/serviceworker.js"
MAIN_FILE="app/app/Main.js"
WRAPPER="$SCRIPT_DIR/cordova-wrapper"
ANDROID_JAVA="17.0.13-tem"

webos=0; android=0; web=0; release=""; enyo_only=0
for arg in "$@"; do
    case "$arg" in
        enyo)      enyo_only=1 ;;
        webos)     webos=1 ;;
        android)   android=1 ;;
        web)       web=1 ;;
        all)       webos=1; android=1; web=1 ;;
        --release) release="--release" ;;
        *) echo "Unknown argument: $arg (expected enyo | webos | android | web | all | --release)" >&2; exit 1 ;;
    esac
done
[ $webos -eq 0 ] && [ $android -eq 0 ] && [ $web -eq 0 ] && webos=1

# ---- Enyo, from the SDK ----
# app/enyo/ is the SDK's Enyo 1.0 (share/framework/enyo/1.0/framework), taken whole from a
# commit with git archive, so the checkout's own branch and edits don't matter. Only what
# Papyrus loads is kept: enyo.js, build/ and the root framework_config.json. source/ and
# lib/ are never loaded, and g11n's phone, address, name and css data are unused (fix #27).
# Papyrus's own changes to Enyo live in app/enyo-overrides/, never in app/enyo/.
fetch_enyo() {
    local sdk="${PAPYRUS_SDK:-$SCRIPT_DIR/../webos-sdk-redux}" ref="${PAPYRUS_SDK_REF:-origin/main}"
    git -C "$sdk" rev-parse --git-dir >/dev/null 2>&1 ||
        { echo "Error: no webos-sdk-redux checkout at $sdk (clone github.com/webOSArchive/webOS-SDK-Redux there, or set PAPYRUS_SDK)" >&2; exit 1; }
    if [ "$ref" = "origin/main" ]; then
        git -C "$sdk" fetch -q origin main ||
            echo "Warning: could not fetch webos-sdk-redux; using the origin/main it last fetched" >&2
    fi
    local commit ver tmp
    commit=$(git -C "$sdk" rev-parse --verify -q "$ref^{commit}") ||
        { echo "Error: $ref not found in $sdk" >&2; exit 1; }
    # Current is a symlink to the SDK's version folder; in git it is a blob holding that path.
    ver=$(git -C "$sdk" cat-file -p "$commit:Current"); ver="${ver#./}"
    tmp=$(mktemp -d)
    git -C "$sdk" archive "$commit" "$ver/share/framework/enyo/1.0" | tar -x -C "$tmp"
    local fw="$tmp/$ver/share/framework/enyo/1.0/framework"
    [ -f "$fw/enyo.js" ] && [ -f "$fw/build/enyo-build.js" ] && [ -f "$fw/build/enyo-build.css" ] ||
        { rm -rf "$tmp"; echo "Error: no Enyo build in webos-sdk-redux $commit" >&2; exit 1; }
    rm -rf "$fw/source" "$fw/lib" "$fw"/build/g11n/{phone,address,name,css}
    rm -f "$fw"/{appinfo.json,icon.png,index.html}
    cp "$tmp/$ver/share/framework/enyo/1.0/NOTICE" "$fw/NOTICE"
    printf 'webos-sdk-redux %s (%s), %s/share/framework/enyo/1.0/framework\nFetched by build.sh; do not edit. Papyrus changes go in app/enyo-overrides/.\n' \
        "$(git -C "$sdk" rev-parse --short "$commit")" "$ref" "$ver" > "$fw/SDK-SOURCE"
    rm -rf "$SCRIPT_DIR/app/enyo"
    mv "$fw" "$SCRIPT_DIR/app/enyo"
    rm -rf "$tmp"
    echo "Enyo: webos-sdk-redux $(git -C "$sdk" rev-parse --short "$commit") ($ref)"
}
fetch_enyo
[ $enyo_only -eq 1 ] && exit 0

# Extract current build number from service worker
CURRENT=$(grep -o "papyrus-v[0-9]*" "$SW_FILE" | grep -o "[0-9]*$")
if [ -z "$CURRENT" ]; then
    echo "Error: could not find build number in $SW_FILE" >&2
    exit 1
fi

NEXT=$((CURRENT + 1))
echo "Bumping build: v$CURRENT → v$NEXT"

# Update serviceworker.js
sed -i '' "s/papyrus-v${CURRENT}/papyrus-v${NEXT}/g" "$SW_FILE"

# Update Main.js display string
sed -i '' "s/(build v${CURRENT})/(build v${NEXT})/g" "$MAIN_FILE"

echo "Updated $SW_FILE and $MAIN_FILE"

if [ $web -eq 1 ]; then
    # The PWA site, from the working tree (so it has this build's number and the Enyo just
    # fetched, which git archive would leave out): app/ plus the homepage, the dictionary
    # proxy and the catalog icon. Upload the contents of bin/papyrus-web/ to the server.
    WEB_VERSION=$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' app/appinfo.json | head -1)
    WEB="$SCRIPT_DIR/bin/papyrus-web"
    echo "Building web site..."
    mkdir -p "$SCRIPT_DIR/bin"
    rm -rf "$WEB" "$SCRIPT_DIR/bin/papyrus-$WEB_VERSION-v$NEXT-web.zip"
    mkdir -p "$WEB/meta/1005822"
    cp -R app "$WEB/app"
    cp index.php dictionary.php hero.png "$WEB/"
    cp meta/1005822/icon.png "$WEB/meta/1005822/"
    find "$WEB" -name .DS_Store -delete
    [ -f "$WEB/app/enyo/build/enyo-build.js" ] || { echo "Error: web build has no Enyo" >&2; exit 1; }
    (cd "$SCRIPT_DIR/bin" && zip -qrX "papyrus-$WEB_VERSION-v$NEXT-web.zip" papyrus-web)
    echo "Built: $WEB/ and bin/papyrus-$WEB_VERSION-v$NEXT-web.zip"
fi

if [ $webos -eq 1 ]; then
    # Package the webOS app
    echo "Packaging webOS app..."
    mkdir -p "$SCRIPT_DIR/bin"
    palm-package -o "$SCRIPT_DIR/bin" app

    IPK=$(ls -t "$SCRIPT_DIR"/bin/com.palm.codepoet.papyrus_*.ipk 2>/dev/null | head -1)
    if [ -n "$IPK" ]; then
        echo "Built: $IPK"
    else
        echo "Warning: .ipk not found after packaging"
    fi
fi

if [ $android -eq 1 ]; then
    echo "Building Android app..."

    # Cordova-android 14 needs JDK 17; palm-package needs JDK 8. The webOS
    # step above has already run, so switching here can't affect it.
    if [ -d "$HOME/.sdkman/candidates/java/$ANDROID_JAVA" ]; then
        export JAVA_HOME="$HOME/.sdkman/candidates/java/$ANDROID_JAVA"
    elif JH=$(/usr/libexec/java_home -v 17 2>/dev/null); then
        export JAVA_HOME="$JH"
    else
        echo "Error: JDK 17 not found (try: sdk install java $ANDROID_JAVA)" >&2
        exit 1
    fi
    export PATH="$JAVA_HOME/bin:$PATH"
    export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
    echo "Using $(java -version 2>&1 | head -1) at $JAVA_HOME"

    VERSION=$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' app/appinfo.json | head -1)
    # Keep the APK's versionName in step with appinfo.json, and use the build
    # number as versionCode so every APK installs over the previous one.
    sed -i '' -E \
        -e "s/(<widget [^>]*) version=\"[^\"]*\"/\1 version=\"$VERSION\"/" \
        -e "s/ android-versionCode=\"[0-9]*\"//" \
        -e "s/(<widget [^>]*) version=/\1 android-versionCode=\"$NEXT\" version=/" \
        "$WRAPPER/config.xml"

    cd "$WRAPPER"
    [ -d node_modules/cordova-android ] || npm install

    # Fresh www from app/ (the app has no build step; it ships as-is), minus
    # the service worker, which the APK doesn't use.
    rm -rf www && mkdir www
    cp -R "$SCRIPT_DIR/app/." www/
    rm -f www/serviceworker.js
    # Load cordova.js first so window.cordova exists for the SW guard and any
    # later Android-specific code.
    sed -i '' 's#<script src="enyo/enyo.js"#<script src="cordova.js" type="text/javascript"></script>\
	<script src="enyo/enyo.js"#' www/index.html
    grep -q 'src="cordova.js"' www/index.html || { echo "Error: failed to inject cordova.js" >&2; exit 1; }

    # Platform add is skipped when already present; delete platforms/ to reset
    # (e.g. after changing config.xml plugins or the app id).
    [ -d platforms/android ] || npx cordova platform add android
    # Signing: cordova reads build.json here (git-ignored), or set
    # PAPYRUS_BUILD_JSON to a config kept outside the repo, so the keystore
    # password never has to live in this tree.
    if [ -n "$release" ] && [ -n "${PAPYRUS_BUILD_JSON:-}" ]; then
        release="$release --buildConfig=$PAPYRUS_BUILD_JSON"
    fi
    npx cordova build android $release

    mkdir -p "$SCRIPT_DIR/bin"
    rm -f "$SCRIPT_DIR"/bin/papyrus-*.apk "$SCRIPT_DIR"/bin/papyrus-*.aab
    if [ -n "$release" ]; then
        cp platforms/android/app/build/outputs/bundle/release/*.aab "$SCRIPT_DIR/bin/papyrus-$VERSION-v$NEXT-release.aab" 2>/dev/null || true
        cp platforms/android/app/build/outputs/apk/release/*.apk "$SCRIPT_DIR/bin/papyrus-$VERSION-v$NEXT-release.apk" 2>/dev/null || true
    else
        cp platforms/android/app/build/outputs/apk/debug/app-debug.apk "$SCRIPT_DIR/bin/papyrus-$VERSION-v$NEXT-debug.apk"
    fi
    echo "Built:"; ls -1 "$SCRIPT_DIR"/bin/papyrus-*
fi
