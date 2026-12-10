#!/bin/sh
# Installs Royale Gambit Ultimate on Linux for the current user (no root):
#   curl -fsSL https://github.com/aminammar1/royale-gambit-ultimate/releases/latest/download/install.sh | sh
# It downloads the latest AppImage, checks it against the release's SHA256SUMS, and adds the app
# to the applications menu with its icon. `sh install.sh ./file.AppImage` installs a file you
# already have (no download, no check). `sh install.sh --uninstall` removes the app and keeps your
# games and settings; `--purge` removes those too and signs this computer out.
set -eu

REPO=aminammar1/royale-gambit-ultimate
NAME=RoyaleGambitUltimate-linux-x86_64.AppImage
ID=dev.royalegambit.ultimate
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
APP=$DATA/royale-gambit-ultimate/$NAME
BIN=$HOME/.local/bin/royale-gambit-ultimate
DESKTOP=$DATA/applications/$ID.desktop
ICONS=$DATA/icons/hicolor
SAVE=$DATA/$ID
CACHE=${XDG_CACHE_HOME:-$HOME/.cache}/$ID

# Ink only on a terminal; chess glyphs only where the terminal speaks UTF-8.
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  B=$(printf '\033[1m') D=$(printf '\033[2m') R=$(printf '\033[31m') G=$(printf '\033[32m') Y=$(printf '\033[33m') X=$(printf '\033[0m')
else
  B='' D='' R='' G='' Y='' X=''
fi
case "${LC_ALL:-${LC_CTYPE:-${LANG:-}}}" in
  *UTF-8* | *utf-8* | *utf8* | *UTF8*) KING=♔ QUEEN=♕ PAWN=♙ FLAG=⚑ DARK=▓ LIGHT=░ RULE=━ ;;
  *) KING=K QUEEN=Q PAWN=P FLAG='#' DARK='#' LIGHT='-' RULE='=' ;;
esac

say() { printf '%s\n' "$*"; }
die() { printf '\n  %s%s Resigns:%s %s\n\n' "$R$B" "$FLAG" "$X" "$*" >&2; exit 1; }
# One move of the King's Gambit per step: "  2. f4     Moving in".
move() { printf '  %s%-8s%s %s\n' "$Y$B" "$1" "$X" "$2"; }
rule() { printf '  %s' "$D"; i=0; while [ $i -lt 54 ]; do printf '%s' "$RULE"; i=$((i + 1)); done; printf '%s\n' "$X"; }

masthead() {
  say ""
  rule
  printf '  %s%s  ROYALE GAMBIT ULTIMATE  %s%s\n' "$B" "$KING" "$QUEEN" "$X"
  printf '  %sThe chess newspaper for your desktop · %s%s\n' "$D" "$1" "$X"
  rule
  say ""
}

# A random world champion's line, to end on.
quote() {
  awk 'BEGIN {
    q[0] = "When you see a good move, look for a better one.|Emanuel Lasker"
    q[1] = "The king is a fighting piece. Use it!|Wilhelm Steinitz"
    q[2] = "You may learn much more from a game you lose than from a game you win.|José Raúl Capablanca"
    q[3] = "Strategy requires thought, tactics require observation.|Max Euwe"
    q[4] = "Chess is the art of analysis.|Mikhail Botvinnik"
    q[5] = "I don\047t believe in psychology. I believe in good moves.|Bobby Fischer"
    q[6] = "Chess is everything: art, science and sport.|Anatoly Karpov"
    q[7] = "Chess is mental torture.|Garry Kasparov"
    srand(); split(q[int(rand() * 8)], p, "|")
    printf "  “%s”\n      %s\n", p[1], p[2]
  }'
}

# The download as a pawn marching up the e-file, e2 to e8, promoting at 100%.
board() { # $1 bytes so far, $2 bytes in all
  awk -v got="$1" -v all="$2" -v dark="$DARK" -v light="$LIGHT" -v pawn="$PAWN" -v queen="$QUEEN" \
    -v g="$G" -v d="$D" -v x="$X" 'BEGIN {
    width = 48; pct = all > 0 ? got / all : 0; if (pct > 1) pct = 1
    at = int(pct * width); bar = ""
    for (i = 0; i < width; i++) {
      sq = (int(i / 6) % 2) ? light : dark
      if (i == at && pct < 1) bar = bar x pawn d; else bar = bar (i < at ? g sq x d : sq)
    }
    rank = 2 + int(pct * 6); if (rank > 8) rank = 8
    printf "\r  %s%s%s %s %s%3d%%%s  %se%d%s  %.1f/%.1f MB ", d, bar, x, (pct >= 1 ? queen : " "), "\033[1m", pct * 100, x, d, rank, x, got / 1048576, all / 1048576
  }'
}

