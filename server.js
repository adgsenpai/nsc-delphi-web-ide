/*
 * NSC Delphi Web IDE - backend server
 * Dependency-free Node.js server: static frontend + project/compile/run API.
 * Compiles Pascal/Delphi sources with Free Pascal (-Mdelphi) and places the
 * .exe in <project>\Win32\Debug like a real Delphi debug build.
 */
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

// When compiled to a standalone .exe with pkg, __dirname points into a
// read-only virtual snapshot - useless for external tools (fpc.exe, docker,
// powershell) and for writing new project files. In that mode, resources and
// project data live in real folders next to the .exe instead.
const ROOT = process.pkg ? path.dirname(process.execPath) : __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const PROJECTS_DIR = path.join(ROOT, 'projects');
const SHIM_DIR = path.join(ROOT, 'vcl-shim');
const FPC = process.env.FPC_PATH || 'C:\\FPC\\3.2.2\\bin\\i386-win32\\fpc.exe';
const PORT = process.env.PORT || 4600;

// AI agent: local Ollama by default, Anthropic if an API key is present.
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5';
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || '';
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/* ---------- helpers ---------- */

function safeProjectPath(rel) {
  const abs = path.resolve(PROJECTS_DIR, rel || '');
  if (abs !== PROJECTS_DIR && !abs.startsWith(PROJECTS_DIR + path.sep)) {
    throw new Error('Path outside projects directory');
  }
  return abs;
}

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 10 * 1024 * 1024) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function listTree(dir, rel) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
    return a.name.localeCompare(b.name);
  })) {
    const childRel = rel ? rel + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      // hide build output from the file tree except the Debug folder itself
      if (entry.name.toLowerCase() === 'obj') continue;
      out.push({ name: entry.name, path: childRel, dir: true, children: listTree(path.join(dir, entry.name), childRel) });
    } else {
      out.push({ name: entry.name, path: childRel, dir: false });
    }
  }
  return out;
}

/* ---------- compile / run ---------- */

function findMainSource(projDir) {
  const files = fs.readdirSync(projDir);
  return files.find((f) => f.toLowerCase().endsWith('.dpr')) ||
         files.find((f) => f.toLowerCase().endsWith('.lpr')) ||
         null;
}

function compileProject(projectName, cb) {
  let projDir;
  try { projDir = safeProjectPath(projectName); } catch (e) { return cb({ ok: false, output: e.message }); }
  if (!fs.existsSync(projDir)) return cb({ ok: false, output: 'Project not found: ' + projectName });

  const main = findMainSource(projDir);
  if (!main) return cb({ ok: false, output: 'No .dpr program file found in project "' + projectName + '". Every project needs a main program (.dpr).' });

  const debugDir = path.join(projDir, 'Win32', 'Debug');
  const objDir = path.join(debugDir, 'obj');
  fs.mkdirSync(objDir, { recursive: true });

  const exeName = main.replace(/\.(dpr|lpr)$/i, '.exe');
  const exePath = path.join(debugDir, exeName);
  try { if (fs.existsSync(exePath)) fs.unlinkSync(exePath); } catch (e) { /* exe may be running */ }

  const mainSrc = fs.readFileSync(path.join(projDir, main), 'utf8');
  const isGui = /\b(Forms|StdCtrls|ExtCtrls|Controls|Dialogs)\b/i.test(mainSrc) ||
                fs.readdirSync(projDir).some((f) => f.toLowerCase().endsWith('.dfm'));

  const args = [
    '-Mdelphi',        // Delphi-compatible syntax mode
    '-Sh',             // AnsiString by default (Delphi-like string type)
    '-O1',
    '-vewnh',          // errors, warnings, notes, hints
    '-l-',             // no compiler logo, cleaner output
    '-Fu' + SHIM_DIR,  // mini-VCL shim units (Forms, StdCtrls, ...)
    '-Fu' + projDir,   // project's own units
    '-FU' + objDir,    // .o/.ppu build artifacts
    '-FE' + debugDir,  // exe output -> Win32\Debug
  ];
  if (isGui) args.push('-WG'); // Windows GUI app (no console window)
  args.push(path.join(projDir, main));

  execFile(FPC, args, { cwd: projDir, timeout: 60000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
    const output = (stdout || '') + (stderr || '');
    const ok = !err && fs.existsSync(exePath);
    const copiedDfms = [];
    if (ok) {
      // Form apps load their .dfm files at runtime -> ship them next to the exe
      for (const f of fs.readdirSync(projDir)) {
        if (f.toLowerCase().endsWith('.dfm')) {
          fs.copyFileSync(path.join(projDir, f), path.join(debugDir, f));
          copiedDfms.push(f);
        }
      }
    }
    cb({
      ok,
      gui: isGui,
      output: output.trim(),
      exe: ok ? path.join(projectName, 'Win32', 'Debug', exeName).replace(/\\/g, '/') : null,
      exeAbsolute: ok ? exePath : null,
      debugFolder: path.join(projectName, 'Win32', 'Debug').replace(/\\/g, '/'),
      debugFolderAbsolute: debugDir,
      copiedDfms,
    });
  });
}

