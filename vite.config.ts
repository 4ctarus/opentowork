import { defineConfig } from 'vite-plus'
import { WxtVitest } from 'wxt/testing/vitest-plugin'

const ignored = ['**/node_modules/**', '**/.output/**', '**/.wxt/**', '.agents/**', '.claude/**']

// Vite+ runs lint, format and tests; WXT runs the dev server and the build from wxt.config.ts.
export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
  },
  fmt: {
    semi: false,
    singleQuote: true,
    sortImports: true,
    ignorePatterns: [...ignored, '**/*.d.ts', 'opencode/openapi.json', 'pnpm-lock.yaml'],
  },
  lint: {
    plugins: ['typescript', 'unicorn', 'oxc', 'react', 'jsx-a11y', 'vitest'],
    env: { browser: true },
    categories: { correctness: 'error' },
    ignorePatterns: [...ignored, '**/*.d.ts'],
  },
})
