import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { MaintenanceProvider } from './context/MaintenanceContext'
import Router from './router'

export default function App() {
  return (
    <BrowserRouter>
      <div style={{ position: 'fixed', bottom: 0, left: 0, zIndex: 9999, background: '#b45309', color: '#fff', padding: '4px 12px', fontSize: 12, fontWeight: 600, borderTopRightRadius: 8, pointerEvents: 'none' }}>
        SICHA de prueba · datos ficticios
      </div>
      <AuthProvider>
        <MaintenanceProvider>
          <Router />
        </MaintenanceProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
