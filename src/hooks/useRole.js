import { useAuth } from './useAuth'

export function useRole() {
  const { role } = useAuth()
  return {
    role,
    isStudent:  role === 'student',
    isTeacher:  role === 'teacher',
    isDeptHead: role === 'dept_head',
    isDirector: role === 'director',
    isDean:     role === 'dean',
    isAdmin:    role === 'admin'
  }
}
