import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './theme-tokens.css'
// Diimpor paling awal supaya event pasang aplikasi (beforeinstallprompt) tidak terlewat sebelum React siap.
import './services/installPrompt.js'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
