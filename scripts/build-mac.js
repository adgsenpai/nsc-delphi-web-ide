/*
 * Builds the macOS distributable:
 *   dist-mac/
 *     NSC Delphi Web IDE.app     <- double-clickable app bundle
 *     NSCDelphiIDE-macos-<arch>.dmg  (when run on macOS - needs hdiutil)
 *
 * The .app wraps the pkg-compiled server binary. Its launcher script:
 *   - keeps writable data (projects/, config.json) in
 *     ~/Library/Application Support/NSC Delphi Web IDE  (NSC_DATA_DIR)
 *   - starts the server and opens the browser at http://localhost:4600
 *
 * The Free Pascal Compiler is picked up from PATH / Homebrew
 * (`brew install fpc`) or FPC_PATH. Console programs compile & run natively;
 * form (GUI) apps target Win32 and use the Docker Wine runner.
 *
 * Usage: node scripts/build-mac.js [--arch x64|arm64]
 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'dist-mac');

const archArg = process.argv.indexOf('--arch');
const ARCH = archArg >= 0 ? process.argv[archArg + 1] : (process.arch === 'arm64' ? 'arm64' : 'x64');
const APP_NAME = 'NSC Delphi Web IDE';
const APP = path.join(OUT, APP_NAME + '.app');
const RES = path.join(APP, 'Contents', 'Resources');
const MACOS = path.join(APP, 'Contents', 'MacOS');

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

console.log('Cleaning dist-mac/ ...');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(RES, { recursive: true });
fs.mkdirSync(MACOS, { recursive: true });

console.log('Compiling server.js -> macOS binary (' + ARCH + ') with pkg ...');
execFileSync(
  'npx',
  ['-y', '@yao-pkg/pkg', 'server.js', '--targets', 'node22-macos-' + ARCH,
   '--output', path.join(RES, 'nsc-delphi-ide')],
  { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' }
);

console.log('Assembling app bundle ...');
copyDir(path.join(ROOT, 'public'), path.join(RES, 'public'));
copyDir(path.join(ROOT, 'vcl-shim'), path.join(RES, 'vcl-shim'));
copyDir(path.join(ROOT, 'projects'), path.join(RES, 'projects'), { exclude: ['Win32', 'obj'] });
copyDir(path.join(ROOT, 'docker'), path.join(RES, 'docker'));
fs.mkdirSync(path.join(RES, 'scripts'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'scripts', 'db.ps1'), path.join(RES, 'scripts', 'db.ps1'));
for (const f of ['docker-compose.yml', 'README.md', 'LICENSE']) {
  fs.copyFileSync(path.join(ROOT, f), path.join(RES, f));
}

fs.writeFileSync(path.join(APP, 'Contents', 'Info.plist'),
`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>${APP_NAME}</string>
  <key>CFBundleDisplayName</key><string>${APP_NAME}</string>
  <key>CFBundleIdentifier</key><string>com.adgstudios.nscdelphiide</string>
  <key>CFBundleVersion</key><string>1.0.0</string>
  <key>CFBundleShortVersionString</key><string>1.0.0</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>launcher</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`);

const launcher = path.join(MACOS, 'launcher');
fs.writeFileSync(launcher,
`#!/bin/bash
# NSC Delphi Web IDE launcher: keep writable data outside the app bundle,
# then start the embedded server (it opens the browser itself).
DIR="$(cd "$(dirname "$0")/../Resources" && pwd)"
DATA="$HOME/Library/Application Support/NSC Delphi Web IDE"
mkdir -p "$DATA"
if [ ! -d "$DATA/projects" ]; then
  cp -R "$DIR/projects" "$DATA/projects"
fi
export NSC_DATA_DIR="$DATA"
# Homebrew paths for fpc when launched from Finder (GUI apps get a bare PATH)
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$DIR"
exec ./nsc-delphi-ide
`);
fs.chmodSync(launcher, 0o755);
fs.chmodSync(path.join(RES, 'nsc-delphi-ide'), 0o755);

console.log('App bundle ready: ' + APP);

if (process.platform === 'darwin') {
  console.log('Creating DMG ...');
  const stage = path.join(OUT, 'dmg-stage');
  fs.mkdirSync(stage, { recursive: true });
  execFileSync('cp', ['-R', APP, stage]);
  execFileSync('ln', ['-s', '/Applications', path.join(stage, 'Applications')]);
  const dmg = path.join(OUT, 'NSCDelphiIDE-macos-' + ARCH + '.dmg');
  execFileSync('hdiutil', ['create', '-volname', APP_NAME, '-srcfolder', stage, '-ov', '-format', 'UDZO', dmg], { stdio: 'inherit' });
  fs.rmSync(stage, { recursive: true, force: true });
  console.log('DMG ready: ' + dmg);
} else {
  console.log('(Not on macOS - skipped the .dmg step; the .app bundle was still assembled.)');
}
