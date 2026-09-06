// `npm start` has to bring up both halves of the app: Metro on 8081 serves the
// JS, the gateway on 8000 answers /process-entry. Starting only one of them is
// what made "the gateway is busy" look like an app bug.

import { spawn, spawnSync } from 'node:child_process';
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

/**
 * The interpreter existing is not the same as the gateway being runnable: an
 * empty venv passes that check, and uvicorn then dies on its first import a
 * moment after the "put this in Settings" line has already scrolled past.
 * Importing what the gateway needs is the check that matches what it does.
 */
function gatewayState() {
  if (!existsSync(python)) return 'no-venv';
  const probe = spawnSync(python, ['-c', 'import uvicorn, fastapi'], { stdio: 'ignore' });
  return probe.status === 0 ? 'ready' : 'no-packages';
}

let gateway = null;
const state = gatewayState();

if (state === 'ready') {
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
  // The interpreter path, not a bare name: this message is the whole diagnosis
  // when the gateway will not come up, and it printed a ReferenceError instead.
  console.log(
    state === 'no-venv'
      ? `\x1b[33m[gateway]\x1b[0m not started: ${python} is missing.`
      : `\x1b[33m[gateway]\x1b[0m not started: ${python} has no uvicorn or fastapi installed.`,
  );
  if (state === 'no-venv') console.log('\x1b[33m[gateway]\x1b[0m uv venv backend/.venv');
  console.log(
    `\x1b[33m[gateway]\x1b[0m uv pip install --python ${python} -r backend/requirements.txt`,
  );
  console.log('\x1b[33m[gateway]\x1b[0m Metro still starts. Summarizing will not work until this is fixed.');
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
