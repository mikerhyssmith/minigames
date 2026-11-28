// Runs `wrangler dev` honouring API_PORT (default 8787) and INSPECTOR_PORT.
import { spawn } from 'node:child_process';

const port = process.env.API_PORT ?? '8787';
const args = ['wrangler', 'dev', '--port', port];
if (process.env.INSPECTOR_PORT) args.push('--inspector-port', process.env.INSPECTOR_PORT);

const child = spawn('npx', args, { stdio: 'inherit' });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));
