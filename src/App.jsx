import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { MaintenanceProvider } from './context/MaintenanceContext'
import Router from './router'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <MaintenanceProvider>
          <Router />
        </MaintenanceProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
