#!/usr/bin/env bash
# Syntext: siapkan, jalankan, dan periksa Syntext untuk satu project.
#
#   syntext.sh ensure              clone/update Syntext di ~/.syntext/app lalu install & build bila perlu
#   syntext.sh start [root]        jalankan server untuk <root>/.syntext (pakai yang sudah jalan bila ada); cetak URL
#   syntext.sh check [root]        periksa semua file di <root>/.syntext (JSON valid, embed, konten Doc)
#   syntext.sh feedback [root]     komentar terbuka + perubahan dari developer sejak terakhir dibaca
#   syntext.sh stop  [root]        hentikan server project ini
#
# Env opsional: SYNTEXT_REPO (URL/path repo, default GitHub), SYNTEXT_REF (tag/branch, default versi skill ini),
#               SYNTEXT_HOME (default ~/.syntext)
set -euo pipefail

# Versi app yang cocok dengan skill ini. Naikkan bersama tag baru saat rilis.
VERSION="v0.1.0"
REPO="${SYNTEXT_REPO:-https://github.com/raisulkhairi/canva-flow.git}"
REF="${SYNTEXT_REF:-$VERSION}"
HOME_DIR="${SYNTEXT_HOME:-$HOME/.syntext}"
APP="$HOME_DIR/app"

die() { echo "syntext: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "butuh '$1' — pasang dulu lalu ulangi"; }

build() {
  echo "syntext: install & build di $APP …" >&2
  (cd "$APP" && npm ci --no-audit --no-fund --loglevel=error && npm run build --silent) >&2
}

ensure() {
  need git; need node; need npm
  local major
  major=$(node -p 'process.versions.node.split(".")[0]')
  [ "$major" -ge 20 ] || die "butuh Node.js 20 atau lebih baru (sekarang $(node -v))"
  mkdir -p "$HOME_DIR"
  if [ ! -d "$APP/.git" ]; then
    git clone --quiet --depth 1 --branch "$REF" "$REPO" "$APP" >&2 2>/dev/null \
      || die "tidak bisa mengambil Syntext $REF dari $REPO"
    echo "$REF" >"$HOME_DIR/app-ref"
    build
  else
    local before after
    before=$(git -C "$APP" rev-parse HEAD)
    # ambil persis versi $REF (tag atau branch); app tidak ikut berubah setiap ada push baru
    if git -C "$APP" fetch --quiet --depth 1 "$REPO" "$REF" >&2 2>/dev/null; then
      git -C "$APP" checkout --quiet --force FETCH_HEAD >&2
      echo "$REF" >"$HOME_DIR/app-ref"
    else
      echo "syntext: gagal mengambil $REF, memakai versi yang sudah ada" >&2
    fi
    after=$(git -C "$APP" rev-parse HEAD)
    if [ "$before" != "$after" ] || [ ! -d "$APP/dist" ] || [ ! -d "$APP/node_modules" ]; then build; fi
  fi
  echo "Syntext siap: $APP ($(cat "$HOME_DIR/app-ref" 2>/dev/null || echo '?'), $(git -C "$APP" rev-parse --short HEAD))"
}

project_dir() { (cd "${1:-.}" && pwd) | sed 's#$#/.syntext#'; }
dir_hash() { node -p 'require("crypto").createHash("sha1").update(process.argv[1]).digest("hex").slice(0, 10)' "$1"; }

# port server yang sedang melayani folder ini, atau kosong
running_port() {
  local dir="$1" rt="$1/.runtime.json"
  [ -f "$rt" ] || return 0
  node -e '
    const [rt, dir] = process.argv.slice(1)
    const { port } = JSON.parse(require("fs").readFileSync(rt, "utf8"))
    fetch(`http://127.0.0.1:${port}/api/info`).then((r) => r.json())
      .then((i) => { if (i.dir === dir) console.log(port) }).catch(() => {})
  ' "$rt" "$dir"
}

start() {
  [ -d "$APP/dist" ] || ensure >/dev/null
  local dir port log
  dir=$(project_dir "${1:-.}")
  port=$(running_port "$dir")
  if [ -n "$port" ]; then echo "http://localhost:$port"; return; fi
  mkdir -p "$dir" "$HOME_DIR/logs"
  rm -f "$dir/.runtime.json"
  local id want
  id=$(dir_hash "$dir")
  log="$HOME_DIR/logs/$id.log"
  # port terakhir project ini dipakai lagi, supaya link yang sudah dibagikan tetap jalan setelah restart
  mkdir -p "$HOME_DIR/ports"
  want=$(cat "$HOME_DIR/ports/$id" 2>/dev/null || echo 8787)
  nohup npm --prefix "$APP" start --silent -- --dir "$dir" --port "$want" >"$log" 2>&1 &
  disown || true
  for _ in $(seq 1 60); do
    port=$(running_port "$dir")
    if [ -n "$port" ]; then
      if [ "$port" != "$want" ] && [ -f "$HOME_DIR/ports/$id" ]; then
        echo "syntext: port $want sedang dipakai, sekarang memakai $port (link lama dengan port $want tidak berlaku)" >&2
      fi
      echo "$port" >"$HOME_DIR/ports/$id"
      echo "http://localhost:$port"; return
    fi
    sleep 0.25
  done
  die "server tidak menyala dalam 15 detik — lihat log: $log"
}

check() {
  [ -d "$APP/node_modules" ] || ensure >/dev/null
  npm --prefix "$APP" run --silent check -- --dir "$(project_dir "${1:-.}")"
}

feedback() {
  [ -d "$APP/node_modules" ] || ensure >/dev/null
  npm --prefix "$APP" run --silent feedback -- --dir "$(project_dir "${1:-.}")"
}

stop() {
  local rt
  rt="$(project_dir "${1:-.}")/.runtime.json"
  [ -f "$rt" ] || { echo "syntext: tidak ada server yang berjalan untuk project ini"; return; }
  kill "$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).pid' "$rt")" 2>/dev/null || true
  echo "syntext: server dihentikan"
}

case "${1:-}" in
  ensure) ensure ;;
  start) start "${2:-.}" ;;
  check) check "${2:-.}" ;;
  feedback) feedback "${2:-.}" ;;
  stop) stop "${2:-.}" ;;
  *) die "pemakaian: syntext.sh ensure | start [root] | check [root] | feedback [root] | stop [root]" ;;
esac
