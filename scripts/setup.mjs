// Creates .env if missing, installs Node workspaces and creates one venv per Python service.
// Set PYTHON to choose the interpreter (default: python). Requires Python 3.12+.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pythonServices = ['knowledge', 'scoping'];
const python = process.env.PYTHON ?? 'python';
const isWindows = process.platform === 'win32';

function run(command, args, cwd) {
  console.log(`> ${command} ${args.join(' ')}  (${path.relative(root, cwd) || '.'})`);
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`failed: ${command} ${args.join(' ')}`);
    process.exit(result.status ?? 1);
  }
}

// npm_execpath is set when this runs via `npm run setup`; it avoids spawning npm.cmd through a shell on Windows.
const npmCli = process.env.npm_execpath;
if (!npmCli) {
  console.error('run this through npm: npm run setup');
  process.exit(2);
}
// The defaults run everything locally on the stub provider; an existing file is never touched.
const envFile = path.join(root, '.env');
if (!existsSync(envFile)) {
  copyFileSync(path.join(root, '.env.example'), envFile);
  console.log('created .env from .env.example');
}

run(process.execPath, [npmCli, 'install'], root);

for (const service of pythonServices) {
  const serviceDir = path.join(root, 'services', service);
  const venvPython = path.join(
    serviceDir,
    '.venv',
    isWindows ? 'Scripts' : 'bin',
    isWindows ? 'python.exe' : 'python',
  );
  if (!existsSync(venvPython)) {
    run(python, ['-m', 'venv', '.venv'], serviceDir);
  }
  run(venvPython, ['-m', 'pip', 'install', '--upgrade', '--quiet', 'pip'], serviceDir);
  run(venvPython, ['-m', 'pip', 'install', '--quiet', '-e', '.[dev]'], serviceDir);
}

console.log('setup complete');
