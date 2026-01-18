import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import { useAppContext } from '../App'
import {
  LayoutGrid,
  UsersRound,
  Shuffle,
  Clock,
  Plus,
  Users
} from 'lucide-react'

export default function Home() {
  const { t } = useTranslation()
  const { selectedClassId, setSelectedClassId } = useAppContext()

  const classes = useLiveQuery(() => db.classes.toArray())
  const selectedClass = useLiveQuery(
    () => selectedClassId ? db.classes.get(selectedClassId) : undefined,
    [selectedClassId]
  )
  const studentCount = useLiveQuery(
    () => selectedClassId ? db.students.where('classId').equals(selectedClassId).count() : 0,
    [selectedClassId]
  )

  const modules = [
    {
      path: '/seating',
      icon: LayoutGrid,
      title: t('nav.seatingPlan'),
      description: 'Sitzpläne generieren mit verschiedenen Modi',
      color: 'bg-blue-500',
      requiresClass: true
    },
    {
      path: '/groups',
      icon: UsersRound,
      title: t('nav.groups'),
      description: 'Flexible Gruppenbildung',
      color: 'bg-green-500',
      requiresClass: true
    },
    {
      path: '/random',
      icon: Shuffle,
      title: t('nav.randomSelection'),
      description: 'Faire Zufallsauswahl mit Historie',
      color: 'bg-purple-500',
      requiresClass: true
    },
    {
      path: '/timer',
      icon: Clock,
      title: t('nav.timer'),
      description: 'Zeitstruktur im Unterricht',
      color: 'bg-orange-500',
      requiresClass: false
    }
  ]

  return (
    <div className="max-w-4xl mx-auto">
      {/* Welcome Section */}
      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          {t('home.welcome')}
        </h1>
        <p className="text-gray-600">
          {t('home.description')}
        </p>
      </div>

      {/* Class Selection or Create */}
      {!classes || classes.length === 0 ? (
        <div className="card text-center mb-8">
          <Users className="w-16 h-16 mx-auto text-gray-400 mb-4" />
          <p className="text-gray-600 mb-4">{t('home.noClasses')}</p>
          <Link to="/classes" className="btn btn-primary">
            <Plus className="w-5 h-5 mr-2" />
            {t('home.createFirst')}
          </Link>
        </div>
      ) : (
        <div className="card mb-8">
          <h2 className="text-lg font-semibold mb-4">{t('home.selectClass')}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {classes.map((cls) => (
              <button
                key={cls.id}
                onClick={() => setSelectedClassId(cls.id!)}
                className={`p-4 rounded-lg border-2 transition-all text-left ${
                  selectedClassId === cls.id
                    ? 'border-primary-500 bg-primary-50'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <p className="font-medium text-gray-900">{cls.name}</p>
                <p className="text-sm text-gray-500">{cls.schoolYear}</p>
              </button>
            ))}
            <Link
              to="/classes"
              className="p-4 rounded-lg border-2 border-dashed border-gray-300 hover:border-gray-400 flex items-center justify-center text-gray-500 hover:text-gray-700"
            >
              <Plus className="w-5 h-5 mr-2" />
              {t('classes.addClass')}
            </Link>
          </div>
        </div>
      )}

      {/* Selected Class Info */}
      {selectedClass && (
        <div className="card mb-8 bg-primary-50 border-primary-200">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-primary-900">{selectedClass.name}</h2>
              <p className="text-primary-700">{selectedClass.schoolYear}</p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-bold text-primary-600">{studentCount}</p>
              <p className="text-sm text-primary-700">{t('classes.students')}</p>
            </div>
          </div>
          <Link
            to={`/classes/${selectedClass.id}`}
            className="mt-4 inline-flex items-center text-sm text-primary-700 hover:text-primary-800"
          >
            {t('classes.editClass')} &rarr;
          </Link>
        </div>
      )}

      {/* Module Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {modules.map((module) => {
          const Icon = module.icon
          const isDisabled = module.requiresClass && !selectedClassId

          return (
            <Link
              key={module.path}
              to={isDisabled ? '#' : module.path}
              onClick={(e) => isDisabled && e.preventDefault()}
              className={`card flex items-start gap-4 transition-all ${
                isDisabled
                  ? 'opacity-50 cursor-not-allowed'
                  : 'hover:shadow-md hover:border-gray-300'
              }`}
            >
              <div className={`${module.color} p-3 rounded-xl text-white`}>
                <Icon className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">{module.title}</h3>
                <p className="text-sm text-gray-600">{module.description}</p>
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
