import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./tests/global-setup.ts'],
    setupFiles: ['./tests/setup.ts'],
    // Test dosyaları sırayla çalışır: tek test veritabanını paylaşırlar.
    fileParallelism: false,
  },
});
