# NSC Delphi IDE — Android app

A lightweight Android app (Capacitor WebView) for the NSC Delphi Web IDE.
It opens a connect screen, remembers your IDE servers, and then loads the
full IDE — designer, editor, AI agent — in a native app shell.

Because phones can't run `fpc.exe`, the compiler lives on a **server**:

| Setup | What runs where |
|---|---|
| **Phone + PC (recommended)** | The IDE server (and Free Pascal) runs on a PC on the same Wi-Fi; the app connects to `http://<pc-ip>:4600`. |
| **Phone only (Termux)** | Run the whole server *on the phone* with [Termux](https://termux.dev) — see [`../scripts/termux-setup.sh`](../scripts/termux-setup.sh) — and connect the app to `http://127.0.0.1:4600`. |

## Get the APK

Grab **NSCDelphiIDE-android.apk** from the [Releases](../../../releases) page
(built by CI on every release tag), enable "install from unknown sources", and install.

## Build it yourself

Requirements: Node.js 20+, JDK 21, Android SDK (or just Android Studio).

```bash
cd mobile
npm install
npx cap add android      # generates the android/ project (gitignored)
npx cap sync android
cd android && ./gradlew assembleDebug
# -> android/app/build/outputs/apk/debug/app-debug.apk
```

Open `android/` in Android Studio instead of the last two steps if you prefer.

## Notes

- The app allows cleartext `http://` because IDE servers on a LAN typically
  have no TLS. Don't expose the IDE server to the public internet.
- The AI agent works from the phone too: configure it in the IDE's
  **AI Agent → ⚙ settings** (Ollama on the server machine, an Anthropic key,
  or any OpenAI-compatible endpoint) — the key is stored server-side.
