import { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { useAppContext } from '../App'
import {
  Home,
  Users,
  LayoutGrid,
  UsersRound,
  Shuffle,
  Clock,
  Settings,
  ChevronDown
} from 'lucide-react'
import clsx from 'clsx'

interface LayoutProps {
  children: ReactNode
}

export default function Layout({ children }: LayoutProps) {
  const { t } = useTranslation()
  const location = useLocation()
  const { selectedClassId, setSelectedClassId } = useAppContext()

  const classes = useLiveQuery(() => db.classes.toArray())
  const selectedClass = useLiveQuery(
    () => selectedClassId ? db.classes.get(selectedClassId) : undefined,
    [selectedClassId]
  )

  const navItems = [
    { path: '/', icon: Home, label: t('nav.home') },
    { path: '/classes', icon: Users, label: t('nav.classes') },
    { path: '/seating', icon: LayoutGrid, label: t('nav.seatingPlan'), requiresClass: true },
    { path: '/groups', icon: UsersRound, label: t('nav.groups'), requiresClass: true },
    { path: '/random', icon: Shuffle, label: t('nav.randomSelection'), requiresClass: true },
    { path: '/timer', icon: Clock, label: t('nav.timer') },
    { path: '/settings', icon: Settings, label: t('nav.settings') }
  ]

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-2">
              <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-lg">K</span>
              </div>
              <span className="font-semibold text-xl text-gray-900">
                {t('app.title')}
              </span>
            </Link>

            {/* Class Selector */}
            {classes && classes.length > 0 && (
              <div className="relative">
                <select
                  value={selectedClassId || ''}
                  onChange={(e) => setSelectedClassId(e.target.value ? parseInt(e.target.value, 10) : null)}
                  className="appearance-none bg-gray-100 border border-gray-300 rounded-lg pl-4 pr-10 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-primary-500 cursor-pointer"
                >
                  <option value="">{t('home.selectClass')}</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main content */}
      <div className="flex-1 flex">
        {/* Sidebar Navigation */}
        <nav className="hidden md:flex flex-col w-64 bg-white border-r border-gray-200 p-4">
          <div className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = location.pathname === item.path
              const isDisabled = item.requiresClass && !selectedClassId

              return (
                <Link
                  key={item.path}
                  to={isDisabled ? '#' : item.path}
                  className={clsx(
                    'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-primary-50 text-primary-700'
                      : isDisabled
                      ? 'text-gray-400 cursor-not-allowed'
                      : 'text-gray-700 hover:bg-gray-100'
                  )}
                  onClick={(e) => isDisabled && e.preventDefault()}
                >
                  <Icon className="w-5 h-5" />
                  {item.label}
                </Link>
              )
            })}
          </div>

          {/* Selected Class Info */}
          {selectedClass && (
            <div className="mt-auto pt-4 border-t border-gray-200">
              <div className="px-3 py-2 bg-primary-50 rounded-lg">
                <p className="text-xs text-primary-600 font-medium">
                  {t('home.selectClass')}
                </p>
                <p className="text-sm font-semibold text-primary-900">
                  {selectedClass.name}
                </p>
                <p className="text-xs text-primary-600">
                  {selectedClass.schoolYear}
                </p>
              </div>
            </div>
          )}
        </nav>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-50">
        <div className="flex justify-around">
          {navItems.slice(0, 5).map((item) => {
            const Icon = item.icon
            const isActive = location.pathname === item.path
            const isDisabled = item.requiresClass && !selectedClassId

            return (
              <Link
                key={item.path}
                to={isDisabled ? '#' : item.path}
                className={clsx(
                  'flex flex-col items-center py-2 px-3 text-xs',
                  isActive
                    ? 'text-primary-600'
                    : isDisabled
                    ? 'text-gray-300'
                    : 'text-gray-600'
                )}
                onClick={(e) => isDisabled && e.preventDefault()}
              >
                <Icon className="w-6 h-6" />
                <span className="mt-1 truncate max-w-[60px]">{item.label}</span>
              </Link>
            )
          })}
        </div>
      </nav>

      {/* Mobile bottom padding */}
      <div className="h-20 md:hidden" />
    </div>
  )
}
