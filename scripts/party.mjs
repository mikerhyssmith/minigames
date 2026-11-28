// Home-network party: builds the clients, then serves them and the room server
// from `wrangler dev` bound to every network interface, and prints the address
// to open on the laptop that is connected to the TV.
//
//   npm run party                 port 8787 (override with PORT=9000 npm run party)
import { spawn, spawnSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';

const port = process.env.PORT ?? '8787';

const build = spawnSync('npm', ['run', 'build'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

const addresses = Object.values(networkInterfaces())
  .flat()
  .filter((i) => i && i.family === 'IPv4' && !i.internal)
  .map((i) => i.address);

console.log('\n=== Party time ===');
if (addresses.length === 0) console.log('No network address found: connect to your wifi first.');
for (const a of addresses) console.log(`Open on the laptop connected to the TV:  http://${a}:${port}/stage`);
console.log('(not localhost, or the QR code on the TV would point at localhost)\n');

const child = spawn('npx', ['wrangler', 'dev', '--ip', '0.0.0.0', '--port', port], { stdio: 'inherit' });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));
