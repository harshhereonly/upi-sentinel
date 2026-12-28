import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ServerStatusProvider } from './context/ServerStatusContext'
import { AuthProvider } from './context/AuthContext'
import { SocketProvider } from './context/SocketContext'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ServerStatusProvider><AuthProvider>
        <SocketProvider>
          <App />
        </SocketProvider>
      </AuthProvider></ServerStatusProvider>
    </BrowserRouter>
  </StrictMode>,
)
