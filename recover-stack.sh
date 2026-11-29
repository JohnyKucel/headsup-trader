#!/bin/bash
# Even Realities — HeadsUp Trader stack recovery after a VM replacement.
# VM replacements (~every 2h on 24 Nov 2026) wipe /etc + /tmp: the stack
# dies and libwebkit2gtk-4.1-0 (simulator) is gone. This script restores
# everything in one run. Usage: bash ~/workspace/even-realities/recover-stack.sh
# Run it BACKGROUNDed (the simulator is foreground and blocks by design).
# Verify after: curl 127.0.0.1:3101/health ; curl 127.0.0.1:18765/api/ping
set -u
ER=~/workspace/even-realities

echo "== node: cek dulu, symlink bila hilang =="
# Node HILANG tiap ganti VM (dulu dari image/apt, tidak survive).
# Runtime persisten di workspace (survive ganti VM); script pastikan
# symlink-nya ada + node di PATH sebelum start apa pun. Terbukti
# 29 Nov 2026 05:53 WIB: recovery #51 gagal total (backend/vite/sim
# semua exit 127 "node: not found") karena node hilang di VM baru.
NODE_RT="$ER/node-runtime/bin"
if ! command -v node >/dev/null 2>&1; then
  mkdir -p "$HOME/.local/bin"
  if [ -x "$NODE_RT/node" ]; then
    echo "node hilang -> symlink runtime persisten $NODE_RT"
    ln -sf "$NODE_RT/node" "$HOME/.local/bin/node"
    ln -sf "$NODE_RT/npm" "$HOME/.local/bin/npm"
    ln -sf "$NODE_RT/npx" "$HOME/.local/bin/npx"
    export PATH="$NODE_RT:$HOME/.local/bin:$PATH"
  elif [ -x "$HOME/.local/share/kiro-cli/node" ]; then
    echo "runtime persisten hilang -> fallback node kiro-cli"
    ln -sf "$HOME/.local/share/kiro-cli/node" "$HOME/.local/bin/node"
    export PATH="$HOME/.local/bin:$PATH"
  fi
fi
if ! command -v node >/dev/null 2>&1; then
  echo "NODE STILL MISSING (butuh download tarball nodejs.org)"; exit 1
fi
echo "node: $(node --version)"
port_busy() { ss -tln 2>/dev/null | grep -q ":$1 "; }

echo "== libs: cek dulu, apt hanya bila hilang =="
SIM_BIN="$ER/app/node_modules/@evenrealities/sim-linux-x64/bin/evenhub-simulator"
if ldd "$SIM_BIN" 2>/dev/null | grep -q "not found"; then
  echo "libs hilang (ganti VM) -> install libwebkit2gtk-4.1-0"
  # Install lokal dengan RETRY: apt boot (unattended-upgrades) sering
  # merebut lock BEBERAPA DETIK setelah script mulai — satu cek lock di awal
  # tidak cukup (race; terbukti 2x: 25 Nov 05:20 + 10:17 WIB). Retry sampai
  # berhasil (maks 30x10 dtk); gagal lock = gagal cepat sebelum apa-apa,
  # jadi retry aman.
  if ls "$ER/apt-cache/"*.deb >/dev/null 2>&1; then
    echo "cache .deb lokal ditemukan, install dari situ"
    local_ok=false
    for _ in $(seq 1 30); do
      if sudo DEBIAN_FRONTEND=noninteractive apt-get install -y "$ER"/apt-cache/*.deb; then local_ok=true; break; fi
      sleep 10
    done
    if [ "$local_ok" = false ]; then
      echo "install lokal gagal 30x -> fallback apt download"
      sudo apt-get update -o Acquire::Languages=none
      sudo DEBIAN_FRONTEND=noninteractive apt-get install -y libwebkit2gtk-4.1-0
    fi
  else
    echo "tidak ada cache .deb lokal -> apt download"
    sudo apt-get update -o Acquire::Languages=none
    sudo DEBIAN_FRONTEND=noninteractive apt-get install -y libwebkit2gtk-4.1-0
  fi
  if ldd "$SIM_BIN" 2>/dev/null | grep -q "not found"; then
    echo "LDD STILL BROKEN"; exit 1
  fi
else
  echo "libs OK, apt dilewati"
fi
echo "LDD CLEAN"

if port_busy 3101; then
  echo "backend :3101 already up, skipping"
else
  echo "== start backend :3101 =="
  cd "$ER/server" && nohup node server.mjs > /tmp/er-backend.log 2>&1 < /dev/null &
  sleep 3
fi

if port_busy 5173; then
  echo "vite :5173 already up, skipping"
else
  echo "== start vite :5173 =="
  cd "$ER/app" && nohup npx vite --port 5173 --host 127.0.0.1 > /tmp/er-vite.log 2>&1 < /dev/null &
  sleep 6
fi

if port_busy 18765; then
  echo "simulator :18765 already up, skipping (nothing foreground to hold)"
else
  echo "== start simulator :18765 (foreground, blocks) =="
  cd "$ER/app" && xvfb-run -a node node_modules/@evenrealities/evenhub-simulator/bin/index.js http://127.0.0.1:5173 --automation-port 18765 > /tmp/er-sim.log 2>&1
  echo "SIM EXIT: $?" >> /tmp/er-sim.log
fi
