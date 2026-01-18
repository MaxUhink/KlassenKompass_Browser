import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, deleteAllData, deleteClassWithData } from '../db'
import {
  Globe,
  Trash2,
  Shield,
  Info,
  AlertTriangle,
  Check
} from 'lucide-react'
import Modal from '../components/Modal'

const languages = [
  { code: 'de', name: 'Deutsch', flag: 'DE' },
  { code: 'en', name: 'English', flag: 'EN' },
  { code: 'fr', name: 'Français', flag: 'FR' },
  { code: 'es', name: 'Español', flag: 'ES' }
]

export default function Settings() {
  const { t, i18n } = useTranslation()
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false)
  const [showDeleteClassModal, setShowDeleteClassModal] = useState(false)
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [showSuccess, setShowSuccess] = useState(false)

  const classes = useLiveQuery(() => db.classes.toArray())

  const handleLanguageChange = (langCode: string) => {
    i18n.changeLanguage(langCode)
  }

  const handleDeleteAllData = async () => {
    if (deleteConfirmText !== 'DELETE') return

    await deleteAllData()
    localStorage.removeItem('klassenkompass-selected-class')
    setShowDeleteAllModal(false)
    setDeleteConfirmText('')
    setShowSuccess(true)
    setTimeout(() => setShowSuccess(false), 3000)
  }

  const handleDeleteClass = async () => {
    if (!selectedClassId) return

    await deleteClassWithData(selectedClassId)
    setShowDeleteClassModal(false)
    setSelectedClassId(null)
    setShowSuccess(true)
    setTimeout(() => setShowSuccess(false), 3000)
  }

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-6">{t('settings.title')}</h1>

      {/* Success message */}
      {showSuccess && (
        <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg flex items-center gap-3">
          <Check className="w-5 h-5 text-green-600" />
          <span className="text-green-800">{t('settings.dataDeleted')}</span>
        </div>
      )}

      {/* Language Settings */}
      <div className="card mb-6">
        <div className="flex items-center gap-3 mb-4">
          <Globe className="w-6 h-6 text-primary-600" />
          <h2 className="text-lg font-semibold">{t('settings.language')}</h2>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {languages.map((lang) => (
            <button
              key={lang.code}
              onClick={() => handleLanguageChange(lang.code)}
              className={`flex items-center gap-3 p-3 rounded-lg border-2 transition-all ${
                i18n.language === lang.code
                  ? 'border-primary-500 bg-primary-50'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <span className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-xs font-bold">
                {lang.flag}
              </span>
              <span className="font-medium">{lang.name}</span>
              {i18n.language === lang.code && (
                <Check className="w-5 h-5 text-primary-600 ml-auto" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Data Management */}
      <div className="card mb-6">
        <div className="flex items-center gap-3 mb-4">
          <Trash2 className="w-6 h-6 text-red-600" />
          <h2 className="text-lg font-semibold">{t('settings.data')}</h2>
        </div>

        <div className="space-y-3">
          {/* Delete single class */}
          <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
            <div>
              <p className="font-medium">{t('settings.deleteClass')}</p>
              <p className="text-sm text-gray-500">
                {classes?.length || 0} {t('classes.students')}
              </p>
            </div>
            <button
              onClick={() => setShowDeleteClassModal(true)}
              className="btn btn-secondary"
              disabled={!classes || classes.length === 0}
            >
              {t('settings.deleteClass')}
            </button>
          </div>

          {/* Delete all data */}
          <div className="flex items-center justify-between p-4 bg-red-50 rounded-lg border border-red-200">
            <div>
              <p className="font-medium text-red-800">{t('settings.deleteAllData')}</p>
              <p className="text-sm text-red-600">
                {t('settings.confirmDeleteAll')}
              </p>
            </div>
            <button
              onClick={() => setShowDeleteAllModal(true)}
              className="btn btn-danger"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              {t('settings.deleteAllData')}
            </button>
          </div>
        </div>
      </div>

      {/* Privacy */}
      <div className="card mb-6">
        <div className="flex items-center gap-3 mb-4">
          <Shield className="w-6 h-6 text-green-600" />
          <h2 className="text-lg font-semibold">{t('settings.privacy')}</h2>
        </div>

        <div className="p-4 bg-green-50 rounded-lg border border-green-200">
          <p className="text-green-800">{t('settings.privacyText')}</p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
          <div className="flex items-center gap-2 text-green-700">
            <Check className="w-4 h-4" />
            <span>Lokale Speicherung</span>
          </div>
          <div className="flex items-center gap-2 text-green-700">
            <Check className="w-4 h-4" />
            <span>Keine Nutzerkonten</span>
          </div>
          <div className="flex items-center gap-2 text-green-700">
            <Check className="w-4 h-4" />
            <span>Keine Tracker</span>
          </div>
          <div className="flex items-center gap-2 text-green-700">
            <Check className="w-4 h-4" />
            <span>DSGVO-konform</span>
          </div>
        </div>
      </div>

      {/* About */}
      <div className="card">
        <div className="flex items-center gap-3 mb-4">
          <Info className="w-6 h-6 text-blue-600" />
          <h2 className="text-lg font-semibold">{t('settings.about')}</h2>
        </div>

        <div className="space-y-2 text-sm text-gray-600">
          <p>
            <strong>KlassenKompass</strong> ist eine browserbasierte Unterrichtsanwendung,
            die sich wie eine App anfühlt, aber die Flexibilität des Browsers nutzt.
          </p>
          <p>
            Durch lokale Speicherung, historienbasierte Sitzplangenerierung und klare
            didaktische Funktionen entsteht ein Werkzeug, das nicht nur organisiert,
            sondern über Zeit hinweg fairere Unterrichtsstrukturen unterstützt.
          </p>
          <p className="pt-4 border-t border-gray-200">
            <span className="text-gray-500">{t('settings.version')}:</span>{' '}
            <span className="font-medium">1.0.0</span>
          </p>
        </div>
      </div>

      {/* Delete All Modal */}
      <Modal
        isOpen={showDeleteAllModal}
        onClose={() => {
          setShowDeleteAllModal(false)
          setDeleteConfirmText('')
        }}
        title={t('settings.deleteAllData')}
      >
        <div className="space-y-4">
          <div className="p-4 bg-red-50 rounded-lg flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 text-red-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-red-800">
                {t('settings.confirmDeleteAll')}
              </p>
              <p className="text-sm text-red-600 mt-1">
                Diese Aktion kann nicht rückgängig gemacht werden.
              </p>
            </div>
          </div>

          <div>
            <label className="label">
              Geben Sie "DELETE" ein, um zu bestätigen:
            </label>
            <input
              type="text"
              className="input"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              onClick={() => {
                setShowDeleteAllModal(false)
                setDeleteConfirmText('')
              }}
              className="btn btn-secondary"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={handleDeleteAllData}
              className="btn btn-danger"
              disabled={deleteConfirmText !== 'DELETE'}
            >
              {t('settings.deleteAllData')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Class Modal */}
      <Modal
        isOpen={showDeleteClassModal}
        onClose={() => {
          setShowDeleteClassModal(false)
          setSelectedClassId(null)
        }}
        title={t('settings.deleteClass')}
      >
        <div className="space-y-4">
          <div>
            <label className="label">{t('home.selectClass')}</label>
            <select
              className="input"
              value={selectedClassId || ''}
              onChange={(e) => setSelectedClassId(parseInt(e.target.value, 10) || null)}
            >
              <option value="">--</option>
              {classes?.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} ({cls.schoolYear})
                </option>
              ))}
            </select>
          </div>

          <p className="text-sm text-gray-500">
            {t('classes.confirmDelete')}
          </p>

          <div className="flex justify-end gap-3">
            <button
              onClick={() => {
                setShowDeleteClassModal(false)
                setSelectedClassId(null)
              }}
              className="btn btn-secondary"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={handleDeleteClass}
              className="btn btn-danger"
              disabled={!selectedClassId}
            >
              {t('common.delete')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
