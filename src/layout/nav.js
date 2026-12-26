import { NEGRITA_AVATAR } from '../config/season'

// Menú por rol. Cada grupo tiene un título y sus enlaces.
export const NAV = {
  student: [
    { title: 'General', items: [
      { to: '/panel', label: 'Panel', icon: 'home' }
    ]},
    { title: 'Ciclos', items: [
      { to: '/verano',              label: 'Ciclo de verano',  icon: 'summer' },
      { to: '/regular/horarios',    label: 'Ciclo regular',    icon: 'calendar' },
      { to: '/regular/solicitudes', label: 'Mis pedidos de cambio', icon: 'swap' }
    ]},
    { title: 'Recursos', items: [
      { to: '/negrita', label: 'Negrita', img: NEGRITA_AVATAR }
    ]}
  ],
  secretary: [
    { title: 'General', items: [
      { to: '/panel', label: 'Panel', icon: 'home' }
    ]},
    { title: 'Secretaría', items: [
      { to: '/secretaria/horarios', label: 'Armar horarios',    icon: 'edit' },
      { to: '/secretaria/pedidos',  label: 'Pedidos de cambio', icon: 'inbox' },
      { to: '/demanda-verano',      label: 'Demanda de verano', icon: 'chart' }
    ]}
  ],
  admin: [
    { title: 'General', items: [
      { to: '/panel', label: 'Panel', icon: 'home' }
    ]},
    { title: 'Administración', items: [
      { to: '/admin/usuarios',    label: 'Usuarios y roles',        icon: 'users' },
      { to: '/admin/periodos',    label: 'Periodos y publicación',  icon: 'layers' },
      { to: '/admin/verano',      label: 'Verano: demanda',         icon: 'chart' },
      { to: '/secretaria/horarios', label: 'Armar horarios',        icon: 'edit' },
      { to: '/admin/propuestas',  label: 'Horarios enviados',       icon: 'check' },
      { to: '/secretaria/pedidos', label: 'Pedidos de cambio',      icon: 'swap' },
      { to: '/admin/historial',   label: 'Historial de cambios',    icon: 'clock' }
    ]}
  ]
}

// Primera pantalla de cada rol (reemplaza la antigua página "Inicio").
export const HOME_BY_ROLE = {
  student: '/panel', secretary: '/panel', admin: '/panel'
}

// Título de la página actual para la barra superior
export function pageTitle(pathname, role) {
  for (const group of NAV[role] ?? []) {
    for (const it of group.items) {
      if (pathname === it.to || pathname.startsWith(it.to + '/')) return it.label
    }
  }
  if (pathname.startsWith('/regular')) return 'Ciclo regular'
  return 'SICHA'
}
