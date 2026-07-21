/*
 * Builds the standalone NSC Delphi Web IDE distributable:
 *   dist/
 *     NSCDelphiIDE.exe   <- server.js compiled with pkg (Node embedded, no install needed)
 *     public/            <- frontend assets (real folder - served by the exe)
 *     vcl-shim/          <- Pascal shim units (real folder - read by fpc.exe, an external process)
 *     scripts/           <- db.ps1 (real file - read by powershell.exe, an external process)
 *     projects/          <- starter projects, writable
 *     docker/, docker-compose.yml, README.md, LICENSE
 *
 * pkg only needs to embed server.js itself (zero npm dependencies), because
 * everything else is either read by an external process (needs a real path
 * on disk) or must be writable (project files) - see the ROOT/pkg detection
 * in server.js.
 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

function copyDir(src, dest, opts) {
  opts = opts || {};
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (opts.exclude && opts.exclude.includes(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d, opts);
    else fs.copyFileSync(s, d);
  }
}

console.log('Cleaning dist/ ...');
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

console.log('Compiling server.js -> NSCDelphiIDE.exe with pkg ...');
execFileSync(
  'npx',
  ['-y', '@yao-pkg/pkg', 'server.js', '--targets', 'node22-win-x64', '--output', path.join(DIST, 'NSCDelphiIDE.exe')],
  { cwd: ROOT, stdio: 'inherit', shell: true }
);

console.log('Copying resource folders (public/, vcl-shim/, scripts/) ...');
copyDir(path.join(ROOT, 'public'), path.join(DIST, 'public'));
copyDir(path.join(ROOT, 'vcl-shim'), path.join(DIST, 'vcl-shim'));
fs.mkdirSync(path.join(DIST, 'scripts'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'scripts', 'db.ps1'), path.join(DIST, 'scripts', 'db.ps1'));

console.log('Copying starter projects (source files only, no build output) ...');
copyDir(path.join(ROOT, 'projects'), path.join(DIST, 'projects'), { exclude: ['Win32', 'obj'] });

console.log('Copying Docker + docs ...');
copyDir(path.join(ROOT, 'docker'), path.join(DIST, 'docker'));
for (const f of ['docker-compose.yml', 'README.md', 'LICENSE']) {
  const src = path.join(ROOT, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(DIST, f));
}

fs.writeFileSync(
  path.join(DIST, 'README.md'),
  `# NSC Delphi Web IDE - portable build\n\n` +
  `Double-click **NSCDelphiIDE.exe** - it starts the local server and opens your\n` +
  `browser at http://localhost:4600 automatically.\n\n` +
  `## Requirements\n\n` +
  `- **Free Pascal Compiler** (\`winget install FreePascal.FreePascalCompiler\`), or set\n` +
  `  the \`FPC_PATH\` environment variable to point at your \`fpc.exe\`.\n` +
  `- *(optional)* Docker Desktop, for Sandbox Run / Run in Browser / the database explorer's\n` +
  `  sample-data helper.\n` +
  `- *(optional)* Ollama running locally for the AI Agent (\`ollama pull qwen2.5\`), or set\n` +
  `  \`ANTHROPIC_API_KEY\`.\n\n` +
  `## Keep this whole folder together\n\n` +
  `The exe reads \`public/\`, \`vcl-shim/\`, \`scripts/\` and \`projects/\` from beside itself -\n` +
  `move or copy the **entire folder**, not just the .exe.\n\n` +
  `See the main README (this file, further down) for full feature documentation.\n\n---\n\n` +
  fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8')
);

console.log('\nDone. Distributable folder: ' + DIST);
