import { defineConfig, mergeConfig } from 'vitest/config'

import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [
        {
          extends: true,
          test: {
            name: 'window',
            environment: 'jsdom',
            setupFiles: ['./src/test/setup.ts'],
            include: ['src/**/*.test.{ts,tsx}'],
            css: { include: [/\.css\?raw$/] },
          },
        },
        { test: { name: 'main', environment: 'node', include: ['electron/**/*.test.ts'] } },
      ],
    },
  }),
)
