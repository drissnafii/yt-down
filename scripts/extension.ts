import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const destination = join(root, 'dist/yt-down@drissnafii');
const command = process.argv[2] ?? 'build';
if (!['build', 'install', 'pack'].includes(command)) throw new Error('Expected build, install, or pack.');
async function run(argv: string[]) {
  const process = Bun.spawn(argv, { cwd: root, stdout: 'inherit', stderr: 'inherit' });
  if (await process.exited !== 0) throw new Error(`Command failed: ${argv[0]}`);
}
await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await run([process.execPath, 'run', 'extension:typecheck',
  '--noEmit', 'false', '--noEmitOnError', '--rootDir', root, '--outDir', destination]);
// GNOME loads extension.js and prefs.js from the package root. Move sibling
// modules with them and adjust imports of the shared CLI modules.
const emittedExtension = join(destination, 'extension/src');
for (const file of await readdir(emittedExtension)) {
  const source = await readFile(join(emittedExtension, file), 'utf8');
  await writeFile(join(destination, file), source.replace(/(from ['"])\.\.\/\.\.\/src\//g, '$1./shared/'));
}
await rm(join(destination, 'extension'), { recursive: true });
await rm(join(destination, 'src/protocol.js')); // Type-only module.
await rename(join(destination, 'src'), join(destination, 'shared'));
for (const file of ['metadata.json', 'stylesheet.css', 'schemas']) {
  await cp(join(root, 'extension', file), join(destination, file), {
    recursive: true, filter: source => !source.endsWith('/gschemas.compiled'),
  });
}
await cp(join(root, 'LICENSE'), join(destination, 'LICENSE'));
// EGO compiles schemas on installation. Validate release XML without shipping
// generated binaries; direct local builds/installations still need the cache.
await run(['glib-compile-schemas', '--strict', ...(command === 'pack' ? ['--dry-run'] : []), join(destination, 'schemas')]);
if (command === 'install') {
  const dataHome = process.env.XDG_DATA_HOME || join(homedir(), '.local/share');
  const installed = join(dataHome, 'gnome-shell/extensions/yt-down@drissnafii');
  await mkdir(installed, { recursive: true });
  // Remove artifacts from installations that used the old Bun backend.
  for (const obsolete of ['backend.js', 'THIRD-PARTY-LICENSES.txt']) await rm(join(installed, obsolete), { force: true });
  await cp(destination, installed, { recursive: true });
  console.log(`Installed ${installed}\nLog out and back in, then run: gnome-extensions enable yt-down@drissnafii`);
} else if (command === 'pack') {
  const archive = join(root, 'dist/yt-down@drissnafii.shell-extension.zip');
  await rm(archive, { force: true });
  const zip = Bun.spawn(['zip', '-qr', archive, '.'], { cwd: destination, stdout: 'inherit', stderr: 'inherit' });
  if (await zip.exited !== 0) throw new Error('zip failed');
  console.log(archive);
} else {
  console.log(`Built ${destination}`);
}
