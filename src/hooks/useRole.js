import { useAuth } from './useAuth'

export function useRole() {
  const { role } = useAuth()
  return {
    role,
    isStudent:  role === 'student',
    isSecretary: role === 'secretary',
    isAdmin:    role === 'admin'
  }
}
