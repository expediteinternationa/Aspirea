import { execSync, spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

execSync(`${npmCmd} run cms:db:migrate:local`, { stdio: 'inherit', shell: true });

const web = spawn(`${npmCmd} run dev:web`, { stdio: 'inherit', shell: true });
const worker = spawn(`${npmCmd} run cms:dev`, { stdio: 'inherit', shell: true });

function stop() {
  if (isWin) {
    if (web.pid) execSync(`taskkill /PID ${web.pid} /T /F`, { stdio: 'ignore' });
    if (worker.pid) execSync(`taskkill /PID ${worker.pid} /T /F`, { stdio: 'ignore' });
  } else {
    web.kill('SIGTERM');
    worker.kill('SIGTERM');
  }
}

process.on('SIGINT', () => {
  stop();
  process.exit(0);
});
process.on('SIGTERM', () => {
  stop();
  process.exit(0);
});
