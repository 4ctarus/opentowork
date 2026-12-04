import { fileURLToPath } from 'node:url'

import { build, type Plugin } from 'vite'

export const OPENCODE_PLUGIN_MODULE = 'virtual:opencode-plugin'
const RESOLVED_ID = `\0${OPENCODE_PLUGIN_MODULE}`
const ENTRY = fileURLToPath(new URL('../src/opencode-plugin/index.ts', import.meta.url))

const HEADER = `// The opentowork display tools for opencode. The opentowork extension writes this file and replaces it when it
// changes: do not edit it. Source: https://github.com/4ctarus/opentowork/tree/main/src/opencode-plugin
`

/**
 * Bundles `src/opencode-plugin` with its dependencies into one ES module, and offers its code to the panel as the
 * default export of `virtual:opencode-plugin`.
 */
export function opencodePluginBuild(): Plugin {
  return {
    name: 'opentowork:opencode-plugin',
    resolveId(source) {
      return source === OPENCODE_PLUGIN_MODULE ? RESOLVED_ID : undefined
    },
    async load(id) {
      if (id !== RESOLVED_ID) return
      const result = await build({
        configFile: false,
        logLevel: 'warn',
        build: {
          write: false,
          copyPublicDir: false,
          minify: true,
          target: 'esnext',
          lib: { entry: ENTRY, formats: ['es'], fileName: 'opentowork' },
        },
      })
      const outputs = Array.isArray(result) ? result : [result]
      const entry = outputs
        .flatMap((output) => ('output' in output ? output.output : []))
        .find((file) => file.type === 'chunk' && file.isEntry)
      if (entry?.type !== 'chunk')
        throw new Error('The opencode plugin build produced no entry chunk.')
      for (const module of entry.moduleIds) {
        if (!module.includes('/node_modules/')) this.addWatchFile(module)
      }
      return `export default ${JSON.stringify(HEADER + entry.code)}`
    },
  }
}
