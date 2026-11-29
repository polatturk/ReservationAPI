// Vitest setup: config.ts import edilmeden ÖNCE env değişkenleri set edilmeli.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://rezerv:rezerv@localhost:5432/rezerv_test?schema=public';
process.env.JWT_SECRET =
  process.env.JWT_SECRET ??
  'test-secret-that-is-at-least-32-characters-long';
