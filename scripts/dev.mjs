// `npm start` has to bring up both halves of the app: Metro on 8081 serves the
// JS, the gateway on 8000 answers /process-entry. Starting only one of them is
// what made "the gateway is busy" look like an app bug.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backend = path.join(root, 'backend');
const windows = process.platform === 'win32';
// python -m uvicorn, not the uvicorn launcher: on Windows the launcher is a
// separate process from the python that holds the port, so killing it leaves
// 8000 occupied and the next `npm start` fails.
const python = path.join(backend, '.venv', windows ? 'Scripts/python.exe' : 'bin/python');

/** The address the phone has to use: it is not on this machine's loopback. */
function lanAddress() {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address;
    }
  }
  return 'localhost';
}

let gateway = null;

if (existsSync(python)) {
  gateway = spawn(python, ['-m', 'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', '8000'], {
    cwd: backend,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const prefix = (stream) => {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      for (const line of chunk.split('\n')) {
        if (line.trim()) console.log(`\x1b[36m[gateway]\x1b[0m ${line}`);
      }
    });
  };
  prefix(gateway.stdout);
  prefix(gateway.stderr);

  console.log(`\x1b[36m[gateway]\x1b[0m http://${lanAddress()}:8000 - put this in Settings`);
} else {
  console.log(`\x1b[33m[gateway]\x1b[0m not started: ${uvicorn} is missing.`);
  console.log('\x1b[33m[gateway]\x1b[0m uv venv backend/.venv && uv pip install --python backend/.venv -r backend/requirements.txt');
}

// Metro keeps the terminal: it owns the QR code and the interactive keys.
// The CLI is run through node against its entry file. `npx` means a .cmd on
// Windows, which node refuses to spawn without a shell, and spawning through
// a shell with arguments is deprecated - this avoids both.
const expoCli = path.join(root, 'node_modules', 'expo', 'bin', 'cli');
const metro = spawn(process.execPath, [expoCli, 'start', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
});

const stop = () => {
  if (gateway && !gateway.killed) gateway.kill();
  if (!metro.killed) metro.kill();
};

metro.on('exit', (code) => {
  stop();
  process.exit(code ?? 0);
});
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
