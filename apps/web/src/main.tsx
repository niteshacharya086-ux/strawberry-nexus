import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app'
import { WorkspaceProvider } from './lib/workspace'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Root element is missing')
createRoot(root).render(<StrictMode><WorkspaceProvider><App /></WorkspaceProvider></StrictMode>)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {
      // The workspace remains usable online if offline installation fails.
    })
  })
}
