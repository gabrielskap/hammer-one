import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter'
import { App } from './app/App'
import './styles.css'
import './ui/design-system.css'

const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <HashRouter><App /></HashRouter>
    </QueryClientProvider>
  </StrictMode>,
)
