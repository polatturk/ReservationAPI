import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/**
 * Global setup: test veritabanına migration'ları uygular.
 * Testler TEST_DATABASE_URL (yoksa rezerv_test) üzerinde çalışır; uygulama
 * veritabanına (rezerv) dokunulmaz.
 */
export default function globalSetup(): void {
  const url =
    process.env.TEST_DATABASE_URL ??
    'postgresql://rezerv:rezerv@localhost:5432/rezerv_test?schema=public';
  execSync('npx prisma migrate deploy', {
    cwd: projectRoot,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
}