function runProject(projectName, stdinText, cb) {
  let projDir;
  try { projDir = safeProjectPath(projectName); } catch (e) { return cb({ ok: false, output: e.message }); }
  const main = findMainSource(projDir);
  if (!main) return cb({ ok: false, output: 'No .dpr found.' });
  const debugDir = path.join(projDir, 'Win32', 'Debug');
  const exePath = path.join(debugDir, main.replace(/\.(dpr|lpr)$/i, '.exe'));
  if (!fs.existsSync(exePath)) return cb({ ok: false, output: 'No executable found - compile first.' });

  const mainSrc = fs.readFileSync(path.join(projDir, main), 'utf8');
  const isGui = /\b(Forms|StdCtrls|ExtCtrls|Controls|Dialogs)\b/i.test(mainSrc) ||
                fs.readdirSync(projDir).some((f) => f.toLowerCase().endsWith('.dfm'));

  if (isGui) {
    // GUI form application: launch on the desktop, don't capture the console
    const child = spawn(exePath, [], { cwd: debugDir, detached: true, stdio: 'ignore' });
    child.unref();
    return cb({ ok: true, gui: true, output: 'GUI application launched: ' + exePath });
  }

  const child = spawn(exePath, [], { cwd: debugDir });
  let out = '';
  let done = false;
  const finish = (msg) => {
    if (done) return;
    done = true;
    cb({ ok: true, gui: false, output: out + (msg || '') });
  };
  const killer = setTimeout(() => {
    try { child.kill('SIGKILL'); } catch (e) {}
    finish('\n[Process terminated: 15 second time limit exceeded]');
  }, 15000);

  child.stdout.on('data', (d) => { if (out.length < 256 * 1024) out += d.toString(); });
  child.stderr.on('data', (d) => { if (out.length < 256 * 1024) out += d.toString(); });
  child.on('close', (code) => {
    clearTimeout(killer);
    finish('\n[Process exited with code ' + code + ']');
  });
  child.on('error', (e) => { clearTimeout(killer); finish('\n[Failed to start: ' + e.message + ']'); });

  if (stdinText) child.stdin.write(stdinText.endsWith('\n') ? stdinText : stdinText + '\n');
  child.stdin.end();
}

/* ---------- sandboxed run (Docker) ---------- */

const os = require('os');

