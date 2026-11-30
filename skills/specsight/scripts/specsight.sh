#!/usr/bin/env bash
# Specsight: siapkan, jalankan, dan periksa Specsight untuk satu project.
#
#   specsight.sh ensure              clone/update Specsight di ~/.specsight/app lalu install & build bila perlu
#   specsight.sh start [root]        jalankan server untuk <root>/.specsight (pakai yang sudah jalan bila ada); cetak URL
#   specsight.sh check [root]        periksa semua file di <root>/.specsight (JSON valid, embed, konten Doc)
#   specsight.sh feedback [root]     komentar terbuka + perubahan dari developer sejak terakhir dibaca
#   specsight.sh stop  [root]        hentikan server project ini
#
# Env opsional: SPECSIGHT_REPO (URL/path repo, default GitHub), SPECSIGHT_REF (tag/branch, default versi skill ini),
#               SPECSIGHT_HOME (default ~/.specsight)
set -euo pipefail

# Versi app yang cocok dengan skill ini. Naikkan bersama tag baru saat rilis.
VERSION="v0.3.2"
REPO="${SPECSIGHT_REPO:-https://github.com/raisulkhairi/specsight.git}"
REF="${SPECSIGHT_REF:-$VERSION}"
HOME_DIR="${SPECSIGHT_HOME:-$HOME/.specsight}"
APP="$HOME_DIR/app"

die() { echo "specsight: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "butuh '$1' — pasang dulu lalu ulangi"; }

build() {
  echo "specsight: install & build di $APP …" >&2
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
      || die "tidak bisa mengambil Specsight $REF dari $REPO"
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
      echo "specsight: gagal mengambil $REF, memakai versi yang sudah ada" >&2
    fi
    after=$(git -C "$APP" rev-parse HEAD)
    if [ "$before" != "$after" ] || [ ! -d "$APP/dist" ] || [ ! -d "$APP/node_modules" ]; then build; fi
  fi
  echo "Specsight siap: $APP ($(cat "$HOME_DIR/app-ref" 2>/dev/null || echo '?'), $(git -C "$APP" rev-parse --short HEAD))"
}

project_dir() {
  local root
  root=$(cd "${1:-.}" && pwd)
  # project dari versi lama (nama Specloop / Syntext): pindahkan foldernya ke .specsight/ sekali
  local old
  for old in .specloop .syntext; do
    if [ -d "$root/$old" ] && [ ! -e "$root/.specsight" ]; then
      mv "$root/$old" "$root/.specsight"
      echo "specsight: folder $old/ dipindah ke .specsight/ (nama baru); commit perubahan ini di git" >&2
    fi
  done
  echo "$root/.specsight"
}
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
        echo "specsight: port $want sedang dipakai, sekarang memakai $port (link lama dengan port $want tidak berlaku)" >&2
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
  [ -f "$rt" ] || { echo "specsight: tidak ada server yang berjalan untuk project ini"; return; }
  kill "$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).pid' "$rt")" 2>/dev/null || true
  echo "specsight: server dihentikan"
}

case "${1:-}" in
  ensure) ensure ;;
  start) start "${2:-.}" ;;
  check) check "${2:-.}" ;;
  feedback) feedback "${2:-.}" ;;
  stop) stop "${2:-.}" ;;
  *) die "pemakaian: specsight.sh ensure | start [root] | check [root] | feedback [root] | stop [root]" ;;
esac
