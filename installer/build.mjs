// Builds Buddy and packs it into one setup file in dist/. Needs Rust and NSIS (free, nsis.sourceforge.io).
// node installer/build.mjs [--test]   MAKENSIS can point to makensis.exe
import { execFileSync } from 'node:child_process'; import { createHash } from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const here = import.meta.dirname, root = path.dirname(here), test = process.argv.includes('--test');
const version = fs.readFileSync(root + '/Cargo.toml', 'utf8').match(/^version = "(\d+\.\d+\.\d+)"/m)[1];
if (!fs.readFileSync(root + '/ui/app.js', 'utf8').includes(`Buddy Island ${version.replace(/\.0$/, '')}'`)) throw Error(`The About page doesn't say version ${version}.`);
const nsis = [process.env.MAKENSIS, 'C:/Program Files (x86)/NSIS/makensis.exe', 'C:/Program Files/NSIS/makensis.exe'].find(f => f && fs.existsSync(f));
if (!nsis) throw Error('NSIS is missing. Get it from nsis.sourceforge.io, or set MAKENSIS to makensis.exe.');
const target = path.resolve(process.env.CARGO_TARGET_DIR || root + '/target'), build = path.join(target, 'release');
// Rust writes the folders it built from into the program, and those hold the name of the Windows user.
const hide = [[os.homedir(), 'home'], [process.env.CARGO_HOME, 'cargo'], [root, 'buddy'], [target, 'target']].filter(x => x[0]).map(([from, to]) => `--remap-path-prefix=${path.resolve(from)}=${to}`);
execFileSync('cargo', ['build', '--release', '--locked'], { cwd: root, stdio: 'inherit', env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: hide.join('\x1f') } });
for (const f of ['buddy-island.exe', 'buddy-hook.exe']) { const bytes = fs.readFileSync(path.join(build, f)); for (const kind of ['latin1', 'utf16le']) if (bytes.includes(Buffer.from(path.basename(os.homedir()), kind))) throw Error(`${f} holds the name of the Windows user.`); }
const size = ['buddy-island.exe', 'buddy-hook.exe'].reduce((n, f) => n + fs.statSync(path.join(build, f)).size, 0);
fs.mkdirSync(root + '/dist', { recursive: true });
const out = path.join(root, 'dist', `Buddy-Island-${version}-setup${test ? '-test' : ''}.exe`);
execFileSync(nsis, ['/V2', '/WX', `/DVERSION=${version}`, `/DBUILD=${build}`, `/DOUT=${out}`, `/DSIZE=${Math.round(size / 1024)}`, ...(test ? ['/DTEST'] : []), 'buddy.nsi'], { cwd: here, stdio: 'inherit' });
const sum = createHash('sha256').update(fs.readFileSync(out)).digest('hex');
if (!test) fs.writeFileSync(out + '.sha256', `${sum}  ${path.basename(out)}\n`);
console.log(out, (fs.statSync(out).size / 1e6).toFixed(1) + ' MB', sum);
