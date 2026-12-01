import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { applyTheme, resolveInitialTheme } from './components/ui/app-shell'
import './index.css'

// Tema (claro/oscuro) antes del primer render, para no parpadear: lee la
// preferencia guardada en localStorage o `prefers-color-scheme`.
applyTheme(resolveInitialTheme())

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