download() { # $1 url, $2 file
  if [ ! -t 1 ]; then curl -fsSL -o "$2" "$1"; return; fi
  ALL=$(curl -fsIL "$1" | tr -d '\r' | awk 'tolower($1) == "content-length:" { n = $2 } END { print n + 0 }')
  [ "$ALL" -gt 0 ] || { curl -fL --progress-bar -o "$2" "$1"; return; }
  curl -fsSL -o "$2" "$1" &
  PID=$!
  while kill -0 "$PID" 2>/dev/null; do
    board "$({ wc -c <"$2"; } 2>/dev/null || echo 0)" "$ALL"
    sleep 0.2
  done
  wait "$PID" || return 1
  board "$ALL" "$ALL"
  printf '\n'
}

if [ "${1:-}" = "--uninstall" ] || [ "${1:-}" = "--purge" ]; then
  masthead "removing"
  rm -f "$APP" "$BIN" "$DESKTOP" "$ICONS"/*/apps/"$ID".png
  rmdir "$(dirname "$APP")" 2>/dev/null || true
  move "1. Kf1" "The app steps off the board."
  if [ "$1" = "--purge" ]; then
    rm -rf "$SAVE" "$CACHE"
    # The refresh token the app keeps in the system keyring (src-tauri/src/auth/keychain.rs).
    command -v secret-tool >/dev/null && secret-tool clear service dev.royalegambit.desktop username refresh-token 2>/dev/null || true
    move "1... 0-1" "Games, settings and sign-in cleared: the next install starts fresh."
  else
    move "1... ½-½" "Your games and settings stay in $SAVE (--purge clears them)."
  fi
  say ""
  exit 0
fi

masthead "installing"
[ "$(uname -s)" = Linux ] || die "this script is for Linux. Windows (.exe): download from https://github.com/$REPO/releases/latest"
[ "$(uname -m)" = x86_64 ] || die "only x86_64 is built for now (this machine is $(uname -m))"

mkdir -p "$(dirname "$APP")" "$(dirname "$BIN")" "$(dirname "$DESKTOP")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

if [ -n "${1:-}" ]; then
  [ -f "$1" ] || die "no file $1"
  move "1. e4" "Setting up the board from $1"
  cp "$1" "$TMP/$NAME"
else
  command -v curl >/dev/null || die "curl is needed"
  URL=https://github.com/$REPO/releases/latest/download
  move "1. e4" "Fetching the board"
  download "$URL/$NAME" "$TMP/$NAME" || die "the download failed; try again"
  move "1... e5" "Checking the seal"
  curl -fsSL -o "$TMP/SHA256SUMS" "$URL/SHA256SUMS" || die "could not get SHA256SUMS"
  (cd "$TMP" && grep " $NAME\$" SHA256SUMS | sha256sum -c --quiet -) || die "the checksum does not match: the download is damaged, try again"
fi

move "2. f4" "The gambit: moving in to $(dirname "$APP")"
mv "$TMP/$NAME" "$APP"
chmod +x "$APP"
ln -sf "$APP" "$BIN"

move "2... exf4" "Accepted: the icon and the menu entry"
# The icons travel inside the AppImage; extracting them needs no FUSE.
(cd "$TMP" && "$APP" --appimage-extract 'usr/share/icons/*' >/dev/null 2>&1) || true
for f in "$TMP"/squashfs-root/usr/share/icons/hicolor/*/apps/*.png; do
  [ -f "$f" ] || continue
  size=$(basename "$(dirname "$(dirname "$f")")" | sed 's/@.*//')
  mkdir -p "$ICONS/$size/apps" && cp "$f" "$ICONS/$size/apps/$ID.png"
done
[ -n "$(ls "$ICONS"/*/apps/"$ID".png 2>/dev/null)" ] || say "  ${D}(no icon found: the menu shows a generic one)${X}"

cat >"$DESKTOP.tmp" <<EOF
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
mv "$DESKTOP.tmp" "$DESKTOP"
command -v update-desktop-database >/dev/null && update-desktop-database "$(dirname "$DESKTOP")" 2>/dev/null || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q -t "$ICONS" 2>/dev/null || true

move "3. Nf3" "Developed. Ready to play."
say ""
printf '  %s%s Your move.%s Open %sRoyale Gambit Ultimate%s from the applications menu,\n' "$G$B" "$KING" "$X" "$B" "$X"
printf '    or run %sroyale-gambit-ultimate%s.\n' "$B" "$X"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) say "    ${D}(add ~/.local/bin to your PATH to run it from a terminal)${X}" ;; esac
# AppImages need FUSE 2 to start.
if ! ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; then
  say ""
  say "  ${Y}If it does not start, install FUSE 2:${X} Ubuntu/Debian 'sudo apt install libfuse2' (24.04: libfuse2t64),"
  say "  Fedora 'sudo dnf install fuse-libs', Arch 'sudo pacman -S fuse2'."
fi
say ""
printf '%s' "$D"; quote; printf '%s' "$X"
say ""
