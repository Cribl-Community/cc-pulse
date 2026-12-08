import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@capra/theme/base.css'
import '@capra/core/styles.css'
import '@capra/icons/styles.css'
import App from './App'
import './App.css'
import { installThemeBridge } from './host-theme'
import { installClientErrorCapture } from './lib/clientErrors'

installThemeBridge()
// Spec 061 D3: window.onerror and unhandled rejections go to the in-memory client error buffer (diagnostics bundle).
installClientErrorCapture()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