// Compile + run the project's console program inside the nsc-pascal-runner
// container with the network disabled and CPU/memory/process limits.
function sandboxRun(projectName, stdinText, cb) {
  let projDir;
  try { projDir = safeProjectPath(projectName); } catch (e) { return cb({ ok: false, output: e.message }); }
  const main = findMainSource(projDir);
  if (!main) return cb({ ok: false, output: 'No .dpr program file found.' });

  let work;
  try {
    work = fs.mkdtempSync(path.join(os.tmpdir(), 'nsc-sandbox-'));
    // copy all Pascal sources; the main program becomes main.pas
    for (const f of fs.readdirSync(projDir)) {
      if (/\.(pas|dpr|lpr|inc)$/i.test(f)) {
        const dest = (f === main) ? 'main.pas' : f;
        fs.copyFileSync(path.join(projDir, f), path.join(work, dest));
      }
    }
    if (stdinText) fs.writeFileSync(path.join(work, 'input.txt'), stdinText.endsWith('\n') ? stdinText : stdinText + '\n');
  } catch (e) { return cb({ ok: false, output: 'Sandbox setup failed: ' + e.message }); }

  const args = [
    'run', '--rm', '--network', 'none', '--memory', '512m', '--cpus', '1',
    '--pids-limit', '128', '--security-opt', 'no-new-privileges',
    '-v', work + ':/home/runner/work', 'nsc-pascal-runner',
  ];
  execFile('docker', args, { timeout: 45000, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) {}
    if (err && err.code === 'ENOENT') return cb({ ok: false, output: 'Docker is not installed or not on PATH.' });
    const out = (stdout || '') + (stderr || '');
    if (err && /No such image|Unable to find image/i.test(out))
      return cb({ ok: false, output: 'The runner image is missing. Build it with:\n  docker compose build runner' });
    cb({ ok: !err, sandbox: true, output: out.trim() || '(no output)' });
  });
}

/* ---------- browser run (Wine + noVNC) ---------- */

const net = require('net');
const wineSessions = {};   // sessionId -> { containerId, port, work }

function getFreePort(cb) {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => cb(p)); });
  s.on('error', () => cb(6080 + Math.floor(Math.random() * 800)));
}

// Waits until the noVNC web server actually answers an HTTP request - not just
// until the TCP port accepts a connection. On Windows/Docker Desktop the
// host-side port-forwarding layer can complete a TCP handshake before the
// process inside the container has bound the port and is really serving
// requests; a raw `net.connect` success is a false positive there, and the
// browser's later request lands on a socket that gets reset with no data.
function waitForPort(port, timeoutMs, cb) {
  const start = Date.now();
  (function attempt() {
    const req = http.get({ host: '127.0.0.1', port, path: '/vnc.html', timeout: 2000 }, (res) => {
      res.resume();
      cb(true);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => {
      if (Date.now() - start > timeoutMs) cb(false);
      else setTimeout(attempt, 500);
    });
  })();
}

let capsCache = null;
function checkCapabilities(cb) {
  if (capsCache) return cb(capsCache);
  execFile('docker', ['image', 'inspect', 'nsc-wine-runner'], { timeout: 8000 }, (errWine) => {
    execFile('docker', ['version', '--format', '{{.Server.Version}}'], { timeout: 8000 }, (errDocker) => {
      capsCache = {
        platform: process.platform,
        isWindows: process.platform === 'win32',
        docker: !errDocker,
        wineImage: !errWine,
      };
      cb(capsCache);
    });
  });
}

// Compile the form app, then run its .exe under Wine in a container and expose
// it to the browser via noVNC.
function browserRun(projectName, cb) {
  compileProject(projectName, (c) => {
    if (!c.ok) return cb({ ok: false, output: c.output || 'Compilation failed.' });
    if (!c.gui) return cb({ ok: false, output: 'Run in Browser is for form (GUI) applications. Use Run or Sandbox Run for console programs.' });

    let work;
    try {
      work = fs.mkdtempSync(path.join(os.tmpdir(), 'nsc-wine-'));
      fs.copyFileSync(c.exeAbsolute, path.join(work, 'app.exe'));
      for (const f of fs.readdirSync(c.debugFolderAbsolute)) {
        if (/\.dfm$/i.test(f)) fs.copyFileSync(path.join(c.debugFolderAbsolute, f), path.join(work, f));
      }
    } catch (e) { return cb({ ok: false, output: 'Could not stage files: ' + e.message }); }

    getFreePort((port) => {
      const name = 'nsc-winerun-' + Date.now();
      const args = ['run', '-d', '--rm', '--name', name,
        '-p', '127.0.0.1:' + port + ':6080',
        '--memory', '1g', '--cpus', '2', '--shm-size', '256m',
        '-v', work + ':/work', 'nsc-wine-runner'];
      execFile('docker', args, { timeout: 60000 }, (err, stdout, stderr) => {
        if (err) {
          try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) {}
          const msg = (stderr || err.message || '').trim();
          if (/No such image|Unable to find image/i.test(msg))
            return cb({ ok: false, output: 'The Wine runner image is missing. Build it with:\n  docker compose build wine-runner' });
          return cb({ ok: false, output: 'Failed to start Wine container: ' + msg });
        }
        wineSessions[name] = { containerId: (stdout || '').trim(), port, work };
        waitForPort(port, 40000, (ready) => {
          cb({
            ok: true, sessionId: name, port, ready,
            url: 'http://localhost:' + port + '/vnc.html?autoconnect=1&resize=scale&reconnect=1&show_dot=1',
          });
        });
      });
    });
  });
}

