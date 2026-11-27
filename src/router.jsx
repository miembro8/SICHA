import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './modules/auth/Login'
import Register from './modules/auth/Register'
import AppShell from './layout/AppShell'
import { ProtectedRoute } from './guards/ProtectedRoute'
import { RoleGate } from './guards/RoleGate'
import { useRole } from './hooks/useRole'

 //import Merit from './modules/student/merit/Merit' //

import SummerLayout from './modules/student/summer/SummerLayout'

import SchedulePage from './modules/student/schedules/SchedulePage'

import TeacherHome from './modules/teacher/TeacherHome'
import ProposalsList from './modules/teacher/proposals/ProposalsList'
import ProposalBuilder from './modules/teacher/proposals/ProposalBuilder'
import SuggestionsInbox from './modules/teacher/suggestions/SuggestionsInbox'

import ApprovalsQueue from './modules/approvals/ApprovalsQueue'
import ProposalReview from './modules/approvals/ProposalReview'

import RegularLayout from './modules/student/regular/RegularLayout'
import RegularPreenrollment from './modules/student/regular/preenrollment/RegularPreenrollment'
import DebtsPage from './modules/student/regular/debts/DebtsPage'

import ExamsPage from './modules/student/exams/ExamsPage'
import NegritaPage from './modules/student/negrita/NegritaPage'

function Home() {
  const { role } = useRole()
  return (
    <AppShell>
      <div className="home-flyer">
        <img
          src="/flyer-inicio.png.jpeg"
          alt="Información de bienvenida"
          className="home-flyer__img"
        />
      </div>
    </AppShell>
  )
}

export default function Router() {
  return (
    <Routes>
      {/* ---------- Auth ---------- */}
      <Route path="/login"    element={<Login />} />
      <Route path="/registro" element={<Register />} />

      {/* ---------- Home ---------- */}
      <Route
        path="/"
        element={<ProtectedRoute><Home /></ProtectedRoute>}
      />

      {/* ---------- Estudiante: Orden de mérito ---------- */}
      {/*
      <Route
        path="/merito"
        element={
          <ProtectedRoute>
            <RoleGate allow={['student']}>
              <AppShell><Merit /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />
      */}

      
      {/* ---------- Estudiante: Ciclo verano ---------- */}
      {/* El SummerLayout decide qué componente mostrar según current_state. */}
      <Route
        path="/verano"
        element={
          <ProtectedRoute>
            <RoleGate allow={['student']}>
              <AppShell><SummerLayout /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />

      {/* ---------- Estudiante: Ciclo regular ---------- */}
      <Route
        path="/regular"
        element={
          <ProtectedRoute>
            <RoleGate allow={['student']}>
              <AppShell><RegularLayout /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      >
        <Route index              element={<Navigate to="horarios" replace />} />
        <Route path="horarios"     element={<SchedulePage />} />
        <Route path="prematricula" element={<RegularPreenrollment />} />
        <Route path="deudas"       element={<DebtsPage />} />
      </Route>

      {/* ---------- Estudiante: Banco de exámenes ---------- */}
      <Route
        path="/examenes"
        element={
          <ProtectedRoute>
            <RoleGate allow={['student']}>
              <AppShell><ExamsPage /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />

      {/* ---------- Estudiante: Negrita ---------- */}
      <Route
        path="/negrita"
        element={
          <ProtectedRoute>
            <RoleGate allow={['student']}>
              <AppShell><NegritaPage /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />

      {/* ---------- Docente ---------- */}
      <Route
        path="/docente"
        element={
          <ProtectedRoute>
            <RoleGate allow={['teacher']}>
              <AppShell><TeacherHome /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      >
        <Route index             element={<Navigate to="solicitudes" replace />} />
        <Route path="solicitudes" element={<SuggestionsInbox />} />
        <Route path="horario"     element={<ProposalBuilder />} />
        <Route path="propuestas"  element={<ProposalsList />} />
      </Route>

      {/* ---------- Jefe de departamento ---------- */}
      <Route
        path="/jefe/propuestas"
        element={
          <ProtectedRoute>
            <RoleGate allow={['dept_head']}>
              <AppShell><ApprovalsQueue /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />
      <Route
        path="/jefe/propuestas/:id"
        element={
          <ProtectedRoute>
            <RoleGate allow={['dept_head']}>
              <AppShell><ProposalReview /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />

      {/* ---------- Director de escuela ---------- */}
      <Route
        path="/director/propuestas"
        element={
          <ProtectedRoute>
            <RoleGate allow={['director']}>
              <AppShell><ApprovalsQueue /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />
      <Route
        path="/director/propuestas/:id"
        element={
          <ProtectedRoute>
            <RoleGate allow={['director']}>
              <AppShell><ProposalReview /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />

      {/* ---------- Decano ---------- */}
      <Route
        path="/decano/propuestas"
        element={
          <ProtectedRoute>
            <RoleGate allow={['dean']}>
              <AppShell><ApprovalsQueue /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />
      <Route
        path="/decano/propuestas/:id"
        element={
          <ProtectedRoute>
            <RoleGate allow={['dean']}>
              <AppShell><ProposalReview /></AppShell>
            </RoleGate>
          </ProtectedRoute>
        }
      />

      {/* ---------- Fallback ---------- */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
