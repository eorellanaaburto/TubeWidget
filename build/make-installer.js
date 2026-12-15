// Builds dist/TubeWidget-Setup-<version>.exe from dist/win-unpacked with the makensis that electron-builder downloads.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const version = require(path.join(root, 'package.json')).version;
const src = path.join(root, 'dist', 'win-unpacked');
if (!fs.existsSync(path.join(src, 'TubeWidget.exe'))) throw new Error('Run electron-builder first (dist/win-unpacked missing)');

const cache = process.env.ELECTRON_BUILDER_CACHE || path.join(os.homedir(), process.platform === 'win32' ? 'AppData/Local/electron-builder/Cache' : '.cache/electron-builder');
const want = { linux: ['linux', 'makensis'], darwin: ['mac', 'makensis'], win32: ['Bin', 'makensis.exe'] }[process.platform];
const find = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = find(p); if (r) return r; }
    else if (e.name === want[1] && path.basename(dir) === want[0]) return p;
  }
  return null;
};
const makensis = find(cache);
if (!makensis) throw new Error('makensis not found in ' + cache);
const nsisDir = path.resolve(path.dirname(makensis), '..');
fs.chmodSync(makensis, 0o755);

const out = path.join(root, 'dist', `TubeWidget-Setup-${version}.exe`);
execFileSync(makensis, [
  `-DVERSION=${version}`,
  `-DOUTFILE=${out}`,
  `-DSRCDIR=${src}`,
  `-DICON=${path.join(root, 'assets', 'icon.ico')}`,
  '-V2',
  path.join(__dirname, 'installer.nsi')
], { stdio: 'inherit', env: { ...process.env, NSISDIR: nsisDir } });
console.log('Installer:', out);