function browserStop(sessionId, cb) {
  const s = wineSessions[sessionId];
  if (!s) return cb({ ok: true, already: true });
  execFile('docker', ['rm', '-f', s.containerId || sessionId], { timeout: 20000 }, () => {
    try { fs.rmSync(s.work, { recursive: true, force: true }); } catch (e) {}
    delete wineSessions[sessionId];
    cb({ ok: true });
  });
}

// Best-effort cleanup of running Wine containers when the server stops.
function cleanupWine() {
  for (const id of Object.keys(wineSessions)) {
    try { require('child_process').spawnSync('docker', ['rm', '-f', wineSessions[id].containerId || id]); } catch (e) {}
  }
}
process.on('SIGINT', () => { cleanupWine(); process.exit(0); });
process.on('SIGTERM', () => { cleanupWine(); process.exit(0); });

/* ---------- Access / MDB database ---------- */

const DB_SCRIPT = path.join(ROOT, 'scripts', 'db.ps1');

function runDbScript(mode, mdbPath, sql, cb) {
  const env = Object.assign({}, process.env, { DB_MODE: mode, DB_PATH: mdbPath || '', DB_SQL: sql || '' });
  execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', DB_SCRIPT],
    { env, timeout: 30000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err && err.code === 'ENOENT') return cb({ ok: false, error: 'PowerShell not available.' });
      const text = (stdout || '').trim();
      if (!text) return cb({ ok: false, error: (stderr || 'No output from database helper').trim() });
      try { cb(JSON.parse(text)); }
      catch (e) { cb({ ok: false, error: 'Database helper returned: ' + text.slice(0, 400) }); }
    });
}

// Find .mdb / .accdb files inside the projects directory.
function findMdbFiles() {
  const out = [];
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const childRel = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (e.name.toLowerCase() !== 'obj') walk(path.join(dir, e.name), childRel); }
      else if (/\.(mdb|accdb)$/i.test(e.name)) out.push({ path: childRel, abs: path.join(dir, e.name) });
    }
  })(PROJECTS_DIR, '');
  return out;
}

// Resolve a user-supplied db path: absolute, or relative to projects.
function resolveDbPath(p) {
  if (!p) throw new Error('No database path given');
  if (path.isAbsolute(p)) return p;
  return safeProjectPath(p);
}

/* ---------- AI agent ---------- */

