import '@/assets/styles.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { followTheme } from '@/lib/theme'

import { App } from './App'

document.documentElement.lang = browser.i18n.getUILanguage()
followTheme(document.documentElement)

const queryClient = new QueryClient({
  // Errors from the local service are shown with a Retry button rather than retried in the background.
  defaultOptions: { queries: { retry: false } },
})

const root = document.getElementById('root')
if (!root) throw new Error('The side panel page has no #root element.')

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
