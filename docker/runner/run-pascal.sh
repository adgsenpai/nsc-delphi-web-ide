#!/usr/bin/env bash
#
# Sandboxed compile + run for a single Pascal program.
# Expects /home/runner/work/main.pas (and optionally input.txt).
# Applies resource limits so untrusted learner code cannot exhaust the host
# (the container should additionally be started with --network none,
# --memory, --cpus and --pids-limit; see docker-compose.yml).
set -uo pipefail
cd /home/runner/work

# Per-process resource limits (defence in depth on top of container limits).
# Process count is bounded by the container's --pids-limit; setting ulimit -u
# here as well starves fpc's multi-stage compile chain, so leave it to Docker.
ulimit -t 10          # CPU seconds
ulimit -v 786432      # address space: 768 MB (KB) - fpc's linker needs headroom
ulimit -f 20480       # max file size: ~20 MB (blocks)

if ! fpc -Mdelphi -O1 -oapp main.pas > compile.log 2>&1; then
  echo "=== COMPILE ERROR ==="
  cat compile.log
  exit 1
fi

# Cap output size and wall-clock time.
if [ -f input.txt ]; then
  timeout 10 ./app < input.txt 2>&1 | head -c 262144
else
  timeout 10 ./app 2>&1 | head -c 262144
fi
status=${PIPESTATUS[0]}
if [ "$status" -eq 124 ]; then
  echo
  echo "[Process terminated: time limit exceeded]"
fi
exit 0