const AGENT_SYSTEM =
  'You are the coding assistant built into the NSC Delphi Web IDE, helping South ' +
  'African Grade 10-12 Information Technology learners with Delphi / Object Pascal ' +
  '(Free Pascal in {$MODE DELPHI}). Answer concisely. Use fenced ```pascal blocks for ' +
  'illustrative code. Prefer clear, exam-style Pascal.\n\n' +

  '## Editing files\n' +
  'To CREATE or EDIT a file, output a fenced block whose info line is ' +
  '`file:<project/relative/path>` and whose body is the COMPLETE updated file:\n' +
  '```file:MyApp/Helpers.pas\nunit Helpers;\ninterface\n...\nimplementation\n...\nend.\n```\n' +
  'The learner reviews each block as an inline diff and accepts or declines it. You may ' +
  'emit SEVERAL file blocks in one reply when a change spans files. Always output the ' +
  'whole file, never a fragment. Only emit file blocks when asked to create or change code.\n\n' +

  '## Project structure\n' +
  'A console app is one `.dpr` program. A FORM (GUI) app has three files:\n' +
  '- `<Name>.dpr` — program with `Application.Initialize; Application.CreateForm(TForm1, Form1); Application.Run;`\n' +
  '- a form unit `<Unit>.pas` — declares `TForm1 = class(TForm)` with a PUBLISHED field for ' +
  'every component and a method for every event handler, then implements the methods.\n' +
  '- a layout `<Unit>.dfm` — the visual layout as text.\n' +
  'When you change a form you USUALLY edit BOTH the `.dfm` (add/modify the component) AND ' +
  'the `.pas` (declare the field in the class and implement its event handler). Keep names ' +
  'identical across the two files.\n\n' +

  '## DFM text format\n' +
  'object Form1: TForm1\n  Caption = \'Title\'\n  ClientWidth = 320\n  ClientHeight = 200\n' +
  '  object Button1: TButton\n    Left = 20\n    Top = 20\n    Width = 100\n    Height = 30\n' +
  '    Caption = \'Click\'\n    OnClick = Button1Click\n  end\nend\n' +
  'Strings are single-quoted; numbers/booleans bare; string lists use `Items.Strings = ( ... )`; ' +
  'events map a property to a method name (`OnClick = Button1Click`).\n\n' +

  '## Available units and components (VCL shim)\n' +
  '- Forms: TForm, Application. Dialogs: ShowMessage, MessageDlg, InputBox.\n' +
  '- StdCtrls: TLabel, TButton, TEdit, TMemo, TCheckBox, TRadioButton, TComboBox, TListBox, TGroupBox.\n' +
  '- ExtCtrls: TPanel. Grids: TStringGrid, TDBGrid (DBGrid can LoadFromFile a CSV).\n' +
  '- Extra: TBitBtn, TSpeedButton, TRadioGroup, TImage, TShape, TProgressBar, TTrackBar, ' +
  'TScrollBar, TDateTimePicker, TStatusBar, and non-visual TTimer, TADOConnection, TADOTable, ' +
  'TADOQuery, TDataSource.\n' +
  'A form unit\'s uses clause should include the units of the components it uses ' +
  '(commonly `Forms, Controls, StdCtrls, ExtCtrls, Grids, Extra, Dialogs, SysUtils`).\n' +
  'Common properties: Left, Top, Width, Height, Caption, Text, Enabled, Visible, Checked, ' +
  'Items.Strings, ItemIndex; events OnClick, OnChange.\n\n' +

  '## OOP\n' +
  'You can write full Object Pascal OOP: `type TAnimal = class ... end;` with fields, ' +
  'properties (`property Name: string read FName write FName;`), constructors/destructors ' +
  '(`constructor Create;`), methods, inheritance (`TDog = class(TAnimal)`), and ' +
  'virtual/override. Put reusable classes in their own unit and reference them via uses.';

function httpJson(urlStr, headers, bodyObj, cb) {
  const u = new URL(urlStr);
  const lib = u.protocol === 'https:' ? https : http;
  const payload = Buffer.from(JSON.stringify(bodyObj));
  const req = lib.request({
    hostname: u.hostname,
    port: u.port || (u.protocol === 'https:' ? 443 : 80),
    path: u.pathname + u.search,
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': payload.length }, headers),
  }, (resp) => {
    let data = '';
    resp.on('data', (c) => { data += c; });
    resp.on('end', () => {
      try { cb(null, resp.statusCode, JSON.parse(data)); }
      catch (e) { cb(null, resp.statusCode, { raw: data }); }
    });
  });
  req.on('error', (e) => cb(e));
  req.setTimeout(120000, () => { req.destroy(new Error('AI request timed out')); });
  req.write(payload);
  req.end();
}

