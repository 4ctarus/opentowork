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
    permissions: ['sidePanel', 'storage'],
    host_permissions: ['http://127.0.0.1/*', 'http://localhost/*'],
    action: { default_title: '__MSG_extName__' },
    content_security_policy: {
      // The panel shows text the model wrote, which a web page may have steered: it loads no remote image, and
      // connects only to the local opencode.
      extension_pages:
        "script-src 'self'; object-src 'self'; img-src 'self' data:; connect-src 'self' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*",
    },
  },
  vite: () => ({ plugins: [tailwindcss(), opencodePluginBuild()] }),
})
