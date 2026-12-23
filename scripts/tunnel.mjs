// Party over a temporary public address: builds the clients, serves them and
// the room server from `wrangler dev` on this machine, and opens a Cloudflare
// quick tunnel to it. Phones load an ordinary https:// address, so they need
// no local-network permission and can keep their screens awake.
//
//   npm run party:tunnel                              port 8787 (override with PORT=9000)
//   npm run party:tunnel -- --playlist tiles,beam     the party plays these games, in this order
//   npm run party:tunnel -- --pack sports,classic     put these packs on the host's menu, switched on, even parked ones
//   npm run party:tunnel -- --no-open                 do not open the stage in the browser
//
// No Cloudflare account is needed. The address changes on every run.
// Uses `cloudflared` from PATH if it is installed, otherwise `npx cloudflared`.
import { spawn, spawnSync } from 'node:child_process';

const port = process.env.PORT ?? '8787';
const local = `http://127.0.0.1:${port}`;
const playlistAt = process.argv.indexOf('--playlist');
const playlist = playlistAt > 0 ? (process.argv[playlistAt + 1] ?? '') : '';
const packAt = process.argv.indexOf('--pack');
const pack = packAt > 0 ? (process.argv[packAt + 1] ?? '') : '';
const stageQuery = [playlist && `playlist=${playlist}`, pack && `pack=${pack}`].filter(Boolean).join('&').replace(/^(?=.)/, '?');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const build = spawnSync('npm', ['run', 'build'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  process.exit(code);
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stop(0));

const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', port], {
  stdio: ['ignore', 'inherit', 'inherit'],
});
children.push(server);
server.on('exit', (code) => {
  if (!stopping) console.error('\nThe local server stopped.');
  stop(code ?? 1);
});

async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`${local}/`);
      if (res.ok) return;
    } catch {
      // not listening yet
    }
    await sleep(500);
  }
  console.error(`\nThe local server did not answer on ${local}.`);
  stop(1);
}
await waitForServer();

const installed = spawnSync('cloudflared', ['--version'], { stdio: 'ignore' }).status === 0;
const [command, prefix] = installed ? ['cloudflared', []] : ['npx', ['--yes', 'cloudflared']];
console.log(`\nOpening a public address with ${installed ? 'cloudflared' : 'npx cloudflared'}…`);

const tunnel = spawn(command, [...prefix, 'tunnel', '--url', `http://localhost:${port}`], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
children.push(tunnel);

// Opens the stage in this machine's default browser once the new address answers (it takes a few
// seconds to go live). `--no-open` skips it; a machine with no browser just keeps the printed line.
async function openWhenLive(url) {
  for (let i = 0; i < 40 && !stopping; i++) {
    try {
      if ((await fetch(url)).ok) break;
    } catch {
      // not live yet
    }
    await sleep(500);
  }
  if (stopping) return;
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : ['xdg-open', [url]];
  try {
    const opener = spawn(cmd, args, { stdio: 'ignore', detached: true });
    opener.on('error', () => console.log('Could not open a browser here: open the address above yourself.'));
    opener.unref();
  } catch {
    console.log('Could not open a browser here: open the address above yourself.');
  }
}

// cloudflared logs the address among many other lines; keep them back unless it fails.
let output = '';
let announced = false;
function onOutput(chunk) {
  output += chunk;
  const match = output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
  if (!match || announced) return;
  announced = true;
  console.log('\n=== Party time ===');
  console.log(`Open on the laptop connected to the TV:  ${match[0]}/stage${stageQuery}`);
  console.log('Phones scan the QR code it shows. If the page does not load at once,');
  console.log('wait a few seconds and refresh: a new address takes a moment to go live.');
  if (!process.argv.includes('--no-open')) void openWhenLive(`${match[0]}/stage${stageQuery}`);
  console.log('Press Ctrl+C to stop.\n');
}
tunnel.stdout.setEncoding('utf8').on('data', onOutput);
tunnel.stderr.setEncoding('utf8').on('data', onOutput);
tunnel.on('error', (err) => {
  console.error(`\nCould not start cloudflared: ${err.message}`);
  stop(1);
});
tunnel.on('exit', (code) => {
  if (stopping) return;
  console.error('\nThe tunnel stopped. Its output was:\n');
  console.error(output.trim());
  stop(code ?? 1);
});