function askAgent(messages, contextFiles, projectFiles, currentPath, cb) {
  // messages: [{role:'user'|'assistant', content}]
  // contextFiles: [{path, content}] related files; projectFiles: [paths]
  let sys = AGENT_SYSTEM;
  if (currentPath) sys += '\n\n## Current context\nThe learner is viewing: ' + currentPath +
    '. To edit it, return its COMPLETE updated contents in a `file:' + currentPath + '` block.';
  if (Array.isArray(projectFiles) && projectFiles.length)
    sys += '\nFiles in the project: ' + projectFiles.join(', ') + '.';
  if (Array.isArray(contextFiles)) {
    contextFiles.forEach((f) => {
      if (!f || !f.path) return;
      const lang = /\.dfm$/i.test(f.path) ? 'text' : 'pascal';
      sys += '\n\nFile `' + f.path + '`:\n```' + lang + '\n' + String(f.content || '').slice(0, 8000) + '\n```';
    });
  }

  if (ANTHROPIC_KEY) {
    httpJson('https://api.anthropic.com/v1/messages',
      { 'x-api-key': ANTHROPIC_KEY, 'anthropic-version': '2023-06-01' },
      { model: ANTHROPIC_MODEL, max_tokens: 1024, system: sys, messages: messages },
      (err, code, body) => {
        if (err) return cb(err);
        if (code >= 400) return cb(new Error((body.error && body.error.message) || 'Anthropic error ' + code));
        const text = (body.content || []).map((b) => b.text || '').join('');
        cb(null, { reply: text, provider: 'anthropic:' + ANTHROPIC_MODEL });
      });
    return;
  }

  // Local Ollama fallback (no API key needed).
  httpJson(OLLAMA_URL + '/api/chat', {},
    { model: OLLAMA_MODEL, stream: false, messages: [{ role: 'system', content: sys }].concat(messages) },
    (err, code, body) => {
      if (err) return cb(new Error('Could not reach local Ollama at ' + OLLAMA_URL + '. Is `ollama serve` running? (' + err.message + ')'));
      if (code >= 400) return cb(new Error((body.error) || 'Ollama error ' + code));
      const text = (body.message && body.message.content) || body.raw || '(no response)';
      cb(null, { reply: text, provider: 'ollama:' + OLLAMA_MODEL });
    });
}

