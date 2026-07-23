#!/data/data/com.termux/files/usr/bin/bash
# NSC Delphi Web IDE - fully on-device setup for Android (Termux).
# Installs Node.js (+ Free Pascal if available) and clones the IDE, so the
# whole IDE - server, compiler, AI agent client - runs on the phone.
#
#   pkg install -y curl && curl -fsSL https://raw.githubusercontent.com/adgsenpai/delphiwebide/main/scripts/termux-setup.sh | bash
set -e

echo "==> Updating Termux packages..."
pkg update -y
pkg install -y nodejs-lts git

echo "==> Installing Free Pascal (for compiling on the phone)..."
if pkg install -y fpc 2>/dev/null; then
  echo "    fpc installed: console programs compile & run on-device."
else
  echo "    ! The 'fpc' package is not available in your Termux repos."
  echo "      The IDE still works fully as editor/designer/AI tutor;"
  echo "      point 'Sandbox Run' at a PC server for compilation, or add"
  echo "      a repo that provides fpc (e.g. tur-repo) and re-run this script."
fi

DIR="$HOME/delphiwebide"
if [ -d "$DIR/.git" ]; then
  echo "==> Updating existing clone at $DIR"
  git -C "$DIR" pull --ff-only || true
else
  echo "==> Cloning the IDE into $DIR"
  git clone --depth 1 https://github.com/adgsenpai/delphiwebide.git "$DIR"
fi

echo
echo "Done! Start the IDE with:"
echo "    cd $DIR && node server.js"
echo "then open http://127.0.0.1:4600 in Chrome or connect the Android app to it."
echo
echo "AI agent on-device: install Ollama via Termux (or use an API key in the"
echo "IDE's AI Agent settings - Anthropic or any OpenAI-compatible endpoint)."
