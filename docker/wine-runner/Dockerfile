# NSC Delphi Web IDE - Wine runner
# Runs a compiled 32-bit Win32 .exe (form application) under Wine on a virtual
# X display and streams it to the browser over noVNC. This lets learners run
# and interact with a Delphi form application without a Windows desktop.
FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

# 32-bit Wine (our exes are i386-win32) + virtual display + VNC + noVNC bridge.
RUN dpkg --add-architecture i386 \
 && apt-get update \
 && apt-get install -y --no-install-recommends \
      wine wine32 \
      xvfb x11vnc fluxbox \
      novnc websockify \
      procps ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 wineuser
USER wineuser
ENV HOME=/home/wineuser \
    WINEARCH=win32 \
    WINEPREFIX=/home/wineuser/.wine \
    WINEDEBUG=-all \
    DISPLAY=:0

# Pre-initialise the 32-bit Wine prefix so the first run inside the container is fast.
RUN xvfb-run -a wineboot --init >/dev/null 2>&1 ; true

USER root
COPY start.sh /usr/local/bin/start.sh
RUN chmod +x /usr/local/bin/start.sh

EXPOSE 6080
USER wineuser
# The .exe (renamed app.exe) and its .dfm files are mounted at /work.
ENTRYPOINT ["/usr/local/bin/start.sh"]
