#!/usr/bin/env bash
# Specsight: set up, run, and check Specsight for one project.
#
#   specsight.sh ensure              clone/update Specsight in ~/.specsight/app, then install & build if needed
#   specsight.sh start [root]        run the server for <root>/.specsight (reuse a running one if any); print the URL
#   specsight.sh check [root]        check all files in <root>/.specsight (valid JSON, embeds, Doc content)
#   specsight.sh feedback [root]     open comments + developer changes since the last read
#   specsight.sh stop  [root]        stop this project's server
#
# Optional env: SPECSIGHT_REPO (repo URL/path, default GitHub), SPECSIGHT_REF (tag/branch, default this skill's version),
#               SPECSIGHT_HOME (default ~/.specsight)
set -euo pipefail

# App version that matches this skill. Bump it together with a new tag on release.
VERSION="v0.4.1"
REPO="${SPECSIGHT_REPO:-https://github.com/raisulkhairi/specsight.git}"
REF="${SPECSIGHT_REF:-$VERSION}"
HOME_DIR="${SPECSIGHT_HOME:-$HOME/.specsight}"
APP="$HOME_DIR/app"

die() { echo "specsight: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "requires '$1' — install it and try again"; }

build() {
  echo "specsight: install & build in $APP …" >&2
  (cd "$APP" && npm ci --no-audit --no-fund --loglevel=error && npm run build --silent) >&2
}

ensure() {
  need git; need node; need npm
  local major
  major=$(node -p 'process.versions.node.split(".")[0]')
  [ "$major" -ge 20 ] || die "requires Node.js 20 or newer (currently $(node -v))"
  mkdir -p "$HOME_DIR"
  if [ ! -d "$APP/.git" ]; then
    git clone --quiet --depth 1 --branch "$REF" "$REPO" "$APP" >&2 2>/dev/null \
      || die "could not fetch Specsight $REF from $REPO"
    echo "$REF" >"$HOME_DIR/app-ref"
    build
  else
    local before after
    before=$(git -C "$APP" rev-parse HEAD)
    # fetch exactly version $REF (tag or branch); the app does not change on every new push
    if git -C "$APP" fetch --quiet --depth 1 "$REPO" "$REF" >&2 2>/dev/null; then
      git -C "$APP" checkout --quiet --force FETCH_HEAD >&2
      echo "$REF" >"$HOME_DIR/app-ref"
    else
      echo "specsight: failed to fetch $REF, using the existing version" >&2
    fi
    after=$(git -C "$APP" rev-parse HEAD)
    if [ "$before" != "$after" ] || [ ! -d "$APP/dist" ] || [ ! -d "$APP/node_modules" ]; then build; fi
  fi
  echo "Specsight ready: $APP ($(cat "$HOME_DIR/app-ref" 2>/dev/null || echo '?'), $(git -C "$APP" rev-parse --short HEAD))"
}

project_dir() {
  local root
  root=$(cd "${1:-.}" && pwd)
  # project from an older version (named Specloop / Syntext): move its folder to .specsight/ once
  local old
  for old in .specloop .syntext; do
    if [ -d "$root/$old" ] && [ ! -e "$root/.specsight" ]; then
      mv "$root/$old" "$root/.specsight"
      echo "specsight: folder $old/ moved to .specsight/ (new name); commit this change in git" >&2
    fi
  done
  echo "$root/.specsight"
}
dir_hash() { node -p 'require("crypto").createHash("sha1").update(process.argv[1]).digest("hex").slice(0, 10)' "$1"; }

# port of the server currently serving this folder, or empty
running_port() {
  local dir="$1" rt="$1/.runtime.json"
  [ -f "$rt" ] || return 0
  node -e '
    const [rt, dir] = process.argv.slice(1)
    const { port } = JSON.parse(require("fs").readFileSync(rt, "utf8"))
    fetch(`http://127.0.0.1:${port}/api/info`, { signal: AbortSignal.timeout(2000) }).then((r) => r.json())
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
  # reuse this project's last port so links already shared keep working after a restart
  mkdir -p "$HOME_DIR/ports"
  want=$(cat "$HOME_DIR/ports/$id" 2>/dev/null || echo 8787)
  nohup npm --prefix "$APP" start --silent -- --dir "$dir" --port "$want" >"$log" 2>&1 &
  disown || true
  for _ in $(seq 1 60); do
    port=$(running_port "$dir")
    if [ -n "$port" ]; then
      if [ "$port" != "$want" ] && [ -f "$HOME_DIR/ports/$id" ]; then
        echo "specsight: port $want is in use, now using $port (old links with port $want no longer work)" >&2
      fi
      echo "$port" >"$HOME_DIR/ports/$id"
      echo "http://localhost:$port"; return
    fi
    sleep 0.25
  done
  die "server did not start within 15 seconds — see log: $log"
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
  local dir rt
  dir=$(project_dir "${1:-.}")
  rt="$dir/.runtime.json"
  [ -f "$rt" ] || { echo "specsight: no server is running for this project"; return; }
  # kill only a live Specsight server for this folder: after a crash the file is stale and its pid may belong to another process
  if [ -z "$(running_port "$dir")" ]; then
    rm -f "$rt"
    echo "specsight: no server is running for this project (removed a stale .runtime.json)"
    return
  fi
  kill "$(node -p 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).pid' "$rt")" 2>/dev/null || true
  echo "specsight: server stopped"
}

case "${1:-}" in
  ensure) ensure ;;
  start) start "${2:-.}" ;;
  check) check "${2:-.}" ;;
  feedback) feedback "${2:-.}" ;;
  stop) stop "${2:-.}" ;;
  *) die "usage: specsight.sh ensure | start [root] | check [root] | feedback [root] | stop [root]" ;;
esac
