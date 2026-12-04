import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'wxt'

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react', '@wxt-dev/i18n/module'],
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    // Only what the skeleton uses; decision 0001 lists the permissions later milestones add.
    permissions: ['sidePanel', 'storage'],
    // opencode's local service. Extension pages are not bound by CORS for these hosts.
    host_permissions: ['http://127.0.0.1/*', 'http://localhost/*'],
    action: { default_title: '__MSG_extName__' },
  },
  vite: () => ({ plugins: [tailwindcss()] }),
})
