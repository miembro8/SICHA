import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import TopBar from './TopBar'
import Credit from '../components/Credit'
import SeasonEffects from '../components/SeasonEffects'
import NegritaFab from '../components/NegritaFab'
import MaintenanceBar from '../modules/maintenance/MaintenanceBar'
import './AppShell.css'

export default function AppShell({ children }) {
  const [isSidebarOpen, setSidebarOpen] = useState(false)
  const location = useLocation()

  // Cerrar el sidebar al cambiar de ruta (importante en móvil)
  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  // Bloquear scroll del body cuando el drawer está abierto en móvil
  useEffect(() => {
    if (isSidebarOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => { document.body.style.overflow = '' }
  }, [isSidebarOpen])

  return (
    <div className={`shell ${isSidebarOpen ? 'is-sidebar-open' : ''}`}>
      <SeasonEffects />
      <NegritaFab />
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {isSidebarOpen && (
        <div
          className="shell__overlay"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="shell__main">
        <MaintenanceBar />
        <TopBar onMenuClick={() => setSidebarOpen(o => !o)} />
        <main className="shell__content">
          <div className="shell__page">{children}</div>
          <Credit className="shell__credit" />
        </main>
      </div>
    </div>
  )
}
