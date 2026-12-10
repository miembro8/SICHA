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
      { to: '/regular/solicitudes', label: 'Pedir cambio de horario', icon: 'swap' },
      { to: '/regular/deudas',      label: 'Mis deudas',       icon: 'wallet' }
    ]},
    { title: 'Recursos', items: [
      { to: '/examenes', label: 'Banco de exámenes', icon: 'file' },
      { to: '/negrita',  label: 'Negrita',           img: NEGRITA_AVATAR }
    ]}
  ],
  teacher: [
    { title: 'General', items: [
      { to: '/panel', label: 'Panel', icon: 'home' }
    ]},
    { title: 'Docente', items: [
      { to: '/docente/solicitudes', label: 'Solicitudes',  icon: 'inbox' },
      { to: '/docente/horario',     label: 'Mi propuesta', icon: 'edit' },
      { to: '/docente/propuestas',  label: 'Historial',    icon: 'clock' },
      { to: '/demanda-verano', label: 'Demanda de verano', icon: 'chart' }
    ]}
  ],
  dept_head: [
    { title: 'General', items: [
      { to: '/panel', label: 'Panel', icon: 'home' }
    ]},
    { title: 'Jefatura', items: [
      { to: '/jefe/propuestas', label: 'Propuestas pendientes', icon: 'check' },
      { to: '/demanda-verano', label: 'Demanda de verano', icon: 'chart' }
    ]}
  ],
  director: [
    { title: 'General', items: [
      { to: '/panel', label: 'Panel', icon: 'home' }
    ]},
    { title: 'Dirección', items: [
      { to: '/director/propuestas', label: 'Propuestas pendientes', icon: 'check' },
      { to: '/demanda-verano', label: 'Demanda de verano', icon: 'chart' }
    ]}
  ],
  dean: [
    { title: 'General', items: [
      { to: '/panel', label: 'Panel', icon: 'home' }
    ]},
    { title: 'Decanato', items: [
      { to: '/decano/propuestas', label: 'Aprobación final', icon: 'check' },
      { to: '/demanda-verano', label: 'Demanda de verano', icon: 'chart' }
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
      { to: '/admin/propuestas',  label: 'Propuestas de horario',   icon: 'check' },
      { to: '/admin/solicitudes', label: 'Solicitudes de cambio',   icon: 'swap' }
    ]}
  ]
}

// Primera pantalla de cada rol (reemplaza la antigua página "Inicio").
export const HOME_BY_ROLE = {
  student: '/panel', teacher: '/panel', dept_head: '/panel',
  director: '/panel', dean: '/panel', admin: '/panel'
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
