<div align="center">

# NSC Delphi Web IDE

**A full Delphi/Object Pascal IDE that runs entirely in your browser.**
Visual form designer &nbsp;&middot;&nbsp; IntelliSense &nbsp;&middot;&nbsp; AI pair-programmer &nbsp;&middot;&nbsp; Access/MDB database explorer &nbsp;&middot;&nbsp; Dockerized sandbox &nbsp;&middot;&nbsp; run compiled `.exe` apps in-browser via Wine

[Landing page](https://adgsenpai.github.io/nsc-delphi-web-ide/) &nbsp;&bull;&nbsp; [Features](#features) &nbsp;&bull;&nbsp; [Quick Start](#quick-start) &nbsp;&bull;&nbsp; [Downloads: .exe / .dmg / .apk](#downloads--standalone-builds) &nbsp;&bull;&nbsp; [Architecture](#architecture)

</div>

---

## Why this exists

Delphi and Pascal are still core to the South African NSC (National Senior Certificate)
Information Technology curriculum, but practising at home is hard: Delphi/Lazarus
installs are heavy, school labs have limited hours, and a learner's own laptop is
rarely configured correctly. **NSC Delphi Web IDE** removes that barrier — open a
browser tab and you have a real Pascal compiler, a visual form designer, and an AI
tutor, with zero local setup beyond one small compiler install.

It's built around the technical paper *"Porting Delphi onto a Web Interface IDE"*
(A. D. Govindasamy, ADGSTUDIOS, 2026): a LeetCode-style, curriculum-aligned Delphi
practice platform, containerized for safety and consistency.

## Features

| | |
|---|---|
| 🎨 **Visual form designer** | Drag components from a 27-item palette onto a live canvas, resize, wire events, edit properties in an Object Inspector — with **hot two-way sync** to the underlying `.dfm` text |
| ✍️ **Delphi syntax highlighting + IntelliSense** | Full Pascal tokenizer; autocomplete for keywords, types, RTL/shim routines, and member access after `.` |
| 🤖 **AI coding assistant** | Chat panel that explains concepts, fixes errors, and can **create or edit files** — form- and OOP-aware, proposing coordinated `.pas` + `.dfm` changes reviewed as an **inline diff with Accept/Decline** |
| 🗄️ **Access/MDB database explorer** | Connect to a real Microsoft Access `.mdb`/`.accdb`, browse tables, run SQL, see results in a grid |
| 🐳 **Dockerized sandbox execution** | Console programs compile & run inside a locked-down container (no network, capped CPU/memory/processes) |
| 🍷 **Run in Browser (Wine)** | Compiled Windows form `.exe` apps run **inside a Docker container under Wine** and stream into the IDE live over noVNC — fully interactive, no Windows desktop required |
| 🖥️ **Native Run** | Or just run the compiled `.exe` directly on the host, like a normal Delphi debug build (`<Project>\Win32\Debug\<Project>.exe`) |
| 📊 **Grids & file I/O** | `TStringGrid` / `TDBGrid` (loads CSV data), full Pascal text-file support |
| 🧩 **27-component VCL shim** | Labels, buttons, edits, grids, progress bars, timers, ADO placeholders — all compiled to real native Win32 controls with **zero Delphi/VCL license** required |

## Quick Start

**Requirements:** [Node.js](https://nodejs.org) and the Free Pascal Compiler.
Windows is the primary platform (native GUI runs, Access explorer); the server
also runs on macOS/Linux/Termux, where console programs compile natively and
form apps use the Docker Wine runner. Prefer zero setup? Grab a
[standalone build](#downloads--standalone-builds) instead.

```powershell
winget install FreePascal.FreePascalCompiler   # Windows
# brew install fpc                             # macOS
# sudo apt install fpc                         # Linux
```

Then:

```powershell
git clone https://github.com/adgsenpai/nsc-delphi-web-ide.git
cd nsc-delphi-web-ide
node server.js
```

Open **http://localhost:4600** — that's it. Change the port with `PORT=5000 node server.js`.

Optional, for the extra features:

| Feature | Needs |
|---|---|
| AI Agent | Nothing up front — open **AI Agent → ⚙ settings** in the IDE and pick a provider: local [Ollama](https://ollama.com) (`ollama pull qwen2.5`, free/offline), an **Anthropic API key**, or any **OpenAI-compatible endpoint** (OpenAI, OpenRouter, Groq, LM Studio, …) |
| Sandbox Run / Run in Browser | [Docker Desktop](https://www.docker.com/products/docker-desktop/) |
| Database Explorer | Microsoft Access / the Access Database Engine (ACE OLEDB) |

## Downloads — standalone builds

Every release ships ready-to-run binaries built by CI ([Releases](../../releases)):

| Platform | File | What's inside |
|---|---|---|
| 🪟 **Windows** | `NSCDelphiIDE-windows-x64.zip` | **Fully self-contained**: `NSCDelphiIDE.exe` with Node.js embedded (zero npm dependencies to install) **and the Free Pascal Compiler bundled** in `fpc/` — unzip, double-click, code. No installs at all. |
| 🍎 **macOS** | `NSCDelphiIDE-macos-arm64.dmg` / `-x64.dmg` | Drag **NSC Delphi Web IDE.app** to Applications. Console programs compile natively with FPC (`brew install fpc`); form apps run via the Docker Wine runner. Projects live in `~/Library/Application Support/NSC Delphi Web IDE`. |
| 🤖 **Android** | `NSCDelphiIDE-android.apk` | Native app that connects to an IDE server — your PC on the same Wi-Fi, or **fully on-device via [Termux](https://termux.dev)** (`scripts/termux-setup.sh` installs Node + FPC on the phone). See [`mobile/README.md`](mobile/README.md). |

Rebuild them yourself:

```bash
npm run build:exe        # Windows portable folder (system FPC)
npm run build:exe:full   # Windows portable folder with the FPC compiler bundled
npm run build:dmg        # macOS .app + .dmg (run on macOS)
# Android: see mobile/README.md (Capacitor + Gradle)
```

The first launch may show an unsigned-app warning (SmartScreen / Gatekeeper /
unknown sources) — these are unsigned community builds.

## Screenshots

> The visual designer, the AI agent proposing a coordinated form + code change, and a
> compiled Windows form app running live in the browser via Wine:

![Form designer](docs/screenshot-designer.png)
![AI agent inline diff](docs/screenshot-agent.png)
![Run in Browser](docs/screenshot-wine.png)

## Architecture

```
Browser (public/)                     Node server (server.js)              Native tools
┌─────────────────────────┐           ┌───────────────────────┐            ┌────────────┐
│ index.html / app.js     │  HTTP     │ /api/tree /file        │            │ fpc.exe    │
│ delphi-syntax.js        │◄─────────►│ /api/compile /run      │───────────►│ (Mdelphi)  │
│ designer.js + dfm-render│           │ /api/sandbox           │  Docker    │ nsc-pascal-│
│ intellisense.js         │           │ /api/run/browser       │───────────►│  runner    │
│ agent.js + diff.js      │           │ /api/agent              │  Ollama /  │ nsc-wine-  │
│ database.js             │           │ /api/db/*               │  Anthropic │  runner    │
└─────────────────────────┘           └───────────────────────┘  PowerShell │ Access/ACE │
                                                                  └──────────┴────────────┘
```

- **Zero npm dependencies.** `server.js` uses only Node's built-in `http`, `fs`,
  `child_process`, `net`, `os` — nothing to `npm install`.
- **The VCL shim** (`vcl-shim/`) reimplements the Delphi visual component model on
  raw Win32 API calls, since Free Pascal ships no VCL. A runtime **text-DFM loader**
  in `Forms.pas` streams the `.dfm` next to the `.exe` at startup and wires published
  fields (`Button1: TButton`) and event handlers (`OnClick = Button1Click`) via RTTI
  (`FieldAddress` / `MethodAddress`) — the same mechanism the real VCL uses. This is
  what lets a form designed entirely in the browser compile to a genuine native
  Windows `.exe`.

<details>
<summary><strong>Full feature documentation (click to expand)</strong></summary>

### Visual form designer

Opening a `.dfm` shows the **Design** view. The **Components** palette lists 27
controls — Label, Edit, Button, BitBtn, SpeedButton, Memo, CheckBox, RadioButton,
RadioGroup, ComboBox, ListBox, Panel, GroupBox, Image, Shape, ProgressBar, TrackBar,
ScrollBar, DateTimePicker, StatusBar, StringGrid, DBGrid, and the non-visual Timer,
ADOConnection, ADOTable, ADOQuery, DataSource. Click a palette item then click the
form to place it, or drag it onto the canvas. Drag a component to move it, drag its
corner handle to resize, click to select — the **Object Inspector** then edits its
`Name`, geometry, `Caption`/`Text`, events and type-specific properties. Selecting
empty canvas edits the **form** itself, and dragging the form's bottom-right corner
handle resizes it (`ClientWidth`/`ClientHeight`). Every change re-serializes to DFM
text; the **Code** toggle shows the updated source, and editing the source updates
the designer — full hot two-way sync.

Non-visual and database components (Timer, ADO*) are design-time placeholders so
forms designed with them still compile and run. Real Access/MDB data is worked with
through the Database Explorer screen, not the compiled program.

### AI agent

The **AI Agent** tab is a chat assistant for Pascal help. It calls `/api/agent`
and supports three providers, switchable at runtime from the **⚙ settings**
dialog in the panel (no restart needed):

- **Ollama** — local, free, offline (`ollama pull qwen2.5`); URL and model configurable.
- **Anthropic (Claude)** — paste an API key and model in settings.
- **OpenAI-compatible** — any base URL + key: OpenAI, OpenRouter, Groq, LM Studio, or Ollama's own `/v1` endpoint.

Settings persist server-side in `config.json` (gitignored; keys are never sent
back to the browser), and a **Test connection** button validates the provider
before you save. Toggle *include project files* to give the agent the open file
(and its `.pas`/`.dfm` sibling) as context.

The agent can **create and edit files inline**: when it emits a code block tagged
`file:<project/path>`, the reply shows a **Review changes** button that opens an
**inline diff** — added lines in green, removed lines in red — with **Accept** and
**Decline**. Accept writes the file and reopens it; Decline discards the proposal.

It is **form- and OOP-aware**: its system prompt documents the project layout, the
DFM text format, every shim component, and Object Pascal OOP, and each request
includes the open file's form pair. Asking it to "add a Subtract button that shows
EditA − EditB" produces **two** coordinated file blocks — one updating the `.dfm`
(the new `TButton`), one updating the `.pas` (the field + event handler) — reviewed
and accepted individually, and the result compiles immediately.

Environment defaults (overridden by the settings dialog): `AI_PROVIDER`,
`OLLAMA_URL`, `OLLAMA_MODEL`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`,
`OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL`.

### Access database explorer

The **Database** toolbar button opens a full-screen explorer that connects to a
Microsoft Access `.mdb`/`.accdb` via the **ACE OLEDB** provider (installed with
Access). Lists tables, runs arbitrary SQL, shows results in a grid; **Create sample
.mdb** generates a learner database to experiment with. Backed by `/api/db/*` via
`scripts/db.ps1` (`System.Data.OleDb` / ADOX). Requires Windows with Access / the
Access Database Engine installed.

### Sandboxed Docker runner

`docker/runner/` builds a Linux image (`nsc-pascal-runner`) with the Free Pascal
Compiler and a non-root user. **Sandbox Run** (`POST /api/sandbox`) copies the
project's sources into a temp workspace and runs the container with the network
disabled and CPU/memory/pid limits, returning the program output. Because Linux FPC
produces ELF binaries, this handles **console** programs; form apps use Run or Run
in Browser.

```powershell
docker compose build runner
```

### Run in Browser (Wine)

`docker/wine-runner/` builds an image (`nsc-wine-runner`) with **32-bit Wine + Xvfb +
fluxbox + x11vnc + noVNC**. **Run in Browser** (`POST /api/run/browser`) compiles the
form app, launches its `.exe` under Wine on a virtual display inside a container, and
streams it into an IDE panel over noVNC — the actual Windows form, clickable, live,
in the browser.

```powershell
docker compose build wine-runner     # ~2 GB image, build once
```

The IDE detects the host via `/api/capabilities` and offers both **Run** (native)
and **Run in Browser** (any host with Docker). **Stop & Close** disposes the
container. *(Implementation note: the runner copies the `.exe` off the Docker
bind-mount into the container's native filesystem before launching Wine — running
directly from the Docker Desktop/WSL2 mount triggers a spurious FPC runtime error.)*

### Build output layout

```
projects/
  Calculator/
    Calculator.dpr        program
    MainForm.pas           unit
    MainForm.dfm           form definition
    Win32/
      Debug/
        Calculator.exe    <- built executable
        MainForm.dfm       <- form file deployed next to the exe
        obj/               <- .o / .ppu build artifacts
```

</details>

## API reference

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/tree` | project/file tree |
| GET | `/api/file?path=` | read a file |
| POST | `/api/file` | create/save a file |
| POST | `/api/compile` | compile a project → `Win32\Debug` |
| POST | `/api/run` | run the built exe natively (console captured, GUI launched) |
| POST | `/api/sandbox` | compile & run a console program in the Docker sandbox |
| POST | `/api/run/browser` | compile & run a form app under Wine, streamed via noVNC |
| POST | `/api/run/browser/stop` | stop and remove a Wine run session |
| GET | `/api/capabilities` | host platform / Docker / Wine-image availability |
| POST | `/api/reveal` | open the debug folder in Explorer |
| POST | `/api/agent` | AI chat / file-edit proposals |
| GET | `/api/agent/info` | active AI provider + model |
| GET/POST | `/api/agent/config` | read/update agent settings (provider, keys, models; keys are write-only) |
| POST | `/api/agent/test` | connectivity test for the configured provider |
| GET/POST | `/api/db/*` | Access database explorer (list/tables/query/create-sample) |

## Sample projects

- **Calculator** — a form application demonstrating the designer and native GUI compilation.
- **Echo** — a console application reading stdin and using an added unit (`MathUtils.pas`).
- **MarksBook** — a form application using `TDBGrid` to load CSV/Access data.

## Roadmap / scope notes

- The runtime DFM loader covers every component in the shim plus common properties;
  unsupported ones are skipped gracefully rather than failing the build.
- Console programs run with a 15-second timeout and captured output.
- Non-visual ADO components on a form are design-time placeholders — a compiled
  program doesn't itself speak to Access; use the Database Explorer for real data.
- This is the single-server pilot stage of the paper's roadmap (queue-based scaling,
  full curriculum question bank, and automated marking are future phases).

## Contributing

Issues and PRs welcome. The whole backend is dependency-free vanilla Node, and the
frontend is dependency-free vanilla JS — no build step, no bundler. Clone it, edit,
refresh the browser.

## License

[MIT](LICENSE) — free to use, modify, and deploy for education.
