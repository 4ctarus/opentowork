import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'wxt'

import { opencodePluginBuild } from './build/opencode-plugin'

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react', '@wxt-dev/i18n/module'],
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    // `activeTab` and `scripting` read the posting in the tab; sites are asked for when needed, all at once if the user
    // chooses to (`ALL_SITES` in src/lib/posting/tab.ts).
    permissions: ['sidePanel', 'storage', 'activeTab', 'scripting'],
    host_permissions: ['http://127.0.0.1/*', 'http://localhost/*'],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    action: { default_title: '__MSG_extName__' },
    content_security_policy: {
      // The panel shows text the model wrote, which a web page may have steered: it loads no remote image, and
      // connects only to the local opencode. 'wasm-unsafe-eval' compiles the layout engine of the CV's PDF
      // (react-pdf's yoga), WebAssembly the extension ships: it allows no JavaScript eval.
      extension_pages:
        "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; img-src 'self' data:; connect-src 'self' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*",
    },
  },
  vite: () => ({ plugins: [tailwindcss(), opencodePluginBuild()] }),
})
