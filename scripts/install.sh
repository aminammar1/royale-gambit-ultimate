#!/bin/sh
# Installs Royale Gambit Ultimate on Linux for the current user (no root):
#   curl -fsSL https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/install.sh | sh
# It downloads the latest AppImage, checks it against the release's SHA256SUMS, and adds the app
# to the applications menu. `sh install.sh ./file.AppImage` installs a file you already have
# (no download, no check). `sh install.sh --uninstall` removes it (your games and settings stay).
set -eu

REPO=aminammar1/royale-gambit-ultimate
NAME=RoyaleGambitUltimate-linux-x86_64.AppImage
ID=dev.royalegambit.ultimate
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
APP=$DATA/royale-gambit-ultimate/$NAME
BIN=$HOME/.local/bin/royale-gambit-ultimate
DESKTOP=$DATA/applications/$ID.desktop
ICON=$DATA/icons/hicolor/256x256/apps/$ID.png

say() { printf '%s\n' "$*"; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

if [ "${1:-}" = "--uninstall" ]; then
  rm -f "$APP" "$BIN" "$DESKTOP" "$ICON"
  rmdir "$(dirname "$APP")" 2>/dev/null || true
  say "Royale Gambit Ultimate removed. Your games and settings are kept in $DATA/$ID."
  exit 0
fi

[ "$(uname -s)" = Linux ] || die "this script is for Linux. Windows (.exe) and macOS (.dmg): download from https://github.com/$REPO/releases/latest"
[ "$(uname -m)" = x86_64 ] || die "only x86_64 is built for now (this machine is $(uname -m))"
command -v curl >/dev/null || die "curl is needed"

mkdir -p "$(dirname "$APP")" "$(dirname "$BIN")" "$(dirname "$DESKTOP")" "$(dirname "$ICON")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

if [ -n "${1:-}" ]; then
  [ -f "$1" ] || die "no file $1"
  cp "$1" "$TMP/$NAME"
else
  URL=https://github.com/$REPO/releases/latest/download
  say "Downloading Royale Gambit Ultimate..."
  curl -fL --progress-bar -o "$TMP/$NAME" "$URL/$NAME" || die "download failed"
  curl -fsSL -o "$TMP/SHA256SUMS" "$URL/SHA256SUMS" || die "could not get SHA256SUMS"
  (cd "$TMP" && grep " $NAME\$" SHA256SUMS | sha256sum -c --quiet -) || die "checksum mismatch: the download is damaged, try again"
fi

mv "$TMP/$NAME" "$APP"
chmod +x "$APP"
ln -sf "$APP" "$BIN"
curl -fsSL -o "$ICON" "https://raw.githubusercontent.com/$REPO/main/apps/desktop/src-tauri/icons/128x128@2x.png" ||
  say "(no icon: the app works, the menu shows a generic one)"

cat >"$DESKTOP" <<EOF
[Desktop Entry]
Type=Application
Name=Royale Gambit Ultimate
Comment=Chess training that looks like a vintage chess newspaper
Exec="$APP"
Icon=$ID
Categories=Game;BoardGame;
Terminal=false
StartupWMClass=royale-gambit-desktop
EOF
command -v update-desktop-database >/dev/null && update-desktop-database "$(dirname "$DESKTOP")" 2>/dev/null || true

say "Installed. Open it from your applications menu, or run: royale-gambit-ultimate"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) say "(add ~/.local/bin to your PATH to run it from a terminal)" ;; esac
# AppImages need FUSE 2 to start.
if ! ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; then
  say "If it does not start, install FUSE 2: Ubuntu/Debian 'sudo apt install libfuse2' (24.04: libfuse2t64), Fedora 'sudo dnf install fuse-libs', Arch 'sudo pacman -S fuse2'."
fi
