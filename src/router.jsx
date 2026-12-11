import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './modules/auth/Login'
import Register from './modules/auth/Register'
import AppShell from './layout/AppShell'
import { ProtectedRoute } from './guards/ProtectedRoute'
import { RoleGate } from './guards/RoleGate'
import SummerLayout from './modules/student/summer/SummerLayout'
import SchedulePage from './modules/student/schedules/SchedulePage'
import TeacherHome from './modules/teacher/TeacherHome'
import ProposalsList from './modules/teacher/proposals/ProposalsList'
import ProposalBuilder from './modules/teacher/proposals/ProposalBuilder'
import SuggestionsInbox from './modules/teacher/suggestions/SuggestionsInbox'
import ApprovalsQueue from './modules/approvals/ApprovalsQueue'
import ProposalReview from './modules/approvals/ProposalReview'
import RegularLayout from './modules/student/regular/RegularLayout'
import ChangeRequestsPage from './modules/student/regular/requests/ChangeRequestsPage'
import DebtsPage from './modules/student/regular/debts/DebtsPage'
import ExamsPage from './modules/student/exams/ExamsPage'
import NegritaPage from './modules/student/negrita/NegritaPage'
import AdminUsers from './modules/admin/AdminUsers'
import AdminPeriods from './modules/admin/AdminPeriods'
import AdminSummer from './modules/admin/AdminSummer'
import AdminRequests from './modules/admin/AdminRequests'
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
      <RoleGate allow={allow}>
        <AppShell>{children}</AppShell>
      </RoleGate>
    </ProtectedRoute>
  )
}

export default function Router() {
  return (
    <Routes>
      {/* ---------- Auth ---------- */}
      <Route path="/login"    element={<Login />} />
      <Route path="/registro" element={<Register />} />

      {/* ---------- Entrada: redirige según el rol ---------- */}
      <Route path="/" element={<ProtectedRoute><HomeRedirect /></ProtectedRoute>} />

      <Route path="/panel" element={<Page allow={['student','teacher','dept_head','director','dean','admin']}><Dashboard /></Page>} />

      {/* ---------- Estudiante ---------- */}
      {/* SummerLayout decide qué mostrar según el estado del periodo. */}
      <Route path="/verano" element={<Page allow={['student']}><SummerLayout /></Page>} />

      <Route path="/regular" element={<Page allow={['student']}><RegularLayout /></Page>}>
        <Route index              element={<Navigate to="horarios" replace />} />
        <Route path="horarios"    element={<SchedulePage />} />
        <Route path="solicitudes" element={<ChangeRequestsPage />} />
        <Route path="deudas"      element={<DebtsPage />} />
      </Route>

      <Route path="/examenes" element={<Page allow={['student']}><ExamsPage /></Page>} />
      <Route path="/negrita"  element={<Page allow={['student']}><NegritaPage /></Page>} />

      {/* ---------- Docente ---------- */}
      <Route path="/docente" element={<Page allow={['teacher']}><TeacherHome /></Page>}>
        <Route index              element={<Navigate to="solicitudes" replace />} />
        <Route path="solicitudes" element={<SuggestionsInbox />} />
        <Route path="horario"     element={<ProposalBuilder />} />
        <Route path="propuestas"  element={<ProposalsList />} />
      </Route>

      {/* ---------- Demanda de verano (solo lectura para docentes y autoridades) ---------- */}
      <Route path="/demanda-verano" element={<Page allow={['teacher','dept_head','director','dean']}><StaffSummerDemand /></Page>} />

      {/* ---------- Cadena de aprobación ---------- */}
      <Route path="/jefe/propuestas"         element={<Page allow={['dept_head']}><ApprovalsQueue /></Page>} />
      <Route path="/jefe/propuestas/:id"     element={<Page allow={['dept_head']}><ProposalReview /></Page>} />
      <Route path="/director/propuestas"     element={<Page allow={['director']}><ApprovalsQueue /></Page>} />
      <Route path="/director/propuestas/:id" element={<Page allow={['director']}><ProposalReview /></Page>} />
      <Route path="/decano/propuestas"       element={<Page allow={['dean']}><ApprovalsQueue /></Page>} />
      <Route path="/decano/propuestas/:id"   element={<Page allow={['dean']}><ProposalReview /></Page>} />

      {/* ---------- Administrador ---------- */}
      <Route path="/admin" element={<Navigate to="/admin/usuarios" replace />} />
      <Route path="/admin/usuarios"       element={<Page allow={['admin']}><AdminUsers /></Page>} />
      <Route path="/admin/periodos"       element={<Page allow={['admin']}><AdminPeriods /></Page>} />
      <Route path="/admin/verano"         element={<Page allow={['admin']}><AdminSummer /></Page>} />
      <Route path="/admin/solicitudes"    element={<Page allow={['admin']}><AdminRequests /></Page>} />
      <Route path="/admin/propuestas"     element={<Page allow={['admin']}><ApprovalsQueue /></Page>} />
      <Route path="/admin/propuestas/:id" element={<Page allow={['admin']}><ProposalReview /></Page>} />

      {/* ---------- Fallback ---------- */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
