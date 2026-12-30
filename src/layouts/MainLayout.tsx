import { useEffect, useRef, useState } from 'react'
import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import CollectionAlertsBell from '@/components/CollectionAlertsBell'
import EquiposNotificationsBell from '@/components/EquiposNotificationsBell'
import {
  LayoutDashboard,
  Building2,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronRight,
  PackageOpen,
  CreditCard,
  Receipt,
  FileCheck,
  Users,
  MoreVertical,
  User,
  GitBranch,
  FileStack,
  Activity,
  ShieldCheck,
  Boxes,
  Download,
  Megaphone,
  CalendarClock,
  ClipboardCheck,
  BarChart3,
  Globe,
} from 'lucide-react'

// Cada item declara el permiso que lo habilita (Fase 9 §4) — el sidebar se filtra con
// hasPermission() antes de renderizar, nunca con `role === 'admin'` hardcodeado. El único bypass
// especial es el de superadmin real, ya resuelto dentro de hasPermission() (ver
// src/lib/permissions.ts) — ningún item de este array necesita saberlo.
const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
  { to: '/tenants', label: 'Empresas', icon: Building2, permission: 'empresas.view' },
  { to: '/vencimientos', label: 'Vencimientos', icon: CalendarClock, permission: 'empresas.view' },
  { to: '/altas', label: 'Altas', icon: ClipboardCheck, permission: ['prospectos.view', 'empresas.view'] },
  { to: '/reportes', label: 'Reportes', icon: BarChart3, permission: 'empresas.view' },
  { to: '/fleet-migrations', label: 'Migraciones', icon: GitBranch, permission: 'migraciones.view' },
  { to: '/fiscal', label: 'Documentos fiscales', icon: FileStack, permission: 'fiscal.view' },
  { to: '/fiscal-operations', label: 'Operaciones fiscales', icon: Activity, permission: 'fiscal.view' },
  { to: '/empresas-facturador', label: 'Facturador', icon: FileCheck, permission: 'facturador.view' },
  { to: '/plans', label: 'Planes', icon: PackageOpen, permission: 'planes.view' },
  { to: '/subscriptions', label: 'Suscripciones', icon: CreditCard, permission: 'suscripciones.view' },
  { to: '/payments', label: 'Pagos', icon: Receipt, permission: 'pagos.view' },
  { to: '/saas-billing', label: 'Cobros SaaS', icon: CreditCard, permission: 'ajustes.view' },
  { to: '/document-packages', label: 'Paquetes docs', icon: FileCheck, permission: 'documentos.view' },
  { to: '/equipos', label: 'Equipos', icon: Boxes, permission: 'equipos.view' },
  { to: '/web-catalog', label: 'Catálogo web', icon: Globe, permission: 'catalogo_web.view' },
  { to: '/announcements', label: 'Avisos globales', icon: Megaphone, permission: 'announcements.view' },
  { to: '/app-releases', label: 'Versiones de apps', icon: Download, permission: 'app_releases.view' },
  { to: '/users', label: 'Usuarios', icon: Users, permission: 'usuarios_central.view' },
  { to: '/roles', label: 'Roles', icon: ShieldCheck, permission: 'roles.view' },
  { to: '/settings', label: 'Configuración', icon: Settings, permission: 'ajustes.view' },
]

export default function MainLayout() {
  const { user, logout, hasPermission } = useAuth()
  const navigate = useNavigate()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const userMenuRef = useRef<HTMLDivElement | null>(null)

  const visibleNavItems = navItems.filter((item) => [item.permission].flat().some((p) => hasPermission(p)))

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  useEffect(() => {
    const handleClickOutside = (ev: MouseEvent) => {
      const el = userMenuRef.current
      if (!el) return
      if (ev.target instanceof Node && !el.contains(ev.target)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div className="flex h-screen overflow-hidden bg-slate-100">
      {/* Sidebar overlay mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-64 flex flex-col transform transition-transform duration-300 lg:translate-x-0 lg:static lg:inset-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ background: 'var(--sa-sidebar-bg, #0f172a)' }}
      >
        {/* Logo */}
        <div className="flex items-center justify-between h-16 px-6 border-b border-slate-700/50">
          <span className="text-xl font-bold text-white tracking-tight">
            Tukifac <span className="text-blue-400 text-sm font-normal">Admin</span>
          </span>
          <button
            className="lg:hidden text-slate-400 hover:text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleNavItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:bg-slate-700/50 hover:text-white'
                }`
              }
            >
              <Icon size={18} />
              {label}
              {<ChevronRight size={14} className="ml-auto opacity-40" />}
            </NavLink>
          ))}
        </nav>

      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top navbar */}
        <header className="h-16 bg-white border-b border-slate-200 flex items-center px-6 gap-4 flex-shrink-0">
          <button
            className="lg:hidden text-slate-500 hover:text-slate-700"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={22} />
          </button>
          <div className="flex-1" />
          {hasPermission('equipos.view') && <EquiposNotificationsBell />}
          <CollectionAlertsBell />

          {/* Cuenta: vive en el header, no al pie del sidebar, para que quede al alcance
              aunque el menú lateral esté cerrado en pantallas chicas. */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen(v => !v)}
              aria-expanded={userMenuOpen}
              className="flex items-center gap-2 rounded-lg py-1.5 pl-1.5 pr-2 hover:bg-slate-100 transition-colors"
            >
              <span className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                {user?.email?.charAt(0).toUpperCase()}
              </span>
              <span className="hidden sm:flex flex-col items-start min-w-0 leading-tight">
                <span className="text-sm font-medium text-slate-700 truncate max-w-[180px]">
                  {user?.email}
                </span>
                <span className="text-xs text-slate-400 capitalize">{user?.role}</span>
              </span>
              <MoreVertical size={16} className="text-slate-400 flex-shrink-0" />
            </button>

            {userMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-48 bg-white rounded-lg shadow-lg border border-slate-200 overflow-hidden z-50">
                <div className="px-3 py-2 border-b border-slate-100 sm:hidden">
                  <p className="text-sm font-medium text-slate-700 truncate">{user?.email}</p>
                  <p className="text-xs text-slate-400 capitalize">{user?.role}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false)
                    navigate('/profile')
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  <User size={16} className="text-slate-500" />
                  Perfil
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false)
                    handleLogout()
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                >
                  <LogOut size={16} className="text-red-500" />
                  Cerrar sesión
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-6">
          <div className="page-fade">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
