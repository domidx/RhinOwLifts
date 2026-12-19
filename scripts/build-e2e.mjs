// Builds the app for the end-to-end tests into dist-e2e/, with a fake Google client ID so that the
// sign-in screens are present. The tests replace Google's script and Drive with stubs.
import { spawnSync } from 'node:child_process';

const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...env } });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run('npm', ['run', 'gen']);
run('npx', ['vite', 'build', '--outDir', 'dist-e2e', '--emptyOutDir'], { VITE_GOOGLE_CLIENT_ID: 'e2e-client' });