/* ---------- request routing ---------- */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/tree' && req.method === 'GET') {
      fs.mkdirSync(PROJECTS_DIR, { recursive: true });
      return json(res, 200, { projects: listTree(PROJECTS_DIR, '') });
    }

    if (url.pathname === '/api/file' && req.method === 'GET') {
      const p = safeProjectPath(url.searchParams.get('path'));
      if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) return json(res, 404, { error: 'Not found' });
      return json(res, 200, { path: url.searchParams.get('path'), content: fs.readFileSync(p, 'utf8') });
    }

    if (url.pathname === '/api/file' && req.method === 'POST') {
      const body = await readBody(req);
      const p = safeProjectPath(body.path);
      if (body.mustNotExist && fs.existsSync(p)) return json(res, 409, { error: 'File already exists: ' + body.path });
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, body.content ?? '', 'utf8');
      return json(res, 200, { ok: true });
    }

    if (url.pathname === '/api/compile' && req.method === 'POST') {
      const body = await readBody(req);
      return compileProject(body.project, (result) => json(res, 200, result));
    }

    if (url.pathname === '/api/run' && req.method === 'POST') {
      const body = await readBody(req);
      return runProject(body.project, body.stdin || '', (result) => json(res, 200, result));
    }

    if (url.pathname === '/api/reveal' && req.method === 'POST') {
      const body = await readBody(req);
      const p = safeProjectPath(body.path);
      if (!fs.existsSync(p)) return json(res, 404, { error: 'Folder does not exist yet - compile the project first.' });
      spawn('explorer.exe', [p], { detached: true, stdio: 'ignore' }).unref();
      return json(res, 200, { ok: true });
    }

    if (url.pathname === '/api/sandbox' && req.method === 'POST') {
      const body = await readBody(req);
      return sandboxRun(body.project, body.stdin || '', (result) => json(res, 200, result));
    }

    if (url.pathname === '/api/capabilities' && req.method === 'GET') {
      return checkCapabilities((caps) => json(res, 200, caps));
    }

    if (url.pathname === '/api/run/browser' && req.method === 'POST') {
      const body = await readBody(req);
      return browserRun(body.project, (result) => json(res, 200, result));
    }

    if (url.pathname === '/api/run/browser/stop' && req.method === 'POST') {
      const body = await readBody(req);
      return browserStop(body.sessionId, (result) => json(res, 200, result));
    }

    if (url.pathname === '/api/db/list' && req.method === 'GET') {
      fs.mkdirSync(PROJECTS_DIR, { recursive: true });
      return json(res, 200, { files: findMdbFiles() });
    }

    if (url.pathname === '/api/db/tables' && req.method === 'POST') {
      const body = await readBody(req);
      try { return runDbScript('tables', resolveDbPath(body.mdbPath), '', (r) => json(res, 200, r)); }
      catch (e) { return json(res, 200, { ok: false, error: e.message }); }
    }

    if (url.pathname === '/api/db/query' && req.method === 'POST') {
      const body = await readBody(req);
      try { return runDbScript('query', resolveDbPath(body.mdbPath), body.sql || '', (r) => json(res, 200, r)); }
      catch (e) { return json(res, 200, { ok: false, error: e.message }); }
    }

    if (url.pathname === '/api/db/create-sample' && req.method === 'POST') {
      const body = await readBody(req);
      const rel = body.project ? body.project + '/sample.mdb' : 'sample.mdb';
      let abs;
      try { abs = safeProjectPath(rel); } catch (e) { return json(res, 200, { ok: false, error: e.message }); }
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      return runDbScript('create-sample', abs, '', (r) => json(res, 200, Object.assign(r, { path: rel })));
    }

    if (url.pathname === '/api/agent' && req.method === 'POST') {
      const body = await readBody(req);
      return askAgent(body.messages || [], body.contextFiles || [], body.projectFiles || [], body.currentPath || '', (err, result) => {
        if (err) return json(res, 200, { ok: false, error: err.message });
        json(res, 200, Object.assign({ ok: true }, result));
      });
    }

    if (url.pathname === '/api/agent/info' && req.method === 'GET') {
      return json(res, 200, {
        provider: ANTHROPIC_KEY ? 'anthropic' : 'ollama',
        model: ANTHROPIC_KEY ? ANTHROPIC_MODEL : OLLAMA_MODEL,
      });
    }

    /* static frontend */
    let file = url.pathname === '/' ? '/index.html' : url.pathname;
    const abs = path.resolve(PUBLIC_DIR, '.' + file);
    if (abs.startsWith(PUBLIC_DIR) && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      res.writeHead(200, { 'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream' });
      return res.end(fs.readFileSync(abs));
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  } catch (e) {
    json(res, 500, { error: e.message });
  }
});

server.listen(PORT, () => {
  console.log('NSC Delphi Web IDE running at http://localhost:' + PORT);
  console.log('FPC: ' + FPC);
  // Standalone .exe: open the default browser automatically, like a real app launcher.
  if (process.pkg) {
    spawn('cmd', ['/c', 'start', '', 'http://localhost:' + PORT], { detached: true, stdio: 'ignore' }).unref();
  }
});
