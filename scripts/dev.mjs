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

/**
 * The gateway is tunnelled by hand because Expo tunnels Metro and nothing
 * else. It forwards 8081, so the phone loads the JS over the tunnel and then
 * cannot reach 8000 at all, and Summarize fails with the app looking fine.
 *
 * The agent Expo already started is asked to open a second tunnel rather than
 * a second agent being run: the bundled ngrok is v2, its credential only binds
 * *.exp.direct, and a separate agent on the same token is a separate session.
 * `hostname` and not `domain` for the same reason - that is the v2 spelling,
 * and v3's key is silently ignored, handing back a random name the ACL then
 * refuses.
 */
const NGROK_API = 'http://127.0.0.1:4040/api/tunnels';

async function readTunnels() {
  try {
    const response = await fetch(NGROK_API, { signal: AbortSignal.timeout(2000) });
    if (!response.ok) return null;
    const body = await response.json();
    return Array.isArray(body.tunnels) ? body.tunnels : null;
  } catch {
    return null;
  }
}

/** The prefix changes every tunnel session, so it is read and never stored. */
function prefixOf(tunnels) {
  for (const tunnel of tunnels) {
    const match = /^https:\/\/([a-z0-9]+)-anonymous-8081\.exp\.direct$/.exec(
      tunnel.public_url ?? '',
    );
    if (match) return match[1];
  }
  return null;
}

async function tunnelTheGateway() {
  // Metro's own tunnel has to exist first: it is what starts the agent this
  // borrows, and on a cold start ngrok takes a few seconds to answer at all.
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const tunnels = await readTunnels();
    const prefix = tunnels && prefixOf(tunnels);
    if (prefix) {
      const hostname = `${prefix}-anonymous-8000.exp.direct`;
      if (tunnels.some((tunnel) => tunnel.public_url === `https://${hostname}`)) return hostname;
      try {
        const response = await fetch(NGROK_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'gateway8000',
            proto: 'http',
            addr: 'http://localhost:8000',
            hostname,
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (response.ok) return hostname;
        const detail = await response.text();
        console.log(`\x1b[33m[gateway]\x1b[0m tunnel refused: ${detail.slice(0, 200)}`);
        return null;
      } catch (error) {
        console.log(`\x1b[33m[gateway]\x1b[0m tunnel request failed: ${String(error)}`);
        return null;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return null;
}

let metro = null;
let stopping = false;
let tunnelAttempts = 0;
// Three, then LAN. ngrok's "remote gone away" is usually transient and usually
// clears on the next try; what is not acceptable is one flaky third party
// ending the whole session.
const MAX_TUNNEL_ATTEMPTS = 3;

const stop = () => {
  stopping = true;
  if (gateway && !gateway.killed) gateway.kill();
  if (metro && !metro.killed) metro.kill();
};

function startMetro(args) {
  const wantsTunnel = args.includes('--tunnel');
  const startedAt = Date.now();
  metro = spawn(process.execPath, [expoCli, 'start', ...args], { cwd: root, stdio: 'inherit' });

  if (wantsTunnel) {
    void tunnelTheGateway().then((hostname) => {
      if (hostname) {
        console.log(`\x1b[36m[gateway]\x1b[0m https://${hostname} - put this in Settings`);
      } else if (!stopping) {
        console.log(
          '\x1b[33m[gateway]\x1b[0m no tunnel on 8000. The phone can load the app but not summarize.',
        );
      }
    });
  }

  metro.on('exit', (code) => {
    if (stopping) return;

    // A tunnel that fails takes Expo down with it within seconds. Restarting
    // Metro is safe there; a Metro that ran for a while and then exited is the
    // user quitting, and restarting that would be a trap.
    const diedFast = Date.now() - startedAt < 45_000;
    if (wantsTunnel && code !== 0 && diedFast) {
      tunnelAttempts += 1;
      if (tunnelAttempts < MAX_TUNNEL_ATTEMPTS) {
        console.log(
          `\x1b[33m[tunnel]\x1b[0m failed. Retrying ${tunnelAttempts}/${MAX_TUNNEL_ATTEMPTS - 1}.`,
        );
        startMetro(args);
        return;
      }
      console.log(
        `\x1b[33m[tunnel]\x1b[0m gave up after ${MAX_TUNNEL_ATTEMPTS} tries. Starting on the LAN instead.`,
      );
      console.log(
        `\x1b[33m[tunnel]\x1b[0m The phone must be on this Wi-Fi. Gateway: http://${lanAddress()}:8000`,
      );
      startMetro(args.filter((argument) => argument !== '--tunnel'));
      return;
    }

    // The gateway is only killed once Metro is really finished, so a tunnel
    // hiccup no longer takes the backend down with it.
    stop();
    process.exit(code ?? 0);
  });
}

startMetro(process.argv.slice(2));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
