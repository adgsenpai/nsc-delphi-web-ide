#!/bin/bash
# Boot a virtual display, run the Windows .exe under Wine, and expose it to the
# browser via noVNC (WebSocket -> VNC -> X display :0).
export DISPLAY=:0

# 1. virtual framebuffer
Xvfb :0 -screen 0 1024x768x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
for i in $(seq 1 50); do [ -e /tmp/.X11-unix/X0 ] && break; sleep 0.2; done

# 2. minimal window manager (borders, focus)
fluxbox >/tmp/fluxbox.log 2>&1 &
sleep 1

# 3. the learner's application
# Copy off the bind mount first: Wine executing a PE and doing file I/O over the
# Docker Desktop / WSL2 (9p) mount faults (FPC runtime error 216). Running from
# the container's native filesystem is reliable.
APPDIR="$HOME/app"
mkdir -p "$APPDIR"
cp -f /work/* "$APPDIR/" 2>/dev/null
cd "$APPDIR"
if [ ! -f app.exe ]; then echo "app.exe not found in /work" >/tmp/wine.log; fi
wine app.exe >/tmp/wine.log 2>&1 &

# 4. VNC server on the display
x11vnc -display :0 -forever -nopw -shared -rfbport 5900 -bg -o /tmp/x11vnc.log

# 5. noVNC: serve the web client and bridge WebSocket 6080 -> VNC 5900
exec websockify --web=/usr/share/novnc 6080 localhost:5900
