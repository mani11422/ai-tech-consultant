// Runs a tool from a Python service's venv with the service directory as cwd.
// Usage: node scripts/venv.mjs <service> <tool> [args...]
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [service, tool, ...args] = process.argv.slice(2);

if (!service || !tool) {
  console.error('usage: node scripts/venv.mjs <service> <tool> [args...]');
  process.exit(2);
}

const serviceDir = path.join(root, 'services', service);
const isWindows = process.platform === 'win32';
const binDir = path.join(serviceDir, '.venv', isWindows ? 'Scripts' : 'bin');
const executable = path.join(binDir, isWindows ? `${tool}.exe` : tool);

if (!existsSync(executable)) {
  console.error(`${executable} not found. Run: npm run setup`);
  process.exit(1);
}

const child = spawn(executable, args, { cwd: serviceDir, stdio: 'inherit' });
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
