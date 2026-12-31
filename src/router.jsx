import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './modules/auth/Login'
import Privacy from './modules/legal/Privacy'
import Terms from './modules/legal/Terms'
import AppShell from './layout/AppShell'
import { ProtectedRoute } from './guards/ProtectedRoute'
import { MaintenanceGate } from './guards/MaintenanceGate'
import { RoleGate } from './guards/RoleGate'
import SummerLayout from './modules/student/summer/SummerLayout'
import SchedulePage from './modules/student/schedules/SchedulePage'
import ScheduleBoard from './modules/secretary/schedules/ScheduleBoard'
import ScheduleBuilder from './modules/secretary/schedules/ScheduleBuilder'
import RequestsInbox from './modules/secretary/requests/RequestsInbox'
import ApprovalsQueue from './modules/approvals/ApprovalsQueue'
import ProposalReview from './modules/approvals/ProposalReview'
import RegularLayout from './modules/student/regular/RegularLayout'
import ChangeRequestsPage from './modules/student/regular/requests/ChangeRequestsPage'
import NegritaPage from './modules/student/negrita/NegritaPage'
import MyDataPage from './modules/student/data/MyDataPage'
import AdminUsers from './modules/admin/AdminUsers'
import AdminPeriods from './modules/admin/AdminPeriods'
import AdminSummer from './modules/admin/AdminSummer'
import AdminHistory from './modules/admin/AdminHistory'
import { useRole } from './hooks/useRole'
import Dashboard from './modules/dashboard/Dashboard'
import StaffSummerDemand from './modules/staff/StaffSummerDemand'
import { HOME_BY_ROLE } from './layout/nav'

/* Ya no hay página "Inicio": cada rol entra directo a su primera pantalla. */
function HomeRedirect() {
  const { role } = useRole()
  return <Navigate to={HOME_BY_ROLE[role] ?? '/login'} replace />
}

/* Página protegida por sesión y rol, dentro del marco de la app */
function Page({ allow, children }) {
  return (
    <ProtectedRoute>
      <MaintenanceGate>
        <RoleGate allow={allow}>
          <AppShell>{children}</AppShell>
        </RoleGate>
      </MaintenanceGate>
    </ProtectedRoute>
  )
}

export default function Router() {
  return (
    <Routes>
      {/* ---------- Auth ---------- */}
      <Route path="/login"    element={<Login />} />

      {/* ---------- Públicas ---------- */}
      <Route path="/privacidad"  element={<Privacy />} />
      <Route path="/condiciones" element={<Terms />} />

      {/* ---------- Entrada: redirige según el rol ---------- */}
      <Route path="/" element={<ProtectedRoute><HomeRedirect /></ProtectedRoute>} />

      <Route path="/panel" element={<Page allow={['student','secretary','admin']}><Dashboard /></Page>} />

      {/* ---------- Estudiante ---------- */}
      {/* SummerLayout decide qué mostrar según el estado del periodo. */}
      <Route path="/verano" element={<Page allow={['student']}><SummerLayout /></Page>} />

      <Route path="/regular" element={<Page allow={['student']}><RegularLayout /></Page>}>
        <Route index              element={<Navigate to="horarios" replace />} />
        <Route path="horarios"    element={<SchedulePage />} />
        <Route path="solicitudes" element={<ChangeRequestsPage />} />
      </Route>

      <Route path="/mis-datos" element={<Page allow={['student']}><MyDataPage /></Page>} />
      <Route path="/negrita" element={<Page allow={['student']}><NegritaPage /></Page>} />

      {/* ---------- Secretaría (el administrador solo entra a los pedidos) ---------- */}
      <Route path="/secretaria" element={<Navigate to="/secretaria/horarios" replace />} />
      <Route path="/secretaria/horarios"          element={<Page allow={['secretary']}><ScheduleBoard /></Page>} />
      <Route path="/secretaria/horarios/:docente" element={<Page allow={['secretary']}><ScheduleBuilder /></Page>} />
      <Route path="/secretaria/pedidos"           element={<Page allow={['secretary','admin']}><RequestsInbox /></Page>} />
      <Route path="/demanda-verano" element={<Page allow={['secretary']}><StaffSummerDemand /></Page>} />

      {/* ---------- Administrador ---------- */}
      <Route path="/admin" element={<Navigate to="/admin/usuarios" replace />} />
      <Route path="/admin/usuarios"       element={<Page allow={['admin']}><AdminUsers /></Page>} />
      <Route path="/admin/periodos"       element={<Page allow={['admin']}><AdminPeriods /></Page>} />
      <Route path="/admin/verano"         element={<Page allow={['admin']}><AdminSummer /></Page>} />
      <Route path="/admin/propuestas"     element={<Page allow={['admin']}><ApprovalsQueue /></Page>} />
      <Route path="/admin/propuestas/:id" element={<Page allow={['admin']}><ProposalReview /></Page>} />
      <Route path="/admin/historial"      element={<Page allow={['admin']}><AdminHistory /></Page>} />

      {/* ---------- Fallback ---------- */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
