import { execFileSync } from 'node:child_process';

export function purgeE2ETickets(): void {
  execFileSync(process.execPath, ['api/scripts/purge-e2e.mjs'], {
    cwd: process.cwd(),
    stdio: 'inherit',
  });
}
